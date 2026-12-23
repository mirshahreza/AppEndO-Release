import React, { useState } from 'react';
import { Braces, RotateCcw } from 'lucide-react';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import { getBaseComponentsSectionTheme } from '../baseComponentsSectionTheme';
import type { SectionId } from '../types';
import { BaseComponentsPreviewViewportSelect } from './BaseComponentsPreviewViewport';
import { BaseComponentsConfigJsonPreview } from './BaseComponentsWorkspacePanel';

const BASE_COMPONENTS_TOOLBAR_SEPARATOR_CLASS = 'h-5 w-px shrink-0 bg-slate-200';

const BaseComponentsToolbarSeparator: React.FC = () => (
  <span className={BASE_COMPONENTS_TOOLBAR_SEPARATOR_CLASS} aria-hidden />
);

/** Standard Reset control for baseComponents configurators — labeled + Lucide icon. */
export const BaseComponentsResetButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
}> = ({ onClick, disabled }) => (
  <AppButton intent="utility" size="sm" aria-label="Reset" disabled={disabled} onClick={onClick}>
    <RotateCcw className="h-3.5 w-3.5" />
    <span className="max-sm:hidden">Reset</span>
  </AppButton>
);

type BaseComponentsConfigDialogProps = {
  sectionId: SectionId;
  json: string;
  open: boolean;
  onClose: () => void;
};

const BaseComponentsConfigDialog: React.FC<BaseComponentsConfigDialogProps> = ({
  sectionId,
  json,
  open,
  onClose,
}) => {
  if (!open) {
    return null;
  }

  const theme = getBaseComponentsSectionTheme(sectionId);

  return (
    <CreateEditModalShell
      ariaLabel="Preview config"
      title={(
        <span className="inline-flex items-center gap-2">
          <Braces className="h-4 w-4 shrink-0" aria-hidden />
          Preview config
        </span>
      )}
      // The catalog is English-only; the dialog portals out of its LTR scope.
      shellDirection="ltr"
      onClose={onClose}
      onBackdropClick={onClose}
      size="2xl"
      bodyClassName="p-3"
    >
      <BaseComponentsConfigJsonPreview
        json={json}
        tone={theme.jsonTone}
        className="max-h-[min(60vh,28rem)]"
      />
    </CreateEditModalShell>
  );
};

type BaseComponentsConfigToolbarControlsProps = {
  sectionId: SectionId;
  json: string;
  children: React.ReactNode;
};

export const BaseComponentsConfigToolbarControls: React.FC<BaseComponentsConfigToolbarControlsProps> = ({
  sectionId,
  json,
  children,
}) => {
  const [configOpen, setConfigOpen] = useState(false);

  return (
    <>
      {children}
      <BaseComponentsToolbarSeparator />
      <BaseComponentsPreviewViewportSelect />
      <BaseComponentsToolbarSeparator />
      <AppButton intent="utility" size="sm" aria-label="Preview config" onClick={() => setConfigOpen(true)}>
        <Braces className="h-3.5 w-3.5" />
        <span className="max-sm:hidden">Preview config</span>
      </AppButton>
      <BaseComponentsConfigDialog
        sectionId={sectionId}
        json={json}
        open={configOpen}
        onClose={() => setConfigOpen(false)}
      />
    </>
  );
};
