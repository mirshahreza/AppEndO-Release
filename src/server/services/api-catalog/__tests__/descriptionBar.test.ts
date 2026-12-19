import { describe, expect, it } from 'vitest';
import { checkDescriptionBar, operationTextsByCulture, type OperationTextsByCulture } from '../descriptionBar';
import type { OperationDefinition } from '../operationRegistry';
import { chatDescriptionProblems } from '../runtimeOperations';
import type { ChatDescription } from '../../../../shared/api/contracts/api-catalog/chatDescription';

/** #31 Phase 2 — the six-point description bar (one implementation for the CI guard and the builders). */

const texts: OperationTextsByCulture = {
  us: { title: 'Title', examples: 'one\ntwo' },
  ir: { title: 'عنوان', examples: 'یک\nدو' },
  iq: { title: 'عنوان', examples: 'واحد\nاثنان' },
};

const operation = (patch: Partial<OperationDefinition>): OperationDefinition => ({
  id: 'core.sample.get',
  catalogId: 'core',
  routes: [{ method: 'GET', path: '/api/sample' }],
  summary: 'Reads a sample.',
  purpose: 'Look at one sample.',
  titleKey: 't',
  examplesKey: 'e',
  input: { type: 'object', properties: { id: { type: 'integer', description: 'The sample id.' } }, additionalProperties: false },
  output: { fields: [{ name: 'name', description: 'The sample name.' }] },
  risk: 'read',
  ...patch,
} as OperationDefinition);

const points = (patch: Partial<OperationDefinition>, culture = texts) => checkDescriptionBar(operation(patch), culture).map((problem) => problem.problem);

describe('checkDescriptionBar', () => {
  it('passes a fully described operation', () => {
    expect(points({})).toEqual([]);
  });

  it('flags each point', () => {
    expect(points({ summary: 'Reads a sample. Then more.' })).toEqual(['summary is more than one sentence']);
    expect(points({ purpose: '' })).toEqual(['no purpose']);
    expect(points({ purpose: 'برای نمونه' })).toEqual(['purpose is not English']);
    expect(points({ input: { type: 'object', properties: { id: { type: 'integer' } }, additionalProperties: false } } as unknown as Partial<OperationDefinition>)).toEqual(['input "id" has no description']);
    expect(points({}, { ...texts, ir: { title: 'عنوان', examples: 'یک' } })).toEqual(['fewer than two Persian examples']);
    expect(points({}, { ...texts, iq: { examples: 'واحد\nاثنان' } })).toEqual(['title missing in ar']);
    expect(points({ output: undefined })).toEqual(['read operation describes no output fields']);
    expect(points({ routes: [{ method: 'POST', path: '/api/sample' }] })).toEqual(['a change is marked "read"']);
    expect(points({ risk: 'unknown' as OperationDefinition['risk'] })).toEqual(['unknown risk "unknown"']);
  });

  it('reads inline texts when the operation has them, else the culture text of its keys', () => {
    const bundles: Record<string, Record<string, string>> = { us: { t: 'From pack' }, ir: {}, iq: {} };
    const resolve = (key: string, cultureId: string) => bundles[cultureId]?.[key];
    expect(operationTextsByCulture(operation({}), resolve).us.title).toBe('From pack');
    const inline = operation({ texts: { us: { title: 'Inline', examples: 'a' }, ir: { title: 'ت', examples: 'ب' }, iq: { title: 'ع', examples: 'ج' } } });
    expect(operationTextsByCulture(inline, resolve).us.title).toBe('Inline');
  });
});

describe('chatDescriptionProblems (runtime APIs)', () => {
  const skeleton = operation({ id: 'fn.reports.monthly', catalogId: 'runtime', summary: '', purpose: '' });
  const complete: ChatDescription = {
    summary: 'Returns the monthly report.',
    purpose: 'Use it for the finance summary.',
    title: { en: 'Monthly report', fa: 'گزارش ماهانه', ar: 'التقرير الشهري' },
    examples: { en: ['monthly report'], fa: ['گزارش ماه را بده', 'گزارش ماهانه'], ar: ['التقرير الشهري'] },
  };

  it('lists every point an empty description misses', () => {
    expect(chatDescriptionProblems(skeleton, null).map((problem) => problem.problem)).toEqual([
      'no summary',
      'no purpose',
      'title missing in en',
      'examples missing in en',
      'title missing in fa',
      'examples missing in fa',
      'title missing in ar',
      'examples missing in ar',
      'fewer than two Persian examples',
    ]);
  });

  it('passes a complete description; blank example lines do not count', () => {
    expect(chatDescriptionProblems(skeleton, complete)).toEqual([]);
    expect(chatDescriptionProblems(skeleton, { ...complete, examples: { ...complete.examples, fa: ['یک', ' ', ''] } }))
      .toEqual([{ point: 'texts', problem: 'fewer than two Persian examples' }]);
  });
});
