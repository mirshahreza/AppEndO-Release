import { withRunAbortSignal } from '../agent/runAbort';

export type ProviderRuntimeConfig = {
  displayName: string;
  modelId: string;
  baseUrl?: string;
  apiKey?: string;
  apiVersion?: string;
  deploymentName?: string;
  organizationId?: string;
  timeoutMs?: number;
  /** Provider-specific API body overrides merged at request time. */
  requestParams?: Record<string, unknown>;
  /** #31 decision 28 — the Settings → AI Models entry id the usage ledger records. */
  usageModelId?: string;
};

export const fetchWithTimeout = async (
  url: string,
  init: RequestInit,
  timeoutMs = 60000,
): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // #31 — a stopped run aborts its model request, including a body still streaming.
    return await fetch(url, { ...init, signal: withRunAbortSignal(controller.signal) });
  } finally {
    clearTimeout(timer);
  }
};

export const readResponseError = async (response: Response): Promise<string> => {
  const text = await response.text().catch(() => '');
  if (!text) return `${response.status} ${response.statusText}`;
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
      return parsed.error.message;
    }
    if (parsed.message) return parsed.message;
  } catch {
    // fall through
  }
  return text.slice(0, 240);
};
