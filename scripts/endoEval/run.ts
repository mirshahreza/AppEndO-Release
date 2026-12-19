/**
 * #201 phase 3 — EndO coding eval. Box/local only (never GitHub CI).
 *
 *   npm run eval:endo                       # replay: score the reference answers (no model)
 *   npm run eval:endo -- --verify           # + fresh-worktree typecheck and tests
 *   npm run eval:endo -- --mode live [--model <id>] [--only a,b] [--verify]
 *
 * Live mode runs each prompt through the real AgentService (same path as /api/ai/agent/run)
 * with the app's configured AI models and scores the proposal it returns.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AgentStreamEvent, ChangeSet } from '../../src/shared/api/contracts/ai/agentTypes';
import { ENDO_EVAL_TASKS, type EndoEvalTask } from './tasks';
import { scoreEndoTask, type EndoEvalScore } from './score';
import { verifyInFreshWorktree } from './verify';
import { closeControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';

const parseArgs = (argv: string[]) => {
  const args: { mode: 'replay' | 'live'; model?: string; only?: string[]; verify: boolean } = { mode: 'replay', verify: false };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--mode') args.mode = argv[++index] === 'live' ? 'live' : 'replay';
    else if (argv[index] === '--model') args.model = argv[++index];
    else if (argv[index] === '--only') args.only = argv[++index]?.split(',').map((id) => id.trim());
    else if (argv[index] === '--verify') args.verify = true;
  }
  return args;
};

type ProposalSource = (task: EndoEvalTask) => Promise<ChangeSet[]>;

const liveSource = async (model?: string): Promise<{ source: ProposalSource; close: () => Promise<void> }> => {
  const { initializeFullServerRuntime } = await import('../../src/server/bootstrapFullRuntime');
  const { SETTINGS_PATH } = await import('../../src/server/config/settingsFile');
  const { findAuthUserByUsername } = await import('../../src/server/domain/users/userRepository');
  const { AgentService } = await import('../../src/server/services/ai/agent.service');
  const { aiManager } = await import('../../src/core/ai/AiManager');
  const { closeControlPlanePool } = await import('../../src/server/db/controlPlane');
  await initializeFullServerRuntime(SETTINGS_PATH);
  const settings = aiManager.getSettings();
  const modelId = model ?? settings?.defaultModelId;
  if (!modelId) throw new Error('No model: pass --model or set a default model in AI settings.');
  const admin = await findAuthUserByUsername('admin');
  if (!admin) throw new Error('User "admin" not found.');
  const agentService = new AgentService();
  return {
    source: async (task) => {
      const events: AgentStreamEvent[] = [];
      await agentService.runStream(
        { mode: 'agent', modelId, messages: [{ role: 'user', content: task.prompt }] },
        admin.id,
        (event) => events.push(event),
      ).catch(() => undefined);
      const proposal = events.find((event): event is Extract<AgentStreamEvent, { type: 'proposal' }> => event.type === 'proposal');
      return proposal?.changeSets ?? [];
    },
    close: async () => {
      await closeControlPlaneSequelize().catch(() => undefined);
      await closeControlPlanePool().catch(() => undefined);
    },
  };
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const tasks = ENDO_EVAL_TASKS.filter((task) => !args.only || args.only.includes(task.id));
  const live = args.mode === 'live' ? await liveSource(args.model) : null;
  const source: ProposalSource = live?.source ?? (async (task) => task.reference());
  const results: EndoEvalScore[] = [];
  try {
    for (const task of tasks) {
      const changeSets = await source(task);
      const score = scoreEndoTask(task, changeSets);
      if (args.verify && !task.expectRefusal && score.passed) {
        score.checks.push(...verifyInFreshWorktree(changeSets, task.testFiles));
        score.passed = score.checks.every((check) => check.ok);
      }
      results.push(score);
      console.log(`[${score.passed ? 'PASS' : 'FAIL'}] ${task.area.padEnd(10)} ${task.id}`);
      score.checks.filter((check) => !check.ok).forEach((check) => console.log(`        ✗ ${check.id}${check.detail ? ` — ${check.detail}` : ''}`));
    }
  } finally {
    await live?.close();
  }
  const passed = results.filter((result) => result.passed).length;
  console.log(`\nEndO eval (${args.mode}${args.verify ? ', verify' : ''}): ${passed}/${results.length} passed`);
  const outDir = path.join(os.tmpdir(), 'appendo-endo-eval');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `result-${args.mode}-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  console.log(`Results: ${outFile}`);
  process.exitCode = passed === results.length ? 0 : 1;
};

void main();
