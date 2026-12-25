import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ sequelize: null as unknown as import('sequelize').Sequelize }));

vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => holder.sequelize,
  controlPlaneSequelizeSyncOptions: () => ({}),
}));

import {
  buildFeedbackTicketWhere,
  feedbackRepository,
  likeContainsPattern,
  mapFeedbackAttachmentRow,
  mapFeedbackTicketRow,
  toBigIntId,
} from '../feedbackRepository';
import { ensureFeedbackTables } from '../feedbackSequelizeModels';

const TABLES = [
  'base_app_feedback_votes',
  'base_app_feedback_read_cursors',
  'base_app_feedback_attachments',
  'base_app_feedback_messages',
  'base_app_feedback',
];

beforeAll(async () => {
  holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  await holder.sequelize.query(
    'CREATE TABLE base_users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL)',
  );
  await holder.sequelize.query("INSERT INTO base_users (id, username) VALUES (1, 'alice'), (2, 'bob')");
  await holder.sequelize.query(
    'CREATE TABLE base_info (id TEXT PRIMARY KEY, parent_id TEXT, title TEXT, view_order NUMERIC, is_active INTEGER NOT NULL)',
  );
  await holder.sequelize.query(`INSERT INTO base_info (id, parent_id, title, view_order, is_active) VALUES
    ('100.3', NULL, 'Subjects', 1, 1),
    ('100.3.2', '100.3', 'Bug', 2, 1),
    ('100.3.1', '100.3', NULL, 1, 1),
    ('100.3.3', '100.3', 'Hidden', 3, 0)`);
  await ensureFeedbackTables(holder.sequelize);
});

afterAll(async () => {
  await holder.sequelize.close();
});

beforeEach(async () => {
  for (const table of TABLES) {
    await holder.sequelize.query(`DELETE FROM ${table}`);
  }
});

describe('feedback row mapping', () => {
  it('turns mssql-style string ids into bigint', () => {
    const row = mapFeedbackTicketRow({
      id: '42',
      type: '100.3.1',
      status: 'NEW',
      priority: 'NORMAL',
      surfaceKind: null,
      surfaceKey: null,
      title: 't',
      submittedAt: new Date('2026-01-01T00:00:00Z'),
      submitterUserId: '7',
      anonymousContactJson: null,
      assigneeUserId: null,
      assigneeRoleName: null,
      routingRuleId: null,
      routedAt: null,
      manuallyAssignedByUserId: null,
      claimedAt: null,
      claimedByUserId: '9007199254740993',
      portalSlug: null,
      pageKey: null,
      route: null,
      metadataJson: null,
      messageCount: 3,
      lastMessageAt: '2026-01-02T00:00:00Z',
      duplicateOfId: null,
      resolvedAt: null,
      resolvedByUserId: null,
      createdAt: null,
      updatedAt: null,
    });
    expect(row.id).toBe(42n);
    expect(row.submitterUserId).toBe(7n);
    expect(row.submitterUserId === BigInt(7)).toBe(true);
    expect(row.claimedByUserId).toBe(9007199254740993n);
    expect(row.assigneeUserId).toBeNull();
    expect(row.lastMessageAt).toBeInstanceOf(Date);
  });

  it('maps attachment ids from numbers (sqlite) and strings (mssql)', () => {
    const row = mapFeedbackAttachmentRow({
      id: 5,
      feedbackId: '6',
      messageId: null,
      fileName: 'a.png',
      mimeType: 'image/png',
      sizeBytes: '12',
      storageKey: 'k',
      uploadedByUserId: 1,
      stagedSessionKey: null,
      createdAt: new Date(),
    });
    expect(row).toMatchObject({ id: 5n, feedbackId: 6n, messageId: null, uploadedByUserId: 1n, sizeBytes: 12 });
  });

  it('rejects values that are not ids', () => {
    expect(() => toBigIntId(null)).toThrow();
    expect(() => toBigIntId('')).toThrow();
  });
});

describe('feedback filters', () => {
  it('escapes LIKE wildcards per dialect', () => {
    expect(likeContainsPattern('50%_off[', 'mssql')).toBe('%50[%][_]off[[]%');
    expect(likeContainsPattern('50%_off', 'postgres')).toBe('%50\\%\\_off%');
    expect(likeContainsPattern('plain', 'sqlite')).toBe('%plain%');
  });

  it('returns an empty where for an empty filter', () => {
    expect(buildFeedbackTicketWhere({}, 'mssql')).toEqual({});
  });

  it('passes ids to the query as strings', () => {
    expect(buildFeedbackTicketWhere({ submitterUserId: 7n, status: 'NEW' }, 'mssql'))
      .toEqual({ submitterUserId: '7', status: 'NEW' });
  });
});

describe('feedbackRepository on sqlite', () => {
  const createTicket = (overrides: Partial<Parameters<typeof feedbackRepository.createTicket>[0]> = {}) => (
    feedbackRepository.createTicket({
      type: '100.3.1',
      title: 'Broken button',
      submitterUserId: 1n,
      messageCount: 1,
      lastMessageAt: new Date(),
      ...overrides,
    })
  );

  it('creates a ticket with column defaults and bigint ids', async () => {
    const ticket = await createTicket();
    expect(typeof ticket.id).toBe('bigint');
    expect(ticket.status).toBe('NEW');
    expect(ticket.priority).toBe('NORMAL');
    expect(ticket.submitterUserId).toBe(1n);
    const loaded = await feedbackRepository.findTicketById(ticket.id);
    expect(loaded?.title).toBe('Broken button');
    expect(await feedbackRepository.findTicketById(999n)).toBeNull();
  });

  it('filters by bucket shapes and search, and counts', async () => {
    await createTicket({ title: 'A', assigneeRoleName: 'SUPPORT' });
    await createTicket({ title: 'B', assigneeRoleName: 'SUPPORT', assigneeUserId: 2n });
    await createTicket({ title: 'C', submitterUserId: 2n });
    await createTicket({ title: 'needle here', submitterUserId: 2n, status: 'UNDER_REVIEW' });

    const titles = async (filter: Parameters<typeof feedbackRepository.countTickets>[0]) => (
      (await feedbackRepository.findTickets({ filter, orderBy: 'submittedAt', limit: 50 }))
        .map((row) => row.title).sort()
    );

    expect(await titles({ unassigned: true })).toEqual(['C', 'needle here']);
    expect(await titles({ assigneeUserId: 2n })).toEqual(['B']);
    expect(await titles({ roleQueue: { roles: ['SUPPORT'], userId: 1n } })).toEqual(['A']);
    expect(await titles({ roleQueue: { roles: [], userId: 1n } })).toEqual([]);
    expect(await titles({
      submitterUserId: 2n,
      searchAnyOf: [
        { kind: 'contains', field: 'title', value: 'needle' },
        { kind: 'equals', field: 'status', value: 'NOPE' },
      ],
    })).toEqual(['needle here']);
    expect(await feedbackRepository.countTickets({ submitterUserId: 2n })).toBe(2);
    expect(await feedbackRepository.findTickets({
      filter: {}, orderBy: 'submittedAt', limit: 2, offset: 1,
    })).toHaveLength(2);
  });

  it('increments message count and updates fields in one call', async () => {
    const ticket = await createTicket();
    await feedbackRepository.incrementTicketMessageCount(ticket.id, { status: 'UNDER_REVIEW' });
    await feedbackRepository.updateTicket(ticket.id, { claimedByUserId: 2n, claimedAt: new Date() });
    const row = await feedbackRepository.findTicketById(ticket.id);
    expect(row?.messageCount).toBe(2);
    expect(row?.status).toBe('UNDER_REVIEW');
    expect(row?.claimedByUserId).toBe(2n);
  });

  it('counts unread messages and finds the latest non-internal message', async () => {
    const ticket = await createTicket();
    const first = await feedbackRepository.createMessage({
      feedbackId: ticket.id, kind: 'SUBMITTER', body: 'hello', authorUserId: 1n,
    });
    const staff = await feedbackRepository.createMessage({
      feedbackId: ticket.id, kind: 'STAFF', body: 'on it', authorUserId: 2n,
    });
    await feedbackRepository.createMessage({
      feedbackId: ticket.id, kind: 'INTERNAL', body: 'secret', authorUserId: 2n,
    });

    const other = await createTicket();
    await feedbackRepository.createMessage({ feedbackId: other.id, kind: 'SUBMITTER', body: 'other', authorUserId: 1n });
    const silent = await createTicket();
    const unread = () => feedbackRepository.countUnreadMessagesByKind([ticket.id, other.id, silent.id], 2n, ['STAFF', 'SUBMITTER']);
    expect(Object.fromEntries(await unread())).toEqual({
      [String(ticket.id)]: { STAFF: 1, SUBMITTER: 1 },
      [String(other.id)]: { SUBMITTER: 1 },
    });
    await feedbackRepository.upsertReadCursor({ feedbackId: ticket.id, userId: 2n, lastReadMessageId: first.id });
    // Another user's cursor does not count.
    await feedbackRepository.upsertReadCursor({ feedbackId: other.id, userId: 1n, lastReadMessageId: 999n });
    expect(Object.fromEntries(await unread())).toEqual({
      [String(ticket.id)]: { STAFF: 1 },
      [String(other.id)]: { SUBMITTER: 1 },
    });
    expect(await feedbackRepository.findLatestMessageIdByKinds(ticket.id, ['STAFF'])).toBe(staff.id);

    const latest = await feedbackRepository.findLatestPublicMessages([ticket.id]);
    expect(latest.get(String(ticket.id))?.body).toBe('on it');

    const thread = await feedbackRepository.listMessages(ticket.id);
    expect(thread.map((message) => message.body)).toEqual(['hello', 'on it', 'secret']);
  });

  it('upserts and deletes the read cursor on its composite key', async () => {
    const ticket = await createTicket();
    await feedbackRepository.upsertReadCursor({ feedbackId: ticket.id, userId: 1n, lastReadMessageId: 3n });
    await feedbackRepository.upsertReadCursor({ feedbackId: ticket.id, userId: 1n, lastReadMessageId: 5n });
    const cursors = await feedbackRepository.findReadCursors([ticket.id], 1n);
    expect(cursors.size).toBe(1);
    expect(cursors.get(String(ticket.id))?.lastReadMessageId).toBe(5n);
    await feedbackRepository.deleteReadCursor(ticket.id, 1n);
    expect((await feedbackRepository.findReadCursors([ticket.id], 1n)).size).toBe(0);
  });

  it('finds abandoned attachments and never deletes one that a message has', async () => {
    const add = (fileName: string) => feedbackRepository.createAttachment({
      fileName, mimeType: 'image/png', sizeBytes: 1, storageKey: `staged/x/${fileName}`, uploadedByUserId: null, stagedSessionKey: 's9',
    });
    const [left, sent] = [await add('left.png'), await add('sent.png')];
    const ticket = await createTicket();
    const message = await feedbackRepository.createMessage({ feedbackId: ticket.id, kind: 'SUBMITTER', body: 'x', authorUserId: 1n });
    await feedbackRepository.linkAttachments([sent.id], ticket.id, message.id);
    const later = new Date(Date.now() + 60_000);
    expect((await feedbackRepository.findAbandonedAttachments(later, 10)).map((row) => row.id)).toEqual([left.id]);
    expect(await feedbackRepository.findAbandonedAttachments(new Date(Date.now() - 60_000), 10)).toEqual([]);
    expect(await feedbackRepository.deleteUnlinkedAttachment(sent.id)).toBe(false);
    expect(await feedbackRepository.deleteUnlinkedAttachment(left.id)).toBe(true);
  });

  it('stages, links and counts attachments', async () => {
    const ticket = await createTicket();
    const message = await feedbackRepository.createMessage({
      feedbackId: ticket.id, kind: 'SUBMITTER', body: 'see file', authorUserId: 1n,
    });
    const staged = await Promise.all(['a.png', 'b.png'].map((fileName) => feedbackRepository.createAttachment({
      fileName,
      mimeType: 'image/png',
      sizeBytes: 10,
      storageKey: `staged/s1/${fileName}`,
      uploadedByUserId: 1n,
      stagedSessionKey: 's1',
    })));
    const ids = staged.map((row) => row.id);

    expect(await feedbackRepository.findUnlinkedAttachments(ids, 'other')).toHaveLength(0);
    expect(await feedbackRepository.findUnlinkedAttachments(ids, 's1')).toHaveLength(2);

    await feedbackRepository.linkAttachments(ids, ticket.id, message.id);
    expect(await feedbackRepository.findUnlinkedAttachments(ids)).toHaveLength(0);
    const linked = await feedbackRepository.findAttachmentById(ids[0]);
    expect(linked).toMatchObject({ feedbackId: ticket.id, messageId: message.id, stagedSessionKey: null });
    expect(await feedbackRepository.listAttachmentsByMessageIds([message.id])).toHaveLength(2);

    const counts = await feedbackRepository.countAttachmentsByFeedbackIds([ticket.id, 999n]);
    expect(counts.get(Number(ticket.id))).toBe(2);
    expect(counts.has(999)).toBe(false);
  });

  it('reads usernames from base_users', async () => {
    const names = await feedbackRepository.findUsernames([1n, 2n, 2n, 404n]);
    expect([...names.entries()].sort()).toEqual([['1', 'alice'], ['2', 'bob']]);
    expect(await feedbackRepository.userExists(1n)).toBe(true);
    expect(await feedbackRepository.userExists(404n)).toBe(false);
    expect((await feedbackRepository.findUsernames([])).size).toBe(0);
  });

  it('reads feedback subjects from base_info', async () => {
    expect(await feedbackRepository.listActiveBaseInfoChildren('100.3')).toEqual([
      { id: '100.3.1', title: null },
      { id: '100.3.2', title: 'Bug' },
    ]);
    const titles = await feedbackRepository.findBaseInfoTitles(['100.3.2', 'missing']);
    expect(titles).toEqual([{ id: '100.3.2', title: 'Bug' }]);
    expect(await feedbackRepository.findBaseInfoTitles([])).toEqual([]);
  });

  it('changes status only while it is still the expected one', async () => {
    const ticket = await createTicket();
    const at = new Date('2026-12-01T00:00:00Z');
    expect(await feedbackRepository.transitionTicket(ticket.id, 'NEW', {
      status: 'NEEDS_INFO', needsInfoAt: at,
    })).toBe(true);
    // A second change that still expects NEW loses.
    expect(await feedbackRepository.transitionTicket(ticket.id, 'NEW', { status: 'APPROVED' })).toBe(false);
    const row = await feedbackRepository.findTicketById(ticket.id);
    expect(row?.status).toBe('NEEDS_INFO');
    expect(row?.needsInfoAt?.toISOString()).toBe(at.toISOString());
  });

  it('finds NEEDS_INFO tickets that waited too long, optionally only unreminded ones', async () => {
    const old = await createTicket({ title: 'old', status: 'NEEDS_INFO' });
    const fresh = await createTicket({ title: 'fresh', status: 'NEEDS_INFO' });
    const reminded = await createTicket({ title: 'reminded', status: 'NEEDS_INFO' });
    await feedbackRepository.updateTicket(old.id, { needsInfoAt: new Date('2026-11-01T00:00:00Z') });
    await feedbackRepository.updateTicket(fresh.id, { needsInfoAt: new Date('2026-12-07T00:00:00Z') });
    await feedbackRepository.updateTicket(reminded.id, {
      needsInfoAt: new Date('2026-11-01T00:00:00Z'),
      needsInfoRemindedAt: new Date('2026-11-10T00:00:00Z'),
    });
    const before = new Date('2026-12-01T00:00:00Z');
    const all = await feedbackRepository.findNeedsInfoTickets({ before, unremindedOnly: false, limit: 10 });
    expect(all.map((row) => row.title).sort()).toEqual(['old', 'reminded']);
    const unreminded = await feedbackRepository.findNeedsInfoTickets({ before, unremindedOnly: true, limit: 10 });
    expect(unreminded.map((row) => row.title)).toEqual(['old']);
  });

  it('keeps one vote per user and moves votes by delete + add', async () => {
    const ticket = await createTicket();
    const other = await createTicket();
    expect(await feedbackRepository.addVote(ticket.id, 1n)).toBe(true);
    expect(await feedbackRepository.addVote(ticket.id, 1n)).toBe(false);
    expect(await feedbackRepository.addVote(ticket.id, 2n)).toBe(true);
    expect((await feedbackRepository.listVoterIds(ticket.id)).sort()).toEqual([1n, 2n]);
    const counts = await feedbackRepository.countVotesByFeedbackIds([ticket.id, other.id]);
    expect(counts.get(String(ticket.id))).toBe(2);
    expect(counts.has(String(other.id))).toBe(false);
    await feedbackRepository.deleteVotes(ticket.id);
    expect(await feedbackRepository.listVoterIds(ticket.id)).toEqual([]);
  });
});
