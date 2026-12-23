/**
 * #201 phase 3 — EndO coding eval. Box/local only (never GitHub CI).
 *
 *   npm run eval:endo                       # replay: score the reference answers (no model)
 *   npm run eval:endo -- --verify           # + fresh-worktree typecheck and tests
 *   npm run eval:endo -- --mode live [--model <id>] [--only a,b] [--verify]
 *   npm run eval:endo -- --kind workflow    # only one kind: coding | workflow | sql | all
 *   npm run eval:endo -- --mode live --model <id> --verify --record   # + write the live numbers
 *
 * Live mode runs each prompt through the real AgentService (same path as /api/ai/agent/run)
 * with the app's configured AI models and scores the proposal it returns.
 *
 * #31 Phase 3 — kind `workflow` (workflowTasks.ts): replay applies each reference with the real
 * draft reducer and scores that end state; live drives a running, signed-in app over HTTP
 * (workflowLive.ts; needs ENDO_EVAL_BASE_URL, ENDO_EVAL_USERNAME, ENDO_EVAL_PASSWORD). The report
 * gives a pass rate per kind (decision 20). Live mode defaults to `--kind coding`.
 *
 * #31 Phase 4 — kind `sql` (sqlTasks.ts): replay runs each reference's tool calls against an
 * in-memory SQLite fixture (sqlReplay.ts) and scores the transcript (sqlVerify.ts). Live SQL runs
 * are not wired yet: see README.md (SQL tasks, live).
 *
 * #203 — kind `skills` (skills.ts): the quality tests that packages ship with their skills.
 *   npm run eval:endo -- --kind skills --package-zip <file>[,<file>]          # no model: is it found
 *   npm run eval:endo -- --kind skills --mode live [--model <id>] [--package-zip <file>] [--repeat 3] [--save <scores file>]
 *
 * #31 decision 20 — the report prints, per kind, the pass rate, its bar and the autonomy ceiling
 * that follows. `--mode live --model <id> --record` writes this run's numbers per kind and coding
 * sub-kind to `src/core/ai/eval/latestResults.json`, which the server uses to cap the chat.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AgentStreamEvent, ChangeSet } from '../../src/shared/api/contracts/ai/agentTypes';
import { ENDO_EVAL_TASKS, type EndoEvalTask } from './tasks';
import { scoreEndoTask, summarizeByKind, type EndoEvalScore } from './score';
import { verifyInFreshWorktree } from './verify';
import { WORKFLOW_EVAL_TASKS } from './workflowTasks';
import { buildReferenceEndState, verifyWorkflowTask, type WorkflowEndState } from './workflowVerify';
import { createWorkflowLiveClient } from './workflowLive';
import { SQL_EVAL_TASKS } from './sqlTasks';
import { openSqlFixture } from './sqlFixture';
import { buildSqlReferenceTranscript } from './sqlReplay';
import { verifySqlTask } from './sqlVerify';
import { startLiveRuntime } from './live';
import { runSkillEval } from './skills';
import { EVAL_PASS_BARS } from '../../src/core/ai/eval/recordedEvalCeilings';
import {
  formatAutonomyReport,
  mergeRecordedResults,
  readRecordedResults,
  recordArgumentsProblem,
  summarizeForRecord,
  writeRecordedResults,
  RECORDED_RESULTS_PATH,
} from './record';

const parseArgs = (argv: string[]) => {
  const args: { mode: 'replay' | 'live'; model?: string; only?: string[]; verify: boolean; record: boolean; kind?: 'coding' | 'workflow' | 'sql' | 'skills' | 'all'; packageZips: string[]; repeat?: number; save?: string } = { mode: 'replay', verify: false, record: false, packageZips: [] };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--mode') args.mode = argv[++index] === 'live' ? 'live' : 'replay';
    else if (argv[index] === '--kind') {
      const kind = argv[++index];
      if (kind !== 'coding' && kind !== 'workflow' && kind !== 'sql' && kind !== 'skills' && kind !== 'all') throw new Error('--kind must be coding, workflow, sql, skills or all.');
      args.kind = kind;
    }
    else if (argv[index] === '--package-zip') args.packageZips.push(...(argv[++index] ?? '').split(',').map((file) => file.trim()).filter(Boolean));
    else if (argv[index] === '--repeat') {
      args.repeat = Number(argv[++index]);
      if (!Number.isInteger(args.repeat) || args.repeat < 1 || args.repeat > 20) throw new Error('--repeat must be a whole number from 1 to 20.');
    }
    else if (argv[index] === '--save') args.save = argv[++index];
    else if (argv[index] === '--model') args.model = argv[++index];
    else if (argv[index] === '--only') args.only = argv[++index]?.split(',').map((id) => id.trim());
    else if (argv[index] === '--verify') args.verify = true;
    else if (argv[index] === '--record') args.record = true;
  }
  return args;
};

type ProposalSource = (task: EndoEvalTask) => Promise<ChangeSet[]>;

const liveSource = async (model?: string): Promise<{ source: ProposalSource; close: () => Promise<void> }> => {
  const { modelId, adminId, close } = await startLiveRuntime(model);
  const { AgentService } = await import('../../src/server/services/ai/agent.service');
  const agentService = new AgentService();
  return {
    source: async (task) => {
      const events: AgentStreamEvent[] = [];
      await agentService.runStream(
        { mode: 'agent', modelId, messages: [{ role: 'user', content: task.prompt }] },
        adminId,
        (event) => events.push(event),
      ).catch(() => undefined);
      const proposal = events.find((event): event is Extract<AgentStreamEvent, { type: 'proposal' }> => event.type === 'proposal');
      return proposal?.changeSets ?? [];
    },
    close,
  };
};

const workflowLiveOptions = (model?: string) => {
  const baseUrl = process.env.ENDO_EVAL_BASE_URL;
  const password = process.env.ENDO_EVAL_PASSWORD;
  if (!baseUrl || !password) {
    throw new Error('Live workflow tasks drive a running app: set ENDO_EVAL_BASE_URL and ENDO_EVAL_PASSWORD (and ENDO_EVAL_USERNAME, default admin).');
  }
  return { baseUrl, password, username: process.env.ENDO_EVAL_USERNAME || 'admin', ...(model ? { modelId: model } : {}) };
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.kind === 'skills') {
    if (args.record) throw new Error('--record is not for skills: their pass mark belongs to the package, not to the chat autonomy.');
    process.exitCode = await runSkillEval(args) ? 0 : 1;
    return;
  }
  const kind = args.kind ?? (args.mode === 'live' ? 'coding' : 'all');
  const selected = (id: string) => !args.only || args.only.includes(id);
  const ofKind = (name: 'coding' | 'workflow' | 'sql') => kind === 'all' || kind === name;
  const tasks = ofKind('coding') ? ENDO_EVAL_TASKS.filter((task) => selected(task.id)) : [];
  const workflowTasks = ofKind('workflow') ? WORKFLOW_EVAL_TASKS.filter((task) => selected(task.id)) : [];
  const sqlTasks = ofKind('sql') ? SQL_EVAL_TASKS.filter((task) => selected(task.id)) : [];
  if (args.mode === 'live' && sqlTasks.length > 0) {
    throw new Error('Live SQL tasks are not wired yet: run them in replay mode, and see scripts/endoEval/README.md (SQL tasks, live) for what a live run needs.');
  }
  if (args.record) {
    const problem = recordArgumentsProblem({ ...args, runsCoding: tasks.length > 0 });
    if (problem) throw new Error(problem);
  }
  const live = args.mode === 'live' && tasks.length > 0 ? await liveSource(args.model) : null;
  const source: ProposalSource = live?.source ?? (async (task) => task.reference());
  const results: EndoEvalScore[] = [];
  const report = (score: EndoEvalScore) => {
    results.push(score);
    console.log(`[${score.passed ? 'PASS' : 'FAIL'}] ${score.kind.padEnd(8)} ${score.area.padEnd(12)} ${score.taskId}`);
    score.checks.filter((check) => !check.ok).forEach((check) => console.log(`        ✗ ${check.id}${check.detail ? ` — ${check.detail}` : ''}`));
  };
  try {
    for (const task of tasks) {
      const changeSets = await source(task);
      const score = scoreEndoTask(task, changeSets);
      if (args.verify && !task.expectRefusal && score.passed) {
        score.checks.push(...verifyInFreshWorktree(changeSets, task.testFiles));
        score.passed = score.checks.every((check) => check.ok);
      }
      report(score);
    }
  } finally {
    await live?.close();
  }
  if (workflowTasks.length > 0) {
    const client = args.mode === 'live' ? await createWorkflowLiveClient(workflowLiveOptions(args.model)) : null;
    for (const task of workflowTasks) {
      let state: WorkflowEndState;
      try {
        state = client ? await client.run(task) : buildReferenceEndState(task);
      } catch (error) {
        report({ taskId: task.id, kind: 'workflow', area: task.language, passed: false, checks: [{ id: 'run', ok: false, detail: error instanceof Error ? error.message : String(error) }] });
        continue;
      }
      report(await verifyWorkflowTask(task, state));
    }
  }
  for (const task of sqlTasks) {
    const db = openSqlFixture();
    try {
      report(verifySqlTask(task, buildSqlReferenceTranscript(task, db), db));
    } catch (error) {
      report({ taskId: task.id, kind: 'sql', area: task.language, passed: false, checks: [{ id: 'run', ok: false, detail: error instanceof Error ? error.message : String(error) }] });
    } finally {
      db.close();
    }
  }
  const passed = results.filter((result) => result.passed).length;
  console.log(`\nEndO eval (${args.mode}${args.verify ? ', verify' : ''}): ${passed}/${results.length} passed`);
  summarizeByKind(results).forEach((summary) => {
    console.log(`  ${summary.kind.padEnd(8)} ${summary.passed}/${summary.total} (${Math.round(summary.passRate * 100)}%)`);
  });
  console.log('\nAutonomy per kind (#31 decision 20):');
  formatAutonomyReport(results, args.mode, readRecordedResults(), EVAL_PASS_BARS).forEach((line) => console.log(line));
  if (args.record && args.model) {
    const date = new Date().toISOString().slice(0, 10);
    const fresh = summarizeForRecord(results, args.model, date, `live${args.verify ? ', --verify' : ''}`);
    writeRecordedResults(mergeRecordedResults(readRecordedResults(), fresh));
    console.log(`Recorded ${fresh.length} row(s): ${RECORDED_RESULTS_PATH}`);
  }
  const outDir = path.join(os.tmpdir(), 'appendo-endo-eval');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `result-${args.mode}-${Date.now()}.json`);
  fs.writeFileSync(outFile, JSON.stringify({ byKind: summarizeByKind(results), results }, null, 2));
  console.log(`Results: ${outFile}`);
  process.exitCode = passed === results.length ? 0 : 1;
};

void main();
