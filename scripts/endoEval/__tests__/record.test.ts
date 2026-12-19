import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { EVAL_BAR_KEYS } from '../../../src/shared/api/contracts/ai/evalAutonomy';
import { EVAL_PASS_BARS, RECORDED_EVAL_RESULTS, resolveRecordedEvalCeilings } from '../../../src/core/ai/eval/recordedEvalCeilings';
import {
  formatAutonomyReport,
  mergeRecordedResults,
  readRecordedResults,
  recordArgumentsProblem,
  summarizeForRecord,
  writeRecordedResults,
} from '../record';
import type { EndoEvalScore } from '../score';

const score = (kind: EndoEvalScore['kind'], area: string, passed: boolean): EndoEvalScore => (
  { taskId: `${kind}-${area}-${String(passed)}`, kind, area, passed, checks: [] }
);

describe('#31 decision 20 — recording live eval numbers', () => {
  const scores = [
    score('coding', 'package-code', true),
    score('coding', 'package-code', false),
    score('coding', 'workspace', true),
    score('workflow', 'fa', true),
    score('workflow', 'en', false),
  ];

  it('summarizes a run per coding sub-kind and per kind', () => {
    expect(summarizeForRecord(scores, 'model-x', '2026-12-19')).toEqual([
      { kind: 'coding', subKind: 'package-code', model: 'model-x', passed: 1, total: 2, date: '2026-12-19' },
      { kind: 'coding', subKind: 'workspace', model: 'model-x', passed: 1, total: 1, date: '2026-12-19' },
      { kind: 'workflow', subKind: null, model: 'model-x', passed: 1, total: 2, date: '2026-12-19' },
    ]);
  });

  it('--record writes the summary, replacing only the rows that ran', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-eval-record-'));
    const file = path.join(dir, 'latestResults.json');
    try {
      writeRecordedResults({
        results: [
          { kind: 'coding', subKind: 'package-code', model: 'old', passed: 0, total: 5, date: '2026-12-18' },
          { kind: 'coding', subKind: 'core-guard', model: 'old', passed: 5, total: 5, date: '2026-12-18' },
          { kind: 'sql', subKind: null, model: null, passed: null, total: null, date: null },
        ],
      }, file);
      writeRecordedResults(mergeRecordedResults(readRecordedResults(file), summarizeForRecord(scores, 'model-x', '2026-12-19')), file);
      const written = readRecordedResults(file).results;
      expect(written.find((row) => row.subKind === 'core-guard')?.model).toBe('old');
      expect(written.find((row) => row.subKind === 'package-code')).toMatchObject({ model: 'model-x', passed: 1, total: 2 });
      expect(written.find((row) => row.kind === 'workflow')).toMatchObject({ passed: 1, total: 2 });
      expect(written.find((row) => row.kind === 'sql')?.passed).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('--record needs a live, whole-set, named-model run (coding also with --verify)', () => {
    const ok = { mode: 'live' as const, model: 'm', verify: true, runsCoding: true };
    expect(recordArgumentsProblem(ok)).toBeNull();
    expect(recordArgumentsProblem({ ...ok, mode: 'replay' })).toMatch(/--mode live/);
    expect(recordArgumentsProblem({ ...ok, model: undefined })).toMatch(/--model/);
    expect(recordArgumentsProblem({ ...ok, only: ['a'] })).toMatch(/--only/);
    expect(recordArgumentsProblem({ ...ok, verify: false })).toMatch(/--verify/);
    expect(recordArgumentsProblem({ ...ok, verify: false, runsCoding: false })).toBeNull();
  });

  it('the report prints each kind with its pass rate, bar and ceiling', () => {
    const live = formatAutonomyReport(scores, 'live', { results: [] }, EVAL_PASS_BARS);
    expect(live.find((line) => line.includes('package-code'))).toMatch(/1\/2 \(50%\).*AUTOPILOT ≥ 90%, CO_PILOT ≥ 60% → ceiling ADVISOR_ONLY/);
    expect(live.find((line) => line.trim().startsWith('workflow'))).toMatch(/ceiling ADVISOR_ONLY/);
    const replay = formatAutonomyReport(scores, 'replay', { results: [] }, EVAL_PASS_BARS);
    expect(replay.find((line) => line.includes('package-code'))).toMatch(/ceiling CO_PILOT \(no live number\)/);
  });

  it('the checked-in bars and results load, with a ceiling for every kind', () => {
    EVAL_BAR_KEYS.forEach((key) => expect(EVAL_PASS_BARS[key].autopilotAt).toBeGreaterThanOrEqual(EVAL_PASS_BARS[key].copilotAt));
    expect(RECORDED_EVAL_RESULTS.length).toBeGreaterThan(0);
    expect(Object.keys(resolveRecordedEvalCeilings()).sort()).toEqual([...EVAL_BAR_KEYS].sort());
  });
});
