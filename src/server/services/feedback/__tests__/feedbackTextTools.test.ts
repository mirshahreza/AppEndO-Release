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
  listFeedbackSubjectOptions: async () => [],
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
import {
  buildWorkTextUserPrompt,
  FeedbackTextToolsService,
  parseTranslation,
  parseWorkText,
  type FeedbackTextToolsAi,
} from '../feedbackTextTools.service';

/** The default Inbox role besides ADMIN. */
const BACKLOG_ROLE = 'PRODUCT_BACKLOG';

const ADMIN = { userId: 1, role: 'ADMIN', roles: ['ADMIN'] } as unknown as AuthRequestContext;
const SUBMITTER = { userId: 2, role: 'USER', roles: ['USER'] } as unknown as AuthRequestContext;
const BACKLOG = {
  userId: 3,
  role: BACKLOG_ROLE,
  roles: [BACKLOG_ROLE],
} as unknown as AuthRequestContext;

/** A stand-in for the configured chat model that records what it was asked. */
const fakeAi = (answer: string | (() => string), ready = true) => {
  const calls: Array<{ system: string; user: string }> = [];
  const ai: FeedbackTextToolsAi = {
    isReady: () => ready,
    complete: async (system, user) => {
      calls.push({ system, user });
      return typeof answer === 'function' ? answer() : answer;
    },
  };
  return { ai, calls };
};

const feedback = new FeedbackService('unused-settings.json');

const createTicket = async () => {
  const ticket = await feedbackRepository.createTicket({
    type: '100.3.1',
    title: 'Broken button',
    submitterUserId: 2n,
    pageKey: 'users',
    route: '/studio/users',
    metadataJson: null,
    anonymousContactJson: null,
    assigneeRoleName: BACKLOG_ROLE,
    messageCount: 3,
    lastMessageAt: new Date(),
  });
  await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'SUBMITTER', body: 'Save does nothing.', authorUserId: 2n });
  await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'STAFF', body: 'Which browser?', authorUserId: 1n });
  await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'SUBMITTER', body: 'Firefox 130.', authorUserId: 2n });
  return ticket;
};

const expectServiceError = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(FeedbackServiceError);
  await promise.catch((error: FeedbackServiceError) => expect(error.code).toBe(code));
};

const countRows = async (): Promise<string> => {
  const counts: string[] = [];
  for (const table of ['base_app_feedback', 'base_app_feedback_messages', 'base_record_events']) {
    const [rows] = await holder.sequelize.query(`SELECT COUNT(*) AS n FROM ${table}`).catch(() => [[{ n: 'missing' }]]);
    counts.push(`${table}=${(rows as Array<{ n: unknown }>)[0].n}`);
  }
  return counts.join(',');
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

describe('Inbox text tools (#440)', () => {
  it('reports availability only to Inbox roles, and false without an AI model', () => {
    expect(new FeedbackTextToolsService(feedback, fakeAi('{}').ai).getStatus(ADMIN)).toEqual({ available: true });
    expect(new FeedbackTextToolsService(feedback, fakeAi('{}').ai).getStatus(BACKLOG)).toEqual({ available: true });
    expect(new FeedbackTextToolsService(feedback, fakeAi('{}', false).ai).getStatus(ADMIN)).toEqual({ available: false });
    expect(() => new FeedbackTextToolsService(feedback, fakeAi('{}').ai).getStatus(SUBMITTER)).toThrow(FeedbackServiceError);
    expect(() => new FeedbackTextToolsService(feedback, fakeAi('{}').ai).getStatus(undefined)).toThrow(FeedbackServiceError);
  });

  it('translates the title and every message, and stores nothing', async () => {
    const ticket = await createTicket();
    const detail = await feedback.getTicketDetail(Number(ticket.id), ADMIN);
    const ids = detail.messages.map((message) => message.id);
    const { ai, calls } = fakeAi(() => '```json\n' + JSON.stringify({
      title: 'دکمه خراب',
      messages: [
        { id: ids[0], body: 'ذخیره کار نمی‌کند.' },
        { id: ids[1], body: 'کدام مرورگر؟' },
      ],
    }) + '\n```');
    const tools = new FeedbackTextToolsService(feedback, ai);
    const before = await countRows();
    const updatedBefore = (await feedbackRepository.findTicketById(ticket.id))!.updatedAt.getTime();

    const translation = await tools.translate(Number(ticket.id), 'fa', BACKLOG);

    expect(translation.language).toBe('fa');
    expect(translation.title).toBe('دکمه خراب');
    expect(translation.messages).toEqual([
      { id: ids[0], body: 'ذخیره کار نمی‌کند.' },
      { id: ids[1], body: 'کدام مرورگر؟' },
      // The model skipped this one: it keeps its original text.
      { id: ids[2], body: 'Firefox 130.' },
    ]);
    expect(calls).toHaveLength(1);
    expect(calls[0].system).toContain('Persian');
    expect(JSON.parse(calls[0].user).messages).toHaveLength(3);
    expect(await countRows()).toBe(before);
    expect((await feedbackRepository.findTicketById(ticket.id))!.updatedAt.getTime()).toBe(updatedBefore);
  });

  it('rejects other users, unknown languages and installs without a model before calling AI', async () => {
    const ticket = await createTicket();
    const { ai, calls } = fakeAi('{}');
    const tools = new FeedbackTextToolsService(feedback, ai);
    await expectServiceError(tools.translate(Number(ticket.id), 'fa', SUBMITTER), 'FEEDBACK_FORBIDDEN');
    await expectServiceError(tools.prepareWorkText(Number(ticket.id), SUBMITTER), 'FEEDBACK_FORBIDDEN');
    await expectServiceError(tools.translate(Number(ticket.id), 'de', ADMIN), 'FEEDBACK_INVALID_LANGUAGE');
    await expectServiceError(tools.translate(999_999, 'en', ADMIN), 'FEEDBACK_NOT_FOUND');
    const offline = new FeedbackTextToolsService(feedback, fakeAi('{}', false).ai);
    await expectServiceError(offline.prepareWorkText(Number(ticket.id), ADMIN), 'FEEDBACK_AI_UNAVAILABLE');
    expect(calls).toHaveLength(0);
  });

  it('prepares a Persian work text from the comment and its conversation, and stores nothing', async () => {
    const ticket = await createTicket();
    const { ai, calls } = fakeAi(JSON.stringify({
      outcome: 'READY',
      title: 'ذخیره در فرم کاربران کار نمی‌کند',
      description: 'در فایرفاکس ۱۳۰ دکمهٔ ذخیره کاری انجام نمی‌دهد.',
      acceptanceCriteria: ['ذخیره در فایرفاکس ۱۳۰ کار کند', ' '],
    }));
    const tools = new FeedbackTextToolsService(feedback, ai);
    const before = await countRows();

    const workText = await tools.prepareWorkText(Number(ticket.id), ADMIN);

    expect(workText).toEqual({
      outcome: 'READY',
      title: 'ذخیره در فرم کاربران کار نمی‌کند',
      description: 'در فایرفاکس ۱۳۰ دکمهٔ ذخیره کاری انجام نمی‌دهد.',
      acceptanceCriteria: ['ذخیره در فایرفاکس ۱۳۰ کار کند'],
    });
    expect(calls[0].system).toContain('Persian');
    expect(calls[0].user).toContain('[submitter] Save does nothing.');
    expect(calls[0].user).toContain('[staff reply] Which browser?');
    expect(calls[0].user).toContain('Page: users');
    expect(await countRows()).toBe(before);
  });

  it('returns NEEDS_INFO questions instead of a guessed work text', async () => {
    const ticket = await createTicket();
    const tools = new FeedbackTextToolsService(feedback, fakeAi(
      'Here you go: {"outcome":"NEEDS_INFO","questions":["Which form?","What did you expect?"]}',
    ).ai);
    expect(await tools.prepareWorkText(Number(ticket.id), ADMIN)).toEqual({
      outcome: 'NEEDS_INFO',
      questions: ['Which form?', 'What did you expect?'],
    });
  });

  it('turns unreadable or failed model answers into clear errors', async () => {
    const ticket = await createTicket();
    await expectServiceError(
      new FeedbackTextToolsService(feedback, fakeAi('Sorry, I cannot.').ai).prepareWorkText(Number(ticket.id), ADMIN),
      'FEEDBACK_AI_BAD_RESPONSE',
    );
    const failing: FeedbackTextToolsAi = {
      isReady: () => true,
      complete: async () => {
        throw new Error('rate limited');
      },
    };
    await expectServiceError(
      new FeedbackTextToolsService(feedback, failing).translate(Number(ticket.id), 'ar', ADMIN),
      'FEEDBACK_AI_FAILED',
    );
  });
});

describe('text tool answer parsing', () => {
  const ticket = {
    title: 'Original',
    messages: [{ id: '7', kind: 'SUBMITTER', body: 'Hello', authorDisplayName: 'bob' }],
  } as unknown as Parameters<typeof parseTranslation>[1];

  it('keeps the original title when the model leaves it out', () => {
    expect(parseTranslation('{"messages":[{"id":7,"body":"Hola"}]}', ticket, 'en')).toEqual({
      language: 'en',
      title: 'Original',
      messages: [{ id: '7', body: 'Hola' }],
    });
  });

  it('rejects a READY answer without a title or description, and NEEDS_INFO without questions', () => {
    expect(() => parseWorkText('{"outcome":"READY","title":"x"}')).toThrow(FeedbackServiceError);
    expect(() => parseWorkText('{"outcome":"NEEDS_INFO","questions":[]}')).toThrow(FeedbackServiceError);
    expect(() => parseWorkText('[1,2]')).toThrow(FeedbackServiceError);
  });

  it('leaves INTERNAL notes labelled as such in the work-text prompt', () => {
    const prompt = buildWorkTextUserPrompt({
      ...ticket,
      subjectLabel: null,
      pageKey: null,
      surfaceKey: null,
      route: null,
      messages: [{ id: '8', kind: 'INTERNAL', body: 'Known bug', authorDisplayName: 'alice' }],
    } as unknown as Parameters<typeof buildWorkTextUserPrompt>[0]);
    expect(prompt).toBe('Title: Original\n\nConversation (oldest first):\n[internal staff note] Known bug');
  });
});
