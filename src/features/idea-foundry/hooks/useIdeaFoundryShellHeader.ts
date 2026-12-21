import { useMemo } from 'react';
import { useOptionalCulture } from '../../../core/culture/CultureContext';
import { navLabelKey } from '../../../core/culture/cultureShellKeys';
import { useShellHeaderOverride } from '../../../layouts/adminShell/ShellHeaderOverrideContext';
import { buildNestedEditorShellHeaderOverride } from '../../../layouts/adminShell/nestedEditorShellHeader';

const IDEA_FOUNDRY_PAGE_KEY = 'idea-foundry';
const IDEA_FOUNDRY_NAV_ICON = 'Sparkles';

type IdeaFoundryShellHeaderInput = {
  enabled: boolean;
};

export function buildIdeaFoundryShellHeaderOverride(listLabel: string, modeLabel?: string) {
  return buildNestedEditorShellHeaderOverride({
    listLabel,
    icon: IDEA_FOUNDRY_NAV_ICON,
    ...(modeLabel ? { modeLabel } : {}),
  });
}

export function useIdeaFoundryShellHeader(input: IdeaFoundryShellHeaderInput): void {
  const culture = useOptionalCulture();
  const listLabel = culture?.t(navLabelKey(IDEA_FOUNDRY_PAGE_KEY)) ?? 'Idea Foundry';
  const modeLabel = culture?.t('actions.edit');

  const override = useMemo(
    () => (input.enabled ? buildIdeaFoundryShellHeaderOverride(listLabel, modeLabel) : null),
    [input.enabled, listLabel, modeLabel],
  );

  useShellHeaderOverride(override);
}
