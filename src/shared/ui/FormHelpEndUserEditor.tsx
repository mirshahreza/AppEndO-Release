import React, { useMemo, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import { resolveDataHelp } from '../lib/dataHelpTranslations';
import { useCanEditVocabContext } from '../lib/useCanEditVocabContext';
import { useFormHelpTranslationSave } from '../lib/useFormHelpTranslationSave';
import { interpolateOperationsTemplate } from '../operations/operationsI18n';
import { AppButton } from './AppButton';
import { FieldHintTooltip } from './FieldHintTooltip';
import { FormHelpEditDialog } from './FormHelpEditDialog';
import { MarkdownPreview } from './MarkdownPreview';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from './neutralTones';
import { cn } from '../../lib/utils';

export type FormHelpEndUserEditorProps = {
  helpKey: string;
  subjectLabel: string;
};

export const FormHelpEndUserEditor: React.FC<FormHelpEndUserEditorProps> = ({
  helpKey,
  subjectLabel,
}) => {
  const culture = useOptionalCulture();
  const t = useOptionalCultureT();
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
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn('text-xs', TEXT_SECONDARY_CLASS)}>
          {t('formHelp.endUser.title')}
        </span>
        {resolved ? (
          <FieldHintTooltip hint={resolved} label={subjectLabel} />
        ) : null}
        <AppButton type="button" size="sm" intent="utility" onClick={() => setOpen(true)}>
          {resolved ? <Pencil className="h-3.5 w-3.5" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
          {t(resolved ? 'formHelp.endUser.edit' : 'formHelp.endUser.add')}
        </AppButton>
      </div>
      {resolved ? (
        <div className={cn('max-h-32 overflow-y-auto rounded-md border px-3 py-2 text-xs', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS, TEXT_DEFAULT_CLASS)}>
          <MarkdownPreview content={resolved} tone="assistant" />
        </div>
      ) : (
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('formHelp.endUser.empty')}</p>
      )}
      <FormHelpEditDialog
        open={open}
        title={interpolateOperationsTemplate(t('formHelp.endUser.dialogTitle'), { name: subjectLabel })}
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