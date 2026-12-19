import { describe, expect, it } from 'vitest';
import {
  getBuiltInComponentRecord,
  listBuiltInComponentSummaries,
} from '../layout-presets/builtInComponents';
import { validateDesignerDocument } from '../validation';

describe('built-in templates', () => {
  // Covers Tabs `items` lists (structured props used to fail as "must be string") and avatars.
  it('open in Component Designer with no error diagnostics (MQA-5)', () => {
    const failing = listBuiltInComponentSummaries()
      .map((summary) => getBuiltInComponentRecord(summary.id))
      .filter((record): record is NonNullable<typeof record> => Boolean(record))
      .flatMap((record) => validateDesignerDocument(record.document)
        .filter((diagnostic) => diagnostic.level === 'error')
        .map((diagnostic) => `${record.id}: ${diagnostic.message}`));
    expect(failing).toEqual([]);
  });

});
