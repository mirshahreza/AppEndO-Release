import fs from 'node:fs';
import type { AgentSkillDefinition } from '../../src/shared/api/contracts/ai/agentDefinition';
import type { AssistantAudienceScope } from '../../src/shared/api/contracts/ai/assistantAudience';
import { agentRegistry } from '../../src/core/ai/agents/agentRegistry';
import { operationRegistry } from '../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../src/server/services/api-catalog/builtInOperations';
import { reloadAllInstalledPackageApiCatalogOperations } from '../../src/server/services/package-runtime/packageApiCatalogLifecycle.service';
import { startLiveRuntime } from './live';
import { formatSkillScores, mergeSkillScores, parseSkillScores, skillHash } from '../../src/core/packages/packageSkillScores';
import { SKILL_PASS_RATE } from '../../src/shared/api/contracts/package/skillScores';
import { checkSkillIsFound, runSkillTest, summarizeSkills, type SkillTestScore } from './skillEval';
import { loadSkillsFromZip } from './skillPackages';

/** A model answers differently each time, so one good run says little. */
const DEFAULT_LIVE_REPEAT = 3;

/** #203 — `--kind skills`: the quality tests of packages' skills (see README.md). True when every skill passes. */
export const runSkillEval = async (args: { mode: 'replay' | 'live'; model?: string; only?: string[]; packageZips: string[]; repeat?: number; save?: string }): Promise<boolean> => {
  if (args.save && args.mode !== 'live') throw new Error('--save needs --mode live: a score is about a model.');
  const oldScores = args.save && fs.existsSync(args.save) ? parseSkillScores(fs.readFileSync(args.save, 'utf8')) : null;
  if (oldScores && !oldScores.ok) throw new Error([`${args.save}:`, ...oldScores.details].join('\n  '));
  // Without a model the answer is always the same.
  const repeat = args.mode === 'live' ? args.repeat ?? DEFAULT_LIVE_REPEAT : 1;
  if (args.mode === 'replay' && args.packageZips.length === 0) {
    throw new Error('--kind skills needs --package-zip <file>[,<file>], or --mode live to test the skills of the installed packages.');
  }
  const live = args.mode === 'live' ? await startLiveRuntime(args.model) : null;
  try {
    await awaitBuiltInOperationsRegistered();
    if (live) await reloadAllInstalledPackageApiCatalogOperations();
    while (agentRegistry.packageRevision === null) await new Promise((resolve) => { setTimeout(resolve, 50); });
    const fromZips = args.packageZips.flatMap((zip) => loadSkillsFromZip(zip, operationRegistry));
    const skills = (args.packageZips.length > 0 ? fromZips : agentRegistry.listSkills())
      .filter((skill) => !args.only || args.only.includes(skill.id));
    if (skills.length === 0) throw new Error('No skill to test.');

    const audienceOf = (skill: AgentSkillDefinition): AssistantAudienceScope => ({
      audience: 'product',
      portal: agentRegistry.list().find((agent) => agent.packageId === skill.packageId && agent.portal)?.portal ?? null,
    });
    const principal = { isAdmin: true, isAuthenticated: true, roles: [] };
    const scores: SkillTestScore[] = [];
    for (const skill of skills) {
      const audience = audienceOf(skill);
      for (const [test, attempt] of skill.tests.flatMap((item) => Array.from({ length: repeat }, (_, index) => [item, index + 1] as const))) {
        const score = live
          ? await runSkillTest(skill, test, operationRegistry, (prompt, tools) => live.aiManager.processAgentRun({
            messages: [{ role: 'user', content: prompt }],
            mode: 'agent',
            modelId: live.modelId,
            executionProfile: 'agent_lookup',
            audience,
            actorUserId: live.adminId,
            docAccessPrincipal: principal,
            prepareRegistry: async (registry) => tools.forEach((tool) => registry.register(tool)),
          }))
          : await checkSkillIsFound(skill, test, operationRegistry, {
            mode: 'agent', allowedGroups: ['openapi'], docAccessPrincipal: principal, audience,
          });
        scores.push(score);
        console.log(`[${score.passed ? 'PASS' : 'FAIL'}] ${score.skillId}  ${score.prompt}${repeat > 1 ? `  (run ${attempt} of ${repeat})` : ''}`);
        score.checks.filter((check) => !check.ok).forEach((check) => console.log(`        ✗ ${check.id}${check.detail ? ` — ${check.detail}` : ''}`));
      }
    }
    const summary = summarizeSkills(scores);
    console.log(`\nSkills (${args.mode}${live ? `, ${live.modelId}` : ''}), pass mark ${Math.round(SKILL_PASS_RATE * 100)}% of the runs of each skill, and every test in more than half of its runs:`);
    summary.forEach((item) => console.log(`  [${item.ok ? 'PASS' : 'FAIL'}] ${item.skillId} ${item.runsPassed}/${item.runs} runs, ${item.testsPassed}/${item.tests} tests`));
    if (args.save && live) {
      const measuredAt = new Date().toISOString().slice(0, 10);
      const fresh = summary.map(({ ok: _ok, ...counts }) => {
        const skill = skills.find((item) => item.id === counts.skillId)!;
        const own = new Map(operationRegistry.list().filter((operation) => operation.catalogId === skill.packageId).map((operation) => [operation.id, operation]));
        return { ...counts, skillHash: skillHash(skill, own), modelId: live.modelId, measuredAt };
      });
      fs.writeFileSync(args.save, formatSkillScores(mergeSkillScores(oldScores?.ok ? oldScores.scores : [], fresh)));
      console.log(`Saved ${fresh.length} score(s): ${args.save}`);
    }
    return summary.every((item) => item.ok);
  } finally {
    await live?.close();
  }
};
