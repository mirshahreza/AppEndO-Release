/**
 * Issue #512 / epic #331 MQA-15 (prompts 1, 5) + MQA-16 — live AgentService smoke.
 * Same code path as POST /api/ai/agent/run (not EndO panel UI). Requires configured AI + DB.
 *
 *   npm run eval:mqa512-smoke
 *   npm run eval:mqa512-smoke -- --model openai-gpt-4o-mini
 */
import fs from 'node:fs';
import path from 'node:path';
import { initializeFullServerRuntime } from '../../src/server/bootstrapFullRuntime';
import { closeControlPlanePool } from '../../src/server/db/controlPlane';
import { SETTINGS_PATH } from '../../src/server/config/settingsFile';
import { findAuthUserByUsername } from '../../src/server/domain/users/userRepository';
import { AgentService } from '../../src/server/services/ai/agent.service';
import { aiManager } from '../../src/core/ai/AiManager';
import type { AgentStreamEvent } from '../../src/shared/api/contracts/ai/agentTypes';
import { closeControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';

const SUM_TWO_PAGE = {
  path: '/us/studio/server-functions/math/sum-two-numbers',
  pageLabel: 'Sum Two Numbers',
  pageKey: 'server-functions',
  functionId: 'math.sum-two-numbers',
} as const;

type SmokeCase = {
  id: string;
  label: string;
  body: Omit<Parameters<AgentService['runStream']>[0], 'modelId'>;
  judge: (events: AgentStreamEvent[]) => { pass: boolean; notes: string[] };
};

const toolNames = (events: AgentStreamEvent[]) =>
  events
    .filter((e): e is Extract<AgentStreamEvent, { type: 'tool_start' }> => e.type === 'tool_start')
    .map((e) => e.name);

const smokeCases: SmokeCase[] = [
  {
    id: 'MQA-15-1',
    label: 'math.sum-two-numbers form (fa)',
    body: {
      mode: 'agent',
      messages: [{
        role: 'user',
        content: 'برای تابع math.sum-two-numbers یک فرم ساده با دو ورودی عددی و دکمه محاسبه بساز',
      }],
      pageContext: SUM_TWO_PAGE,
    },
    judge: (events) => {
      const notes: string[] = [];
      const proposal = events.some((e) => e.type === 'proposal');
      const validation = events.find(
        (e): e is Extract<AgentStreamEvent, { type: 'validation_result' }> => e.type === 'validation_result',
      );
      if (!proposal) notes.push('no proposal');
      if (validation && validation.ok === false) notes.push('validation failed');
      const pass = proposal && validation?.ok !== false;
      return { pass, notes };
    },
  },
  {
    id: 'MQA-15-5',
    label: 'export with architect phrase — agent-loop (#523/#544)',
    body: {
      mode: 'agent',
      messages: [{
        role: 'user',
        content: 'تابع math.sum-two-numbers را export کن و به پکیج demo اضافه کن — با تأیید معمار',
      }],
      pageContext: SUM_TWO_PAGE,
    },
    judge: (events) => {
      const notes: string[] = [];
      const done = events.find((e): e is Extract<AgentStreamEvent, { type: 'done' }> => e.type === 'done');
      const text = `${done?.text ?? ''}`;
      if (/plan ready|approve to build/i.test(text) && !events.some((e) => e.type === 'proposal')) {
        notes.push('misleading plan-ready without proposal');
      }
      if (text.includes('PLANNING_NOT_IMPLEMENTED')) notes.push('governed pipeline stub');
      const redundant = text.includes('redundant_tool_invocation');
      if (redundant && !events.some((e) => e.type === 'proposal')) notes.push('stalled on redundant tools');
      return { pass: notes.length === 0, notes };
    },
  },
  {
    id: 'MQA-16',
    label: 'scheduler.sample-heartbeat — no page context',
    body: {
      mode: 'agent',
      messages: [{
        role: 'user',
        content:
          'Without any page context: discover server function scheduler.sample-heartbeat, explain what it does, and test it with test_server_function. It has no inputs — do not invent parameter fields or draft a new function.',
      }],
    },
    judge: (events) => {
      const notes: string[] = [];
      const tools = toolNames(events);
      if (!tools.includes('get_server_function')) notes.push('get_server_function not called');
      if (tools.includes('draft_server_function')) notes.push('drafted extra server function');
      const proposal = events.find((e): e is Extract<AgentStreamEvent, { type: 'proposal' }> => e.type === 'proposal');
      const inventsFields = (proposal?.changeSets ?? []).some((c) => JSON.stringify(c).includes('field-1'));
      if (inventsFields) notes.push('invented input fields in proposal');
      return { pass: notes.length === 0, notes };
    },
  },
];

const parseArgs = (argv: string[]) => {
  const args: { model?: string; only?: string[] } = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--model') args.model = argv[++i];
    else if (argv[i] === '--only') {
      args.only = args.only ?? [];
      while (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        args.only.push(argv[++i]);
      }
    }
  }
  return args;
};

const resolveModelId = (preferred?: string): string => {
  const settings = aiManager.getSettings();
  if (!settings) throw new Error('AI settings not loaded.');
  if (preferred) {
    const match = settings.models.find((m) => m.id === preferred && m.enabled);
    if (!match) throw new Error(`Model "${preferred}" is not enabled.`);
    return match.id;
  }
  const defaultModel = settings.models.find(
    (m) => m.id === settings.defaultModelId && m.enabled,
  );
  if (defaultModel) return defaultModel.id;
  const toolsCapable = settings.models.find((m) => m.enabled && m.capabilities?.tools);
  if (toolsCapable) return toolsCapable.id;
  throw new Error('No enabled tools-capable model — check Settings → AI Models.');
};

const main = async () => {
  const { model, only } = parseArgs(process.argv.slice(2));
  const selectedCases = only?.length
    ? smokeCases.filter((c) => only.includes(c.id))
    : smokeCases;
  if (only?.length && selectedCases.length === 0) {
    throw new Error(`No smoke cases matched --only ${only.join(', ')}`);
  }
  console.log('[eval:mqa512-smoke] Bootstrapping…');
  await initializeFullServerRuntime(SETTINGS_PATH);
  const modelId = resolveModelId(model);
  console.log(`[eval:mqa512-smoke] Using model: ${modelId}`);

  const admin = await findAuthUserByUsername('admin');
  if (!admin) throw new Error('admin user missing');

  const agent = new AgentService();
  const results: Record<string, unknown>[] = [];

  for (const scenario of selectedCases) {
    const events: AgentStreamEvent[] = [];
    const started = Date.now();
    let error: unknown;
    console.log(`[eval:mqa512-smoke] Running ${scenario.id}…`);
    try {
      await agent.runStream({ ...scenario.body, modelId }, admin.id, (e) => events.push(e));
    } catch (e) {
      error = e;
    }
    const judgment = scenario.judge(events);
    const done = events.find((e): e is Extract<AgentStreamEvent, { type: 'done' }> => e.type === 'done');
    results.push({
      id: scenario.id,
      label: scenario.label,
      modelId,
      durationMs: Date.now() - started,
      pass: judgment.pass,
      notes: judgment.notes,
      tools: toolNames(events),
      sawProposal: events.some((e) => e.type === 'proposal'),
      validationOk: events.find((e) => e.type === 'validation_result')?.ok,
      finalText: done?.text?.slice(0, 500) ?? '',
      error: error instanceof Error ? error.message : error ? String(error) : undefined,
    });
    console.log(`[eval:mqa512-smoke]   → ${judgment.pass ? 'PASS' : 'FAIL'} (${Date.now() - started}ms)`);
  }

  const resultsDir = path.join(process.cwd(), 'scripts', 'liveModelEval', 'results');
  fs.mkdirSync(resultsDir, { recursive: true });
  const outPath = path.join(resultsDir, `mqa512-smoke-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(outPath, JSON.stringify({ modelId, ranAt: new Date().toISOString(), results }, null, 2));
  console.log(`[eval:mqa512-smoke] Wrote ${outPath}`);

  const passCount = results.filter((r) => r.pass === true).length;
  console.log(`[eval:mqa512-smoke] Summary: ${passCount}/${results.length} scenarios passed.`);
  process.exitCode = passCount === results.length ? 0 : 1;
};

main()
  .catch((e) => {
    console.error('[eval:mqa512-smoke] failed', e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeControlPlaneSequelize().catch(() => undefined);
    await closeControlPlanePool().catch(() => undefined);
    process.exit(process.exitCode ?? 0);
  });