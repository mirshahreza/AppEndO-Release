import React, { useMemo, useState } from 'react';
import { useOptionalCulture } from '../../core/culture/CultureContext';
import { resolveDataHelp } from '../lib/dataHelpTranslations';
import { useCanEditVocabContext } from '../lib/useCanEditVocabContext';
import { useFormHelpTranslationSave } from '../lib/useFormHelpTranslationSave';
import { AppButton } from './AppButton';
import { FieldHintTooltip } from './FieldHintTooltip';
import { FormHelpEditDialog } from './FormHelpEditDialog';
import { MarkdownPreview } from './MarkdownPreview';

export type FormHelpEndUserEditorProps = {
  helpKey: string;
  subjectLabel: string;
};

export const FormHelpEndUserEditor: React.FC<FormHelpEndUserEditorProps> = ({
  helpKey,
  subjectLabel,
}) => {
  const culture = useOptionalCulture();
  const canAuthor = useCanEditVocabContext();
  const saveHelp = useFormHelpTranslationSave();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const resolved = useMemo(
    () => resolveDataHelp(culture?.t, helpKey),
    [culture?.t, helpKey],
  );
  const masterHint = useMemo(
    () => resolveDataHelp(culture?.t, helpKey) ?? '',
    [culture?.t, helpKey],
  );

  if (!canAuthor) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200/80 bg-slate-50/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          End-user help
        </span>
        {resolved ? (
          <FieldHintTooltip hint={resolved} label={subjectLabel} />
        ) : null}
        <AppButton type="button" size="sm" intent="utility" onClick={() => setOpen(true)}>
          {resolved ? 'Edit help' : 'Add help'}
        </AppButton>
      </div>
      {resolved ? (
        <div className="max-h-32 overflow-y-auto rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
          <MarkdownPreview content={resolved} tone="assistant" />
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">No end-user help for the current culture yet.</p>
      )}
      <FormHelpEditDialog
        open={open}
        title={`End-user help: ${subjectLabel}`}
        initialValue={masterHint}
        saving={saving}
        onClose={() => setOpen(false)}
        onSave={async (value) => {
          setSaving(true);
          try {
            await saveHelp(helpKey, value);
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
};