import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const holder = vi.hoisted(() => ({ sequelize: null as unknown, notify: vi.fn(async (_input: Record<string, unknown>) => undefined) }));
vi.mock('../../../db/controlPlaneSequelize', () => ({ getControlPlaneSequelize: () => holder.sequelize, controlPlaneSequelizeSyncOptions: () => ({}) }));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotification: holder.notify }));

import { agentRegistry } from '../../../../core/ai/agents/agentRegistry';
import type { PackageManifest } from '../../../../core/packages/PackageManifestValidator';
import { getAgentOverrideModel } from '../../../domain/ai/agentOverrideSequelizeModels';
import { getAgentStopModel } from '../../../domain/ai/agentStopSequelizeModels';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { getDelegatedGrantModel } from '../../../domain/ai/delegatedGrantSequelizeModels';
import { getScheduledActionModel, getScheduledRunModel } from '../../../domain/ai/scheduledActionSequelizeModels';
import { apiCatalogRepository } from '../../../domain/api-catalog/apiCatalogRepository';
import { ensureApiCatalogTables, resetApiCatalogModelsForTests } from '../../../domain/api-catalog/apiCatalogSequelizeModels';
import * as jobs from '../../../domain/jobs/jobRepository';
import { ensureRecordEventTables, resetRecordEventModelCacheForTests } from '../../../domain/record-events/recordEventSequelizeModels';
import * as userRepository from '../../../domain/users/userRepository';
import { integrationUserEventPublishExecutor } from '../../../domain/workflow/actions/corePack/eventActions';
import { createDelegatedGrant, renewOwnDelegatedGrant, toMyGrant } from '../../ai/delegatedGrants.service';
import { executeFindSkills, executeUseSkill } from '../../ai/mcp/builtin/agentSkillTools';
import { onUserEvent, pauseWorkWithoutItsPackage, settleScheduledRun, startPendingRuns } from '../../ai/scheduledActionRunner';
import { createScheduledAction, listOwnScheduledActions, listUserEvents, resumeOwnScheduledAction } from '../../ai/scheduledActions.service';
import { createOperationExecutor } from '../../api-catalog/operationExecutor';
import { operationRegistry } from '../../api-catalog/operationRegistry';
import { publishPackageUserEvent } from '../../notifications/packageUserEvents';
import { setUserEventListener } from '../../notifications/userEvents';
import { removePackageApiCatalog, syncPackageApiCatalogFromInstall } from '../packageApiCatalogLifecycle.service';

/**
 * #203, end condition of part one — a package adds a job the assistant can do by being installed,
 * with nothing about it in the core. The package here exists only in this file.
 */

const PKG = 'agent-contract-demo';
const VERSION = '1.0.0';
const OP = `${PKG}.shipments.list`;
const SKILL = `${PKG}.shipments.digest`;
const EVENT = `${PKG}.shipment.arrived`;
const TZ = 'Asia/Tehran';

const texts = (title: string, examples: string, skillTitle: string, skillExamples: string, event: string) => ({
  'op.title': title, 'op.examples': examples, 'skill.title': skillTitle, 'skill.examples': skillExamples, [`agentEvents.${EVENT}.title`]: event,
});
const manifest = {
  $schemaVersion: '1.0', id: PKG, name: 'Demo', version: VERSION, requiredAppVersion: '>=1.0.0', dependencies: [],
  capabilities: {
    apis: [], ui_components: [], db_objects: [], mcp_servers: [], install_hooks: [], edge_models: [], edge_apis: [], edge_model_studio_meta: [],
    api_catalog: [{ entry: 'ops.json' }],
    agent_skills: [{ entry: 'skills.json' }],
    agent_events: [{ entry: 'events.json' }],
    culture_keys: [{ entry: 'us.json' }, { entry: 'ir.json', bundleId: 'ir' }, { entry: 'iq.json', bundleId: 'iq' }],
  },
  overridePolicy: { apis: 'deny', ui_components: 'deny', db_objects: 'deny', mcp_servers: 'deny' },
  integrity: { algorithm: 'sha256', artifactHash: '0'.repeat(64) },
} as unknown as PackageManifest;

let root = '';
let before: string | undefined;

/** Writes the ZIP and installs it the way install and update do. */
const install = async (input: Record<string, unknown> = { type: 'object', properties: {}, additionalProperties: false }, over: Record<string, unknown> = {}) => {
  const files: Record<string, unknown> = {
    'us.json': texts('Shipments', 'List shipments\nWhich shipments came', 'Shipment digest', 'Tell me about new shipments\nShipment digest', 'A shipment arrives'),
    'ir.json': texts('محموله‌ها', 'محموله‌ها را نشان بده\nکدام محموله رسید', 'خلاصه‌ی محموله‌ها', 'خلاصه‌ی محموله‌های تازه را بگو\nگزارش محموله‌ها', 'رسیدن یک محموله'),
    'iq.json': texts('الشحنات', 'اعرض الشحنات\nأي شحنة وصلت', 'ملخص الشحنات', 'أخبرني عن الشحنات\nملخص الشحنات', 'وصول شحنة'),
    'ops.json': {
      schema: 'appendo-package-api-catalog', schemaVersion: '1.0.0', catalog: { titleKey: 'op.title', sourceKind: 'openapi' },
      operations: [{
        id: OP, catalogId: PKG, routes: [{ method: 'GET', path: `/api/${PKG}/shipments` }], summary: 'Lists the shipments.', purpose: 'Use to see what arrived.',
        titleKey: 'op.title', examplesKey: 'op.examples', input, output: { fields: [{ name: 'items', description: 'The shipments.' }] }, risk: 'read',
      }],
    },
    'skills.json': {
      schema: 'appendo-package-agent-skills', schemaVersion: '1.0.0', skills: [{
        id: SKILL, version: 1, titleKey: 'skill.title', examplesKey: 'skill.examples', summary: 'Sums up the shipments.', purpose: 'Use when the user wants a digest of shipments.',
        input: { type: 'object', properties: {}, additionalProperties: false }, instructions: 'List the shipments and sum them up.', operations: [OP], runModes: ['chat', 'background'],
        grant: { maxRisk: 'read', preApproved: [] }, result: 'message',
        tests: ['خلاصه‌ی محموله‌ها را بده', 'Sum up the shipments', 'Shipment digest'].map((prompt) => ({ prompt, expectOperations: [OP] })),
      }],
    },
    'events.json': { schema: 'appendo-package-agent-events', schemaVersion: '1.0.0', events: [{ id: EVENT, summary: 'A shipment of the user arrives.' }] },
    ...over,
  };
  const dir = path.join(root, 'artifacts', PKG);
  fs.mkdirSync(dir, { recursive: true });
  const zip = new AdmZip();
  for (const [entry, content] of Object.entries(files)) zip.addFile(entry, Buffer.from(JSON.stringify(content), 'utf8'));
  zip.writeZip(path.join(dir, `${VERSION}.zip`));
  return syncPackageApiCatalogFromInstall(PKG, VERSION, manifest);
};

const executor = createOperationExecutor({
  registry: operationRegistry,
  loadCatalogState: async () => ({ enabled: true, attachedCatalogIds: new Set([PKG]) }),
  loadOverrides: async () => new Map(),
  canAccessRoute: async () => true,
  resolveIdentity: () => null,
  dispatch: async () => ({ statusCode: 200, body: {} }),
  writeCallLog: async () => undefined,
});
const chat = { emit: vi.fn(), mode: 'agent', allowedGroups: [], actorUserId: 7, audience: { audience: 'product', portal: 'demo' } } as never;
const enqueue = vi.spyOn(jobs, 'enqueueAgentTaskJob');
const db = () => holder.sequelize as Sequelize;

/** What the user's click on the proposal card saves. */
const leaveToAssistant = async (id: string) => {
  const grant = await createDelegatedGrant({
    ownerUserId: 7, subjectKind: 'scheduled_action', subjectId: id, title: 'Digest', skillId: SKILL, operations: [{ operationId: OP }], maxRisk: 'read', createdVia: 'ui',
  }, new Map());
  await createScheduledAction({
    actionKey: id, ownerUserId: 7, kind: 'agent', title: 'Digest', instructions: 'Sum up.', schedule: { kind: 'event', eventType: EVENT, timeZone: TZ }, grantId: grant.id, skillId: SKILL,
  });
  return grant;
};
const mine = async () => (await listOwnScheduledActions(7))[0]!;
const arrived = (key: string, userId = 7) => publishPackageUserEvent({ eventId: EVENT, userId, key, title: 'Arrived', body: `Shipment ${key}` });

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-agent-contract-'));
  before = process.env.PACKAGE_STORAGE_ROOT;
  process.env.PACKAGE_STORAGE_ROOT = root;
  holder.notify.mockClear();
  resetApiCatalogModelsForTests();
  resetRecordEventModelCacheForTests();
  holder.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  await ensureApiCatalogTables(db());
  await ensureRecordEventTables(db());
  for (const model of [getAgentOverrideModel, getDelegatedGrantModel, getAiAgentRunModel, getAgentStopModel, getScheduledActionModel, getScheduledRunModel]) await model(db()).sync();
  await db().query('CREATE UNIQUE INDEX uq_slot ON base_ai_scheduled_runs (action_id, slot_key)');
  vi.spyOn(userRepository, 'findAuthUserRecordById').mockResolvedValue({ id: 7, email: 'u@example.test', role: 'CLERK', roles: ['CLERK'], locked: false } as never);
  vi.spyOn(apiCatalogRepository, 'countWritesUnderGrant').mockResolvedValue(0);
  enqueue.mockReset().mockResolvedValue(31);
});

afterEach(async () => {
  setUserEventListener(null);
  agentRegistry.unregisterPackage(PKG);
  operationRegistry.clearForTests();
  await db().close();
  resetApiCatalogModelsForTests();
  process.env.PACKAGE_STORAGE_ROOT = before;
  fs.rmSync(root, { recursive: true, force: true });
});

describe('a package teaches the assistant a job', () => {
  it('by install only: found by a Persian phrase, opened, and run without the user on the package\'s own event', async () => {
    expect(await executeFindSkills({ query: 'خلاصه‌ی محموله‌های تازه' }, chat, executor)).toMatchObject({ data: { items: [] } });
    expect(await install()).toEqual({ ok: true });
    expect(await executeFindSkills({ query: 'خلاصه‌ی محموله‌های تازه را می‌خواهم' }, chat, executor)).toMatchObject({ data: { items: [{ id: SKILL }] } });
    expect(await executeUseSkill({ skillId: SKILL }, chat, executor)).toMatchObject({ ok: true, data: { operations: [{ id: OP }] } });
    expect(listUserEvents()).toContainEqual({ eventType: EVENT, titleKey: `agentEvents.${EVENT}.title`, summary: 'A shipment of the user arrives.' });

    const grant = await leaveToAssistant('digest-1');
    const heard: Array<Promise<number>> = [];
    setUserEventListener(async (event) => { heard.push(onUserEvent(event)); });
    arrived('s-1');
    arrived('s-1');
    arrived('s-2', 8);
    // The same shipment counts once, and another user's arrival is not this user's.
    expect((await Promise.all(heard)).sort()).toEqual([0, 0, 1]);
    await startPendingRuns(new Date(Date.now() + 1000));
    expect(enqueue).toHaveBeenCalledTimes(1);
    const job = enqueue.mock.calls[0]![0];
    expect(job).toMatchObject({ actorUserId: 7, grantId: grant.id, scheduled: { actionId: 'digest-1', fromEvent: true } });
    expect(job.messages[0]!.content).toContain(`Use the skill ${SKILL}.`);
    await settleScheduledRun(job.taskId, { status: 'completed', text: '1 shipment' });
    expect(await mine()).toMatchObject({ status: 'active', lastRun: { status: 'completed', result: '1 shipment' } });
  });

  it('an update that asks for more stops the work until the user allows it again', async () => {
    await install();
    const grant = await leaveToAssistant('digest-1');
    expect(await install()).toEqual({ ok: true });
    expect(await pauseWorkWithoutItsPackage()).toBe(0);

    await install({ type: 'object', properties: { depot: { type: 'string', description: 'Depot id.' } }, required: ['depot'], additionalProperties: false });
    expect(await pauseWorkWithoutItsPackage()).toBe(1);
    expect(await pauseWorkWithoutItsPackage()).toBe(0);
    expect(await mine()).toMatchObject({ status: 'paused', statusReason: 'breaking_change' });
    expect(holder.notify).toHaveBeenCalledTimes(1);
    await expect(resumeOwnScheduledAction('digest-1', 7)).rejects.toMatchObject({ statusCode: 409 });
    await expect(renewOwnDelegatedGrant(grant.id, 7, undefined, { byPerson: false })).rejects.toMatchObject({ statusCode: 403 });
    const renewed = await renewOwnDelegatedGrant(grant.id, 7);
    expect(toMyGrant(grant, new Map()).hasChanged).toBe(true);
    expect(toMyGrant(renewed, new Map()).hasChanged).toBeUndefined();
    expect(await resumeOwnScheduledAction('digest-1', 7)).toMatchObject({ status: 'active' });
  });

  it('removing it stops the work with a word to the user and leaves nothing of it', async () => {
    await install();
    await leaveToAssistant('digest-1');
    await getAgentOverrideModel(db()).create({ targetKind: 'skill', targetKey: SKILL, enabled: true } as never);
    await removePackageApiCatalog(PKG);

    expect(await pauseWorkWithoutItsPackage()).toBe(1);
    expect(await mine()).toMatchObject({ status: 'paused', statusReason: 'package_missing' });
    expect(holder.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, title: 'Paused: Digest' }));
    await expect(resumeOwnScheduledAction('digest-1', 7)).rejects.toMatchObject({ statusCode: 409 });

    expect(agentRegistry.listSkills({ includeDisabled: true })).toEqual([]);
    expect(agentRegistry.listEvents()).toEqual([]);
    expect(operationRegistry.get(OP)).toBeUndefined();
    expect(await getAgentOverrideModel(db()).count()).toBe(0);
    expect((await apiCatalogRepository.listCatalogs()).some((row) => row.id === PKG)).toBe(false);
    expect(() => arrived('s-9')).toThrow('not declared');
    // Installed again, the user can go on.
    await install();
    expect(await resumeOwnScheduledAction('digest-1', 7)).toMatchObject({ status: 'active' });
  });

  it('work does not start while packages are being read, and is not taken for work without its package', async () => {
    await install();
    await leaveToAssistant('digest-1');
    await onUserEvent({ id: 'e1', userId: 7, type: EVENT, title: 't', body: 'b' });
    const endLoad = agentRegistry.beginPackageLoad();
    await startPendingRuns(new Date(Date.now() + 1000));
    expect(enqueue).not.toHaveBeenCalled();
    endLoad();
    await startPendingRuns(new Date(Date.now() + 120_000));
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect((await mine()).status).toBe('active');
  });

  it.each([
    [{ id: 'other.thing', summary: 'x' }, 'id must be'],
    [{ id: `${PKG}.no.text`, summary: 'x' }, 'has no text'],
    [{ id: EVENT, summary: '' }, 'summary must be'],
    [{ id: EVENT, summary: 'رسید' }, 'summary is not English'],
    [{ id: EVENT, summary: 'x', payload: {} }, 'unknown field "payload"'],
  ])('refuses a package with event %#', async (event, message) => {
    const result = await install(undefined, { 'events.json': { schema: 'appendo-package-agent-events', schemaVersion: '1.0.0', events: [event] } });
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? '' : result.details?.join('\n')).toContain(message);
  });

  it('a workflow publishes an event with the core action, and an undeclared one is refused', async () => {
    await install();
    const heard = vi.fn(async () => undefined);
    setUserEventListener(heard);
    const publish = (input: Record<string, unknown>) => integrationUserEventPublishExecutor.execute({} as never, {}, input as never);
    expect(await publish({ eventId: EVENT, userId: 7, key: 's-1', title: 'Arrived' })).toMatchObject({ status: 'SUCCEEDED' });
    expect(heard).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, type: EVENT }));
    expect(await publish({ eventId: `${PKG}.none`, userId: 7, key: 's-1', title: 'x' })).toMatchObject({ status: 'FAILED' });
    expect(await publish({ eventId: EVENT, key: 's-1', title: 'x' })).toMatchObject({ status: 'FAILED' });
  });
});
