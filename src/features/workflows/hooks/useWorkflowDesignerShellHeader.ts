import { useMemo } from 'react';
import { useOptionalCulture } from '../../../core/culture/CultureContext';
import { navLabelKey } from '../../../core/culture/cultureShellKeys';
import { useShellHeaderOverride } from '../../../layouts/adminShell/ShellHeaderOverrideContext';
import { buildNestedEditorShellHeaderOverride } from '../../../layouts/adminShell/nestedEditorShellHeader';

const WORKFLOWS_PAGE_KEY = 'workflows';
const WORKFLOWS_NAV_ICON = 'Workflow';

type WorkflowDesignerShellHeaderInput = {
  enabled: boolean;
  description?: string | null;
};

export function buildWorkflowDesignerShellHeaderOverride(
  listLabel: string,
  description?: string | null,
  modeLabel?: string,
) {
  return buildNestedEditorShellHeaderOverride({
    listLabel,
    description: description?.trim() || undefined,
    icon: WORKFLOWS_NAV_ICON,
    ...(modeLabel ? { modeLabel } : {}),
  });
}

export function useWorkflowDesignerShellHeader(input: WorkflowDesignerShellHeaderInput): void {
  const culture = useOptionalCulture();
  const listLabel = culture?.t(navLabelKey(WORKFLOWS_PAGE_KEY)) ?? 'Workflows';
  const modeLabel = culture?.t('actions.edit');

  const override = useMemo(
    () => (input.enabled
      ? buildWorkflowDesignerShellHeaderOverride(listLabel, input.description, modeLabel)
      : null),
    [input.description, input.enabled, listLabel, modeLabel],
  );

  useShellHeaderOverride(override);
}
