import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLATFORM_FEEDBACK_POLICY } from '../../../../shared/api/contracts/feedback/constants';
import type { AuthRequestContext } from '../../../middleware/auth.middleware';

const holder = vi.hoisted(() => ({ sequelize: null as unknown as import('sequelize').Sequelize }));

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => holder.sequelize,
  controlPlaneSequelizeSyncOptions: () => ({}),
}));

vi.mock('../../../db/feedbackSettingsStore', () => ({
  getPlatformFeedbackConfig: () => ({
    policy: { ...DEFAULT_PLATFORM_FEEDBACK_POLICY, enabled: true },
    routingRules: [],
  }),
  savePlatformFeedbackConfig: vi.fn(),
}));

vi.mock('../feedbackPageAccess', () => ({
  userCanOpenPage: () => false,
}));

vi.mock('../../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: () => null,
    processChat: async () => {
      throw new Error('The platform model is not used in these tests.');
    },
  },
}));

vi.mock('../../../domain/record-events/emitRecordEvent', () => ({
  emitRecordEvent: async () => undefined,
}));

vi.mock('../feedbackNotification.service', () => ({
  runFeedbackNotification: (task: () => Promise<void>) => {
    void task();
  },
  notifyNewFeedbackTicket: vi.fn(async () => undefined),
  notifyFeedbackMessagePosted: vi.fn(async () => undefined),
  notifyFeedbackStatusChanged: vi.fn(async () => undefined),
  notifyFeedbackNeedsInfoTimeout: vi.fn(async () => undefined),
}));

vi.mock('../feedbackBaseInfo.service', () => ({
  assertFeedbackSubjectCode: vi.fn(async () => undefined),
  buildFeedbackLabelMap: async () => new Map<string, string>(),
  listFeedbackSubjectOptions: async () => [
    { id: '100.3.1', label: 'Bug' },
    { id: '100.3.2', label: 'Suggestion' },
  ],
}));

vi.mock('../feedbackAttachment.service', () => ({
  FeedbackAttachmentError: class extends Error {},
  linkAttachmentsToMessage: vi.fn(async () => undefined),
  mapAttachmentRows: (rows: Array<{ id: bigint; fileName: string }>) =>
    rows.map((row) => ({ id: String(row.id), fileName: row.fileName, mimeType: 'image/png', sizeBytes: 1, createdAt: '' })),
  stageFeedbackAttachments: vi.fn(async () => []),
}));

vi.mock('../../personal-inbox/personalInboxProjectionInvalidate', () => ({
  invalidatePersonalInboxProjection: vi.fn(),
}));

vi.mock('../../personal-inbox/personalInboxProjectionSync', () => ({
  patchPersonalInboxProjectionAttention: vi.fn(async () => undefined),
}));

import { feedbackRepository } from '../../../domain/feedback/feedbackRepository';
import { ensureFeedbackTables } from '../../../domain/feedback/feedbackSequelizeModels';
import { FeedbackService, FeedbackServiceError } from '../feedback.service';
import type { FeedbackTextToolsAi } from '../feedbackTextTools.service';
import { FeedbackTriageService, parseTriage } from '../feedbackTriage.service';

const BACKLOG_ROLE = 'PRODUCT_BACKLOG';

const ADMIN = { userId: 1, role: 'ADMIN', roles: ['ADMIN'] } as unknown as AuthRequestContext;
const SUBMITTER = { userId: 2, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;
const BACKLOG = { userId: 3, role: BACKLOG_ROLE, roles: [BACKLOG_ROLE] } as unknown as AuthRequestContext;

const fakeAi = (answer: string | ((user: string) => string), ready = true) => {
  const calls: Array<{ system: string; user: string }> = [];
  const ai: FeedbackTextToolsAi = {
    isReady: () => ready,
    complete: async (system, user) => {
      calls.push({ system, user });
      return typeof answer === 'function' ? answer(user) : answer;
    },
  };
  return { ai, calls };
};

const feedback = new FeedbackService('unused-settings.json');

const createTicket = async (input: { title: string; body: string; pageKey?: string | null; status?: string }) => {
  const ticket = await feedbackRepository.createTicket({
    type: '100.3.2',
    title: input.title,
    status: input.status,
    submitterUserId: 2n,
    pageKey: input.pageKey === undefined ? 'users' : input.pageKey,
    route: '/studio/users',
    metadataJson: null,
    anonymousContactJson: null,
    assigneeRoleName: BACKLOG_ROLE,
    messageCount: 1,
    lastMessageAt: new Date(),
  });
  await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'SUBMITTER', body: input.body, authorUserId: 2n });
  return ticket;
};

const expectServiceError = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(FeedbackServiceError);
  await promise.catch((error: FeedbackServiceError) => expect(error.code).toBe(code));
};

/** Row counts and every ticket row as stored: triage must change none of them. */
const snapshot = async (): Promise<string> => {
  const parts: string[] = [];
  for (const table of [
    'base_app_feedback',
    'base_app_feedback_messages',
    'base_app_feedback_votes',
    'base_record_events',
  ]) {
    const [rows] = await holder.sequelize.query(`SELECT COUNT(*) AS n FROM ${table}`).catch(() => [[{ n: 'missing' }]]);
    parts.push(`${table}=${(rows as Array<{ n: unknown }>)[0].n}`);
  }
  const [tickets] = await holder.sequelize.query('SELECT * FROM base_app_feedback ORDER BY id');
  parts.push(JSON.stringify(tickets));
  return parts.join(',');
};

beforeAll(async () => {
  holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  await holder.sequelize.query(
    'CREATE TABLE base_users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL)',
  );
  await holder.sequelize.query(
    "INSERT INTO base_users (id, username) VALUES (1, 'alice'), (2, 'bob'), (3, 'carol')",
  );
  await ensureFeedbackTables(holder.sequelize);
});

afterAll(async () => {
  await holder.sequelize.close();
});

beforeEach(async () => {
  for (const table of [
    'base_app_feedback_votes',
    'base_app_feedback_read_cursors',
    'base_app_feedback_attachments',
    'base_app_feedback_messages',
    'base_app_feedback',
  ]) {
    await holder.sequelize.query(`DELETE FROM ${table}`);
  }
});

describe('AI triage suggestions (#443)', () => {
  it('suggests a subject, priority, duplicates and questions, and changes nothing', async () => {
    const original = await createTicket({ title: 'Save button broken', body: 'Clicking save does nothing.' });
    const other = await createTicket({ title: 'Dark mode please', body: 'Add a dark theme.', pageKey: 'settings' });
    const alreadyDuplicate = await createTicket({ title: 'Save fails', body: 'Same.', status: 'DUPLICATE' });
    const ticket = await createTicket({ title: 'Cannot save user', body: 'Save on the user form is dead.' });
    const { ai, calls } = fakeAi(JSON.stringify({
      subjectId: '100.3.1',
      subjectReason: 'It reports a defect.',
      priority: 'high',
      priorityReason: 'Users cannot save.',
      duplicates: [
        { ticketId: String(original.id), reason: 'Same broken save button.' },
        { ticketId: `#${original.id}`, reason: 'Listed twice.' },
        { ticketId: String(ticket.id), reason: 'Itself.' },
        { ticketId: String(alreadyDuplicate.id), reason: 'Not offered.' },
        { ticketId: '999999', reason: 'Invented.' },
      ],
      questions: ['Which browser?', ' ', 'Does it show an error?'],
    }));
    const triage = new FeedbackTriageService(feedback, ai);
    const before = await snapshot();

    const result = await triage.suggest(Number(ticket.id), BACKLOG);

    expect(result).toEqual({
      subject: { subjectId: '100.3.1', label: 'Bug', reason: 'It reports a defect.' },
      priority: { priority: 'HIGH', reason: 'Users cannot save.' },
      duplicates: [{
        ticketId: String(original.id),
        title: 'Save button broken',
        status: 'NEW',
        reason: 'Same broken save button.',
      }],
      questions: ['Which browser?', 'Does it show an error?'],
    });
    expect(await snapshot()).toBe(before);

    expect(calls).toHaveLength(1);
    const prompt = calls[0].user;
    expect(prompt).toContain(`Ticket #${ticket.id}`);
    expect(prompt).toContain('[submitter] Save on the user form is dead.');
    expect(prompt).toContain('- 100.3.1: Bug');
    expect(prompt).toContain('Priorities: LOW, NORMAL, HIGH, CRITICAL');
    expect(prompt).toContain(`- ${original.id} | NEW | users | Save button broken | Clicking save does nothing.`);
    expect(prompt).toContain(`- ${other.id} | NEW | settings | Dark mode please`);
    // Neither the ticket itself nor a ticket that is already a duplicate is offered as an original.
    expect(prompt).not.toContain(`- ${ticket.id} |`);
    expect(prompt).not.toContain(`- ${alreadyDuplicate.id} |`);
  });

  it('is for Inbox roles only, and needs a configured model before any AI call', async () => {
    const ticket = await createTicket({ title: 'x', body: 'y' });
    const { ai, calls } = fakeAi('{}');
    const triage = new FeedbackTriageService(feedback, ai);
    await expectServiceError(triage.suggest(Number(ticket.id), SUBMITTER), 'FEEDBACK_FORBIDDEN');
    await expectServiceError(triage.suggest(999_999, ADMIN), 'FEEDBACK_NOT_FOUND');
    await expectServiceError(triage.suggest(Number.NaN, ADMIN), 'FEEDBACK_NOT_FOUND');
    const offline = new FeedbackTriageService(feedback, fakeAi('{}', false).ai);
    await expectServiceError(offline.suggest(Number(ticket.id), ADMIN), 'FEEDBACK_AI_UNAVAILABLE');
    expect(calls).toHaveLength(0);
  });

  it('turns unreadable or failed model answers into clear errors', async () => {
    const ticket = await createTicket({ title: 'x', body: 'y' });
    await expectServiceError(
      new FeedbackTriageService(feedback, fakeAi('I would rather not.').ai).suggest(Number(ticket.id), ADMIN),
      'FEEDBACK_AI_BAD_RESPONSE',
    );
    const failing: FeedbackTextToolsAi = {
      isReady: () => true,
      complete: async () => {
        throw new Error('timeout');
      },
    };
    await expectServiceError(
      new FeedbackTriageService(feedback, failing).suggest(Number(ticket.id), ADMIN),
      'FEEDBACK_AI_FAILED',
    );
  });
});

describe('triage answer parsing', () => {
  const ticket = { id: '5', subjectId: '100.3.2', priority: 'NORMAL' } as unknown as Parameters<typeof parseTriage>[1];
  const subjects = [{ id: '100.3.1', label: 'Bug' }, { id: '100.3.2', label: 'Suggestion' }];

  it('drops a subject that is unknown or already the current one, and an unknown priority', () => {
    expect(parseTriage('{"subjectId":"100.9.9","priority":"URGENT"}', ticket, subjects, [])).toEqual({
      subject: null,
      priority: null,
      duplicates: [],
      questions: [],
    });
    expect(parseTriage('{"subjectId":"100.3.2","priority":"LOW"}', ticket, subjects, []).subject).toBeNull();
  });

  it('keeps at most five questions and accepts a fenced answer', () => {
    const answer = '```json\n{"questions":["1","2","3","4","5","6"]}\n```';
    expect(parseTriage(answer, ticket, subjects, []).questions).toEqual(['1', '2', '3', '4', '5']);
  });
});
