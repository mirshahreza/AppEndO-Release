import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildSmsGatewayRequestUrl, sendSms } from '../sendSms';
import { resolveSmsGatewayPort } from '../smsPort';

describe('sendSms', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('resolveSmsGatewayPort matches legacy prefix rules', () => {
    expect(resolveSmsGatewayPort('07501234567')).toBe('4');
    expect(resolveSmsGatewayPort('07701234567')).toBe('1');
    expect(resolveSmsGatewayPort('')).toBeNull();
  });

  it('buildSmsGatewayRequestUrl encodes message content', () => {
    const url = buildSmsGatewayRequestUrl('http://gw?x=1', '1', '0770', 'hello world');
    expect(url).toContain('content=hello%20world');
    expect(url).toContain('destination=0770');
  });

  it('writes NDJSON file outbox when SMS service is file', async () => {
    const fileLogPath = path.join(os.tmpdir(), `appendo-sms-outbox-${Date.now()}.ndjson`);
    vi.stubEnv('SMS_GATEWAY_URL', '');
    vi.stubEnv('SMS_ENABLED', '0');
    vi.stubEnv('SMS_SERVICE_NAME', 'file');
    vi.stubEnv('SMS_FILE_LOG_PATH', fileLogPath);

    const result = await sendSms({ to: '07701234567', messageToSend: 'test', subjectId: 111225 });
    expect(result.mode).toBe('file');
    expect(result.delivered).toBe(false);
    expect(result.serviceName).toBe('file');
    expect(result.fileLogPath).toBe(fileLogPath);

    const raw = await fs.promises.readFile(fileLogPath, 'utf8');
    const row = JSON.parse(raw.trim()) as { to: string; message: string; serviceName: string };
    expect(row.to).toBe('07701234567');
    expect(row.message).toBe('test');
    expect(row.serviceName).toBe('file');

    await fs.promises.unlink(fileLogPath).catch(() => undefined);
  });
});
