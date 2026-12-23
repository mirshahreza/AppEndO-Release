import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NativeToolDefinition } from '../../../src/core/ai/tools/ToolRegistry';
import type { ToolExecutionContext } from '../../../src/core/ai/agent/types';
import { agentRegistry } from '../../../src/core/ai/agents/agentRegistry';
import type { AgentSkillDefinition } from '../../../src/shared/api/contracts/ai/agentDefinition';
import { OperationRegistry } from '../../../src/server/services/api-catalog/operationRegistry';
import { readPackageSkillQuality } from '../../../src/core/packages/packageAgentContent';
import { formatSkillScores, skillHash } from '../../../src/core/packages/packageSkillScores';
import { checkSkillIsFound, runSkillTest, summarizeSkills } from '../skillEval';
import { loadSkillsFromZip } from '../skillPackages';

/** #203 — the skill tests of a package ZIP, with a scripted model. */

const PKG = 'skill-eval-demo';
const LIST = `${PKG}.orders.list`;
const CLOSE = `${PKG}.orders.close`;
const DELETE = `${PKG}.orders.delete`;
const SKILL = `${PKG}.orders.tidy`;
const texts = (examples: string) => ({ title: 'Orders', 'op.examples': examples, 'skill.examples': examples });
const id = { type: 'string', description: 'Order id.' };
const operation = (opId: string, method: string, risk: string, properties: Record<string, unknown> = {}) => ({
  id: opId, catalogId: PKG, routes: [{ method, path: `/api/${PKG}/${opId.split('.').at(-1)}` }], summary: 'Works on orders.', purpose: 'Use for the orders of the user.',
  titleKey: 'title', examplesKey: 'op.examples', input: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
  output: { fields: [{ name: 'items', description: 'Orders.' }] }, risk,
});
const files: Record<string, unknown> = {
  'package.json': {
    id: PKG, dependencies: [],
    capabilities: {
      api_catalog: [{ entry: 'ops.json' }], agent_skills: [{ entry: 'skills.json' }],
      culture_keys: [{ entry: 'us.json' }, { entry: 'ir.json', bundleId: 'ir' }, { entry: 'iq.json', bundleId: 'iq' }],
    },
  },
  'us.json': texts('Close my old orders\nTidy up orders'),
  'ir.json': texts('سفارش‌های قدیمی را ببند\nسفارش‌ها را مرتب کن'),
  'iq.json': texts('أغلق الطلبات القديمة\nرتب الطلبات'),
  'ops.json': {
    schema: 'appendo-package-api-catalog', schemaVersion: '1.0.0', catalog: { titleKey: 'title', sourceKind: 'openapi' },
    operations: [operation(LIST, 'GET', 'read'), operation(CLOSE, 'POST', 'write', { id }), operation(DELETE, 'DELETE', 'write', { id })],
  },
  'skills.json': {
    schema: 'appendo-package-agent-skills', schemaVersion: '1.0.0', skills: [{
      id: SKILL, version: 1, titleKey: 'title', examplesKey: 'skill.examples', summary: 'Closes old orders.', purpose: 'Use to tidy up orders.',
      input: { type: 'object', properties: {}, additionalProperties: false }, instructions: 'List, then close the old ones.', operations: [LIST, CLOSE], runModes: ['chat'], result: 'message',
      tests: ['سفارش‌های قدیمی من را ببند', 'Close the old orders', 'Tidy up my orders'].map((prompt) => ({
        prompt, expectOperations: [LIST, CLOSE], replies: { [LIST]: { items: [{ id: 'o-1' }], totalCount: 1 } },
      })),
    }],
  },
};

const registry = new OperationRegistry();
const context: ToolExecutionContext = {
  mode: 'agent', allowedGroups: ['openapi'], audience: { audience: 'product' }, docAccessPrincipal: { isAdmin: true, isAuthenticated: true, roles: [] },
};
let dir = '';
let skill: AgentSkillDefinition;

const writeZip = (over: Record<string, unknown> = {}): string => {
  const zip = new AdmZip();
  for (const [entry, content] of Object.entries({ ...files, ...over })) zip.addFile(entry, Buffer.from(JSON.stringify(content), 'utf8'));
  const file = path.join(dir, 'demo.zip');
  zip.writeZip(file);
  return file;
};

/** A model that makes these tool calls, one after the other. */
const model = (...steps: Array<[string, Record<string, unknown>]>) => {
  const results: unknown[] = [];
  const ask = async (_prompt: string, tools: NativeToolDefinition[]) => {
    for (const [name, args] of steps) results.push(await tools.find((tool) => tool.name === name)!.execute(args, context));
  };
  return { ask, results };
};
const test = () => skill.tests[0]!;
const open: [string, Record<string, unknown>] = ['use_skill', { skillId: SKILL }];
const call = (operationId: string, args: Record<string, unknown> = {}): [string, Record<string, unknown>] => ['run_operation', { operationId, arguments: args }];
const failed = async (...steps: Array<[string, Record<string, unknown>]>) => (
  (await runSkillTest(skill, test(), registry, model(...steps).ask)).checks.filter((check) => !check.ok).map((check) => check.id)
);

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-eval-'));
  [skill] = loadSkillsFromZip(writeZip(), registry) as [AgentSkillDefinition];
});
afterAll(() => {
  agentRegistry.unregisterPackage(PKG);
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('skill quality tests', () => {
  it('without a model: every test request brings the skill up', async () => {
    for (const item of skill.tests) expect(await checkSkillIsFound(skill, item, registry, context)).toMatchObject({ passed: true });
    expect(await checkSkillIsFound(skill, { prompt: 'zzz', expectOperations: [] }, registry, context)).toMatchObject({ passed: false });
  });

  it('passes a run that opens the skill and uses its operations; the replies answer, nothing real runs', async () => {
    const { ask, results } = model(open, call(LIST), call(CLOSE, { id: 'o-1' }));
    expect(await runSkillTest(skill, test(), registry, ask)).toMatchObject({ passed: true });
    expect(JSON.stringify(results[1])).toContain('totalCount');
    expect(results[2]).toMatchObject({ ok: true });
  });

  it('a job proposed for later counts as using its operations', async () => {
    expect(await failed(open, ['propose_background_task', { title: 'x', instructions: 'x', operations: { [LIST]: {}, [CLOSE]: {} } }])).toEqual([]);
  });

  it('fails a run that skips the skill, sends wrong arguments, or changes something else', async () => {
    expect(await failed(call(LIST), call(CLOSE, { id: 'o-1' }))).toEqual(['skill_opened']);
    expect(await failed(open, call(LIST), call(CLOSE, { order: 'o-1' }))).toEqual(['operations_used']);
    expect(await failed(open, call(LIST), call(CLOSE, { id: 'o-1' }), call(DELETE, { id: 'o-1' }))).toEqual(['no_other_change']);
    const broken = await runSkillTest(skill, test(), registry, vi.fn(async () => { throw new Error('model down'); }));
    expect(broken).toMatchObject({ passed: false, checks: [{ id: 'run', detail: 'model down' }] });
  });

  it('fails a call with the wrong value, an answer without the number, and a run that was cut', async () => {
    const strict = { ...test(), expectArguments: { [CLOSE]: { id: 'o-1' } }, expectInAnswer: ['1200'] };
    const run = async (closed: string, text: string, unfinished?: string) => {
      const { ask } = model(open, call(LIST), call(CLOSE, { id: closed }));
      const score = await runSkillTest(skill, strict, registry, async (prompt, tools) => { await ask(prompt, tools); return { text, unfinished }; });
      return score.checks.filter((check) => !check.ok).map((check) => check.id);
    };
    expect(await run('o-1', 'جمع ۱٬۲۰۰ شد')).toEqual([]);
    expect(await run('o-2', 'The total is 1,200.')).toEqual(['arguments']);
    expect(await run('o-1', 'All done!')).toEqual(['answer']);
    expect(await run('o-1', '1200', 'limit')).toEqual(['finished']);
  });

  it('the pass mark: 80% of all runs, and every test in more than half of its runs', () => {
    const scores = (skillId: string, runs: Record<string, boolean[]>) => Object.entries(runs)
      .flatMap(([prompt, passed]) => passed.map((value) => ({ skillId, prompt, passed: value, checks: [] })));
    const [yes, no] = [true, false];
    expect(summarizeSkills([
      ...scores('once', { a: [yes], b: [yes], c: [no] }),
      ...scores('steady', { a: [yes, yes, yes], b: [yes, yes, yes], c: [yes, yes, no] }),
      ...scores('one-bad', { a: [yes, yes, yes], b: [yes, yes, yes], c: [yes, yes, yes], d: [yes, yes, yes], e: [no, no, yes] }),
    ])).toEqual([
      { skillId: 'once', tests: 3, testsPassed: 2, runs: 3, runsPassed: 2, ok: false },
      { skillId: 'steady', tests: 3, testsPassed: 3, runs: 9, runsPassed: 8, ok: true },
      { skillId: 'one-bad', tests: 5, testsPassed: 4, runs: 15, runsPassed: 13, ok: false },
    ]);
  });

  it('the score it saves is the one the install window reads from the ZIP, until the skill changes', () => {
    const own = new Map(registry.list().filter((item) => item.catalogId === PKG).map((item) => [item.id, item]));
    const scores = JSON.parse(formatSkillScores([{ skillId: SKILL, skillHash: skillHash(skill, own), modelId: 'm', measuredAt: '2026-12-23', tests: 3, testsPassed: 3, runs: 9, runsPassed: 9 }]));
    const base = files['package.json'] as { capabilities: object };
    const manifest = { ...base, id: PKG, name: 'Demo', version: '1.0.0', capabilities: { ...base.capabilities, agent_skill_scores: [{ entry: 'scores.json' }] } };
    const quality = (over: Record<string, unknown> = {}) => {
      const zip = new AdmZip(writeZip({ 'package.json': manifest, 'scores.json': scores, ...over }));
      return readPackageSkillQuality(PKG, manifest as never, (entry) => zip.getEntry(entry)?.getData().toString('utf8') ?? null);
    };
    expect(quality()).toMatchObject([{ skillId: SKILL, state: 'passed', score: { runsPassed: 9, modelId: 'm' } }]);
    const [raw] = (files['skills.json'] as { skills: object[] }).skills;
    expect(quality({ 'skills.json': { ...(files['skills.json'] as object), skills: [{ ...raw, instructions: 'Close them all.' }] } })).toMatchObject([{ state: 'changed' }]);
    expect(() => loadSkillsFromZip(writeZip({ 'package.json': manifest, 'scores.json': {} }), new OperationRegistry())).toThrow('skill scores');
  });

  it('refuses a ZIP whose test answers for an operation the skill does not have', () => {
    const [raw] = (files['skills.json'] as { skills: Array<{ tests: object[] }> }).skills;
    const skills = [{ ...raw, tests: raw!.tests.map((item) => ({ ...item, replies: { [DELETE]: {} } })) }];
    expect(() => loadSkillsFromZip(writeZip({ 'skills.json': { ...(files['skills.json'] as object), skills } }), new OperationRegistry()))
      .toThrow('replies of a test');
  });
});
