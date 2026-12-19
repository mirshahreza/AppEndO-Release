import fs from 'node:fs';
import path from 'node:path';

import { logger } from '../../../core/logging/Logger';
import { isMessagingDevelopmentLogMode, readSmsGatewaySettings } from './messagingConfig';
import { normalizeSmsDestination, resolveSmsGatewayPort } from './smsPort';

export type SendSmsInput = {
  to: string;
  /** Text delivered to the handset. */
  messageToSend: string;
  /** Text stored in logs / outbox (defaults to messageToSend). */
  messageToLog?: string;
  /** Legacy VERTICAL_BaseInformation subject id (e.g. 111225 self-registration). */
  subjectId?: number;
  actor?: string | null;
};

export type SendSmsResult = {
  delivered: boolean;
  mode: 'gateway' | 'file' | 'log';
  serviceName: string;
  port: string | null;
  responseStatus: string;
  responseContent: string;
  fileLogPath?: string;
};

const encodeGatewayContent = (message: string): string => encodeURIComponent(message);

export const buildSmsGatewayRequestUrl = (
  gatewayUrl: string,
  port: string,
  destination: string,
  message: string,
): string => `${gatewayUrl}&port=${port}&destination=${destination}&content=${encodeGatewayContent(message)}`;

const appendSmsFileOutbox = async (input: {
  fileLogPath: string;
  serviceName: string;
  to: string;
  port: string | null;
  message: string;
  subjectId?: number | null;
  actor?: string | null;
}): Promise<void> => {
  const dir = path.dirname(input.fileLogPath);
  await fs.promises.mkdir(dir, { recursive: true });
  const line = `${JSON.stringify({
    at: new Date().toISOString(),
    serviceName: input.serviceName,
    to: input.to,
    port: input.port,
    subjectId: input.subjectId ?? null,
    actor: input.actor ?? null,
    message: input.message,
  })}\n`;
  await fs.promises.appendFile(input.fileLogPath, line, 'utf8');
};

/**
 * Platform SMS primitive — legacy `MessagingUtils.SendSMS` parity.
 * Default service name `file` appends NDJSON to `logs/sms-outbox.ndjson` (no gateway).
 * Set messaging.smsServiceName (or SMS_SERVICE_NAME) to a non-file name and configure the gateway to send for real.
 */
export async function sendSms(input: SendSmsInput): Promise<SendSmsResult> {
  const settings = await readSmsGatewaySettings();
  const destination = normalizeSmsDestination(input.to);
  const port = resolveSmsGatewayPort(destination);
  const messageToLog = input.messageToLog ?? input.messageToSend;

  if (!destination || !port) {
    throw new Error('Phone number is not valid.');
  }
  if (!input.messageToSend.trim()) {
    return {
      delivered: false,
      mode: 'log',
      serviceName: settings.serviceName,
      port,
      responseStatus: 'skipped',
      responseContent: 'empty_message',
    };
  }

  if (settings.mode === 'file' || !settings.enabled) {
    await appendSmsFileOutbox({
      fileLogPath: settings.fileLogPath,
      serviceName: settings.serviceName,
      to: destination,
      port,
      message: messageToLog,
      subjectId: input.subjectId ?? null,
      actor: input.actor ?? null,
    });
    logger.info('SendSms', 'SMS written to file outbox', {
      serviceName: settings.serviceName,
      to: destination,
      port,
      subjectId: input.subjectId ?? null,
      actor: input.actor ?? null,
      fileLogPath: settings.fileLogPath,
    });
    return {
      delivered: false,
      mode: 'file',
      serviceName: settings.serviceName,
      port,
      responseStatus: 'file',
      responseContent: settings.fileLogPath,
      fileLogPath: settings.fileLogPath,
    };
  }

  if (isMessagingDevelopmentLogMode() && process.env.SMS_FORCE_GATEWAY !== '1') {
    await appendSmsFileOutbox({
      fileLogPath: settings.fileLogPath,
      serviceName: settings.serviceName,
      to: destination,
      port,
      message: messageToLog,
      subjectId: input.subjectId ?? null,
      actor: input.actor ?? null,
    });
    logger.info('SendSms', 'SMS (development — file outbox; set SMS_FORCE_GATEWAY=1 to hit gateway)', {
      serviceName: settings.serviceName,
      to: destination,
      port,
      subjectId: input.subjectId ?? null,
      fileLogPath: settings.fileLogPath,
    });
    return {
      delivered: false,
      mode: 'file',
      serviceName: settings.serviceName,
      port,
      responseStatus: 'development',
      responseContent: settings.fileLogPath,
      fileLogPath: settings.fileLogPath,
    };
  }

  const url = buildSmsGatewayRequestUrl(settings.gatewayUrl, port, destination, input.messageToSend);
  let responseStatus = ':(';
  let responseContent = '{}';
  try {
    const response = await fetch(url, { method: 'GET' });
    responseStatus = String(response.status);
    responseContent = await response.text();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('SendSms', `Gateway request failed: ${message}`, { to: destination });
    responseStatus = ':(';
    responseContent = message;
  }

  logger.info('SendSms', 'SMS gateway round-trip', {
    serviceName: settings.serviceName,
    to: destination,
    port,
    subjectId: input.subjectId ?? null,
    actor: input.actor ?? null,
    responseStatus,
  });

  return {
    delivered: responseStatus !== ':(',
    mode: 'gateway',
    serviceName: settings.serviceName,
    port,
    responseStatus,
    responseContent,
  };
}
