import React from 'react';
import { Braces, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { MonacoEditorPanel } from '../../../shared/ui/MonacoEditorPanel';

const FIXTURE_MONACO_OPTIONS = {
  fontSize: 12,
  fontFamily: '"JetBrains Mono", "Fira Code", monospace',
  minimap: { enabled: false },
  lineNumbers: 'on',
  scrollBeyondLastLine: false,
  automaticLayout: true,
  tabSize: 2,
  padding: { top: 8, bottom: 8 },
  wordWrap: 'on',
  domReadOnly: false,
  readOnly: false,
} as const;

type WorkflowExecuteFixtureDialogProps = {
  open: boolean;
  onClose: () => void;
  value: string;
  onChange: (value: string) => void;
  documentKey: string;
};

export const WorkflowExecuteFixtureDialog: React.FC<WorkflowExecuteFixtureDialogProps> = ({
  open,
  onClose,
  value,
  onChange,
  documentKey,
}) => {
  const t = useOptionalCultureT();
  if (!open) return null;

  const title = t('workflows.editor.outputSchema');

  return (
    <CreateEditModalShell
      title={(
        <span className="inline-flex items-center gap-2">
          <Braces className="h-4 w-4 shrink-0 text-cyan-600" aria-hidden="true" />
          <span>{title}</span>
        </span>
      )}
      ariaLabel={title}
      size="maximized"
      gradient={false}
      shellClassName="flex min-h-0 flex-col"
      bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      bodyClassName="!flex !min-h-0 !flex-1 !flex-col !overflow-hidden !p-0 !min-h-full"
      onClose={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className={`shrink-0 border-b px-4 py-2 ${BORDER_DEFAULT_CLASS}`}>
          <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>
            {t('workflows.editor.outputSchemaHint')}
          </p>
        </div>
        <div className="flex min-h-0 w-full flex-1 overflow-hidden" data-floating-panel-drag-exclude>
          <MonacoEditorPanel
            documentKey={documentKey}
            defaultLanguage="json"
            language="json"
            value={value}
            onChange={(next) => onChange(next ?? '')}
            options={FIXTURE_MONACO_OPTIONS}
          />
        </div>
      </div>
    </CreateEditModalShell>
  );
};
