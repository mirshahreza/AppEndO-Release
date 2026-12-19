import { describe, expect, it } from 'vitest';

import { sendPushNotification } from '../sendPushNotification';

describe('sendPushNotification', () => {
  it('skips empty title and body', async () => {
    const result = await sendPushNotification({ toOrTopics: '0770', title: '', body: '' });
    expect(result.responseStatus).toBe('skipped');
    expect(result.delivered).toBe(false);
  });

  it('sends nothing when no push channel is set up (the default)', async () => {
    const result = await sendPushNotification({ toOrTopics: '07701234567', title: 'Hi', body: 'Body' });
    expect(result).toMatchObject({ mode: 'log', delivered: false, responseStatus: 'no_channel' });
  });
});
