import React, { Suspense, lazy, useState } from 'react';
import { useFormHelpTranslationSave } from '../lib/useFormHelpTranslationSave';
import { useCanEditVocabContext } from '../lib/useCanEditVocabContext';
import { usePlatformCultureTranslationsQuery } from '../api/queries/platformCrud';
import { cn } from '../../lib/utils';
import { FormAccessorySlot } from './formTabOrder';

/** The editor brings the rich-text library, so it loads only when an author opens it. */
const FormHelpEditDialog = lazy(async () => ({ default: (await import('./FormHelpEditDialog')).FormHelpEditDialog }));

export type FormHelpAuthorTagProps = {
  helpKey: string;
  chipLabel: string;
  dialogTitle?: string;
};

export const FormHelpAuthorTag: React.FC<FormHelpAuthorTagProps> = ({
  helpKey,
  chipLabel,
  dialogTitle,
}) => {
  const canAuthor = useCanEditVocabContext();
  const translationsQuery = usePlatformCultureTranslationsQuery(canAuthor);
  const saveHelp = useFormHelpTranslationSave();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!canAuthor) {
    return null;
  }

  const masterHint = translationsQuery.data?.masterBundle[helpKey] ?? '';
  const hasHelp = Boolean(masterHint.trim());
  const title = dialogTitle ?? `End-user help: ${chipLabel}`;

  return (
    <>
      <FormAccessorySlot className="inline-flex">
        <button
          type="button"
          tabIndex={-1}
          title={hasHelp ? 'Edit end-user help' : 'Add help'}
          className={cn(
            'inline-flex h-5 max-w-[7.5rem] shrink-0 items-center rounded-full px-2',
            'text-[10px] font-semibold leading-none',
            hasHelp
              ? 'bg-cyan-100 text-cyan-800 hover:bg-cyan-200'
              : 'border border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-cyan-300 hover:text-cyan-700',
          )}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }}
        >
          <span className="truncate">{chipLabel}</span>
        </button>
      </FormAccessorySlot>
      {open ? (
        <Suspense fallback={null}>
          <FormHelpEditDialog
            open
            title={title}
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
        </Suspense>
      ) : null}
    </>
  );
};