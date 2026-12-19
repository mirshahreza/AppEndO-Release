import type { TemplateNodeSeed } from '../../types';
import { getBuiltInPresetId } from '../builtInComponents';
import { getTemplateForPreset } from '../newLayoutPresets';

/** Test-only helper (formerly `builtInTemplateResolver.ts`). */
export const resolveBuiltInTemplateSeeds = (componentId: string): TemplateNodeSeed[] | null => {
  const presetId = getBuiltInPresetId(componentId);
  if (!presetId) {
    return null;
  }

  const template = getTemplateForPreset(presetId);
  return template.length > 0 ? template : null;
};