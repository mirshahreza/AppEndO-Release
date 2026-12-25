import fs from 'node:fs';
import path from 'node:path';

import { HTTP_CHANNEL_RESPONSE_SNIPPET_MAX } from '../../../shared/api/contracts/messaging/constants';
import {
  escapeJsonStringContent,
  escapeUrlComponent,
  noEscape,
  renderTemplate,
} from '../../../shared/api/contracts/messaging/template';
import type { HttpChannelConfig, MessagingTestResult } from '../../../shared/api/contracts/messaging/types';
import { readTextCapped } from '../../http/safeFetch';
import { createSsrfGuardedFetch, validateMcpRemoteUrl } from '../ai/mcp/mcpUrlGuard';
import { isMessagingDevelopmentLogMode, isOutboundMessagingBlocked } from './messagingConfig';

/** Values a template can use: recipient fields, the message, and the channel's own secrets. */
export type HttpChannelMessage = {
  recipient: { id: string; username: string; email: string; mobile: string };
  title: string;
  body: string;
  href: string;
};

export type SendHttpChannelOptions = {
  /** Send for real even in development mode (Settings test send). */
  force?: boolean;
  /** Where development-mode sends are written instead of going out. */
  outboxPath?: string;
  fetchImpl?: typeof fetch;
};

const MAX_RESPONSE_BYTES = 256_000;
const DEFAULT_OUTBOX_PATH = path.join('logs', 'messaging-outbox.ndjson');

const placeholderValues = (message: HttpChannelMessage, secrets: Record<string, string>): Record<string, string> => {
  const values: Record<string, string> = {
    'recipient.id': message.recipient.id,
    'recipient.username': message.recipient.username,
    'recipient.email': message.recipient.email,
    'recipient.mobile': message.recipient.mobile,
    title: message.title,
    body: message.body,
    href: message.href,
  };
  for (const [name, value] of Object.entries(secrets)) {
    values[`secret.${name}`] = value;
  }
  return values;
};

/** Hides every secret value in text that may be shown or stored. */
const redactSecrets = (text: string, secrets: Record<string, string>): string => {
  let out = text;
  for (const value of Object.values(secrets)) {
    if (value) out = out.split(value).join('***');
    const encoded = encodeURIComponent(value);
    if (value && encoded !== value) out = out.split(encoded).join('***');
  }
  return out;
};

const readJsonPath = (data: unknown, jsonPath: string): unknown => {
  let current: unknown = data;
  for (const part of jsonPath.split('.')) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
};

type BuiltRequest = { url: string; init: RequestInit };

/** Fills the channel's templates and builds the request. Throws with a safe message when it cannot. */
export const buildHttpChannelRequest = (
  channel: HttpChannelConfig,
  message: HttpChannelMessage,
  secrets: Record<string, string>,
): BuiltRequest => {
  const missing = channel.secretNames.filter((name) => !secrets[name]);
  if (missing.length > 0) {
    throw new Error(`Secret ${missing.map((name) => `"${name}"`).join(', ')} has no value.`);
  }
  const values = placeholderValues(message, secrets);
  const url = renderTemplate(channel.urlTemplate, values, escapeUrlComponent);
  const headers = new Headers();
  for (const header of channel.headers) {
    // Values never break the header line.
    headers.set(header.name, renderTemplate(header.valueTemplate, values, noEscape).replace(/[\r\n]+/g, ' '));
  }
  let body: string | undefined;
  if (channel.method !== 'GET' && channel.bodyFormat !== 'none') {
    if (channel.bodyFormat === 'json') {
      body = renderTemplate(channel.bodyTemplate, values, escapeJsonStringContent);
      try {
        JSON.parse(body);
      } catch {
        throw new Error('The body is not valid JSON after filling the placeholders.');
      }
      if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    } else {
      body = renderTemplate(channel.bodyTemplate, values, escapeUrlComponent);
      if (!headers.has('content-type')) headers.set('content-type', 'application/x-www-form-urlencoded');
    }
  }
  return { url, init: { method: channel.method, headers, body } };
};

const appendOutbox = async (outboxPath: string, line: Record<string, unknown>): Promise<void> => {
  const resolved = path.isAbsolute(outboxPath) ? outboxPath : path.resolve(process.cwd(), outboxPath);
  await fs.promises.mkdir(path.dirname(resolved), { recursive: true });
  await fs.promises.appendFile(resolved, `${JSON.stringify(line)}\n`, 'utf8');
};

const snippet = (text: string): string => (
  text.length <= HTTP_CHANNEL_RESPONSE_SNIPPET_MAX ? text : `${text.slice(0, HTTP_CHANNEL_RESPONSE_SNIPPET_MAX - 1)}…`
);

/**
 * Sends one message on an HTTP channel. Success needs a 2xx status and, when the channel sets a
 * JSON path, that field equal to the expected value. In development mode the request is written
 * to the outbox file instead, unless forced. Never throws; the result carries a safe error.
 */
export async function sendHttpChannel(
  channel: HttpChannelConfig,
  message: HttpChannelMessage,
  secrets: Record<string, string>,
  options: SendHttpChannelOptions = {},
): Promise<MessagingTestResult> {
  const started = Date.now();
  const fail = (error: string, status: number | null = null, responseSnippet = ''): MessagingTestResult => ({
    ok: false,
    status,
    responseSnippet,
    durationMs: Date.now() - started,
    error: redactSecrets(error, secrets),
  });

  let built: BuiltRequest;
  try {
    built = buildHttpChannelRequest(channel, message, secrets);
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'The request could not be built.');
  }

  const blocked = isOutboundMessagingBlocked();
  if (blocked || (isMessagingDevelopmentLogMode() && !options.force)) {
    await appendOutbox(options.outboxPath ?? DEFAULT_OUTBOX_PATH, {
      at: new Date().toISOString(),
      channel: channel.key,
      name: channel.name,
      method: channel.method,
      url: redactSecrets(built.url, secrets),
      body: built.init.body ? redactSecrets(String(built.init.body), secrets) : null,
    });
    if (blocked) {
      return fail('Outbound messages are off on this machine (APPENDO_OUTBOUND_MESSAGES=0); written to the outbox file, not sent.');
    }
    return { ok: true, status: null, responseSnippet: 'Development mode: written to the outbox file, not sent.', durationMs: Date.now() - started, error: null };
  }

  let target: URL;
  try {
    target = await validateMcpRemoteUrl(built.url);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'blocked';
    return fail(`The channel URL is not allowed: ${reason}`);
  }

  const guardedFetch = options.fetchImpl ?? createSsrfGuardedFetch();
  let response: Response;
  try {
    response = await guardedFetch(target, { ...built.init, signal: AbortSignal.timeout(channel.timeoutMs) });
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      return fail(`No response within ${channel.timeoutMs} ms.`);
    }
    return fail(error instanceof Error ? error.message : 'The request failed.');
  }

  // The service has answered: a body that breaks off or stalls must not turn into a second send.
  const answer = await readTextCapped(response, MAX_RESPONSE_BYTES).catch(() => ({ text: '' }));
  const text = redactSecrets(answer.text, secrets);
  const responseSnippet = snippet(text);
  if (response.status < 200 || response.status >= 300) {
    return fail(`The service answered HTTP ${response.status}.`, response.status, responseSnippet);
  }
  if (channel.success.jsonPath) {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return fail('The response is not JSON, so the success field cannot be read.', response.status, responseSnippet);
    }
    const actual = readJsonPath(data, channel.success.jsonPath);
    const actualText = actual === undefined || actual === null ? '' : typeof actual === 'object' ? JSON.stringify(actual) : String(actual);
    if (actualText !== channel.success.equals) {
      return fail(
        `The response field ${channel.success.jsonPath} is "${actualText}", not "${channel.success.equals}".`,
        response.status,
        responseSnippet,
      );
    }
  }
  return { ok: true, status: response.status, responseSnippet, durationMs: Date.now() - started, error: null };
}
