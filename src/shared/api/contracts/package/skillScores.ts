/**
 * #203 — how well the skills of a package did in its own quality tests with a real model. The
 * package's maker runs the tests and ships the numbers; the platform shows them before install.
 */

/** A skill passes with at least this share of all its test runs, and no test may fail half of its runs or more. */
export const SKILL_PASS_RATE = 0.8;

export type PackageSkillScore = {
  skillId: string;
  /** Of the skill as it was tested; another hash means the skill changed since. */
  skillHash: string;
  modelId: string;
  /** YYYY-MM-DD */
  measuredAt: string;
  tests: number;
  /** Tests that passed in more than half of their runs. */
  testsPassed: number;
  runs: number;
  runsPassed: number;
};

export const skillScorePasses = (score: Pick<PackageSkillScore, 'tests' | 'testsPassed' | 'runs' | 'runsPassed'>): boolean => (
  score.runs > 0 && score.testsPassed === score.tests && score.runsPassed / score.runs >= SKILL_PASS_RATE
);

/** `changed`: the skill is not the one that was tested. `untested`: the package brings no score for it. */
export type SkillQualityState = 'passed' | 'failed' | 'changed' | 'untested';

/** One line of the install preview: a skill, with one model; several lines for a skill tested with several. */
export type SkillQuality = {
  skillId: string;
  titles: Record<'us' | 'ir' | 'iq', string>;
  state: SkillQualityState;
  score: Omit<PackageSkillScore, 'skillId' | 'skillHash'> | null;
};
