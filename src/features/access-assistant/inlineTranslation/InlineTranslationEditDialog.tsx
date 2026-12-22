import React, { useEffect, useState } from 'react';
import { Languages, Loader2, Save, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { lookupEmbeddedEnglish } from '../../../core/culture/embeddedTranslationBundles';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { AppButton, CreateEditModalShell, FormField, UiInput } from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { INLINE_TRANSLATION_EDIT_DIALOG_BACKDROP_CLASS } from './inlineTranslationDomMarkers';
import { TEXT_DEFAULT_CLASS } from '../../../shared/ui/neutralTones';

type InlineTranslationEditDialogProps = {
  open: boolean;
  cultureKey: string | null;
  currentValue: string;
  onClose: () => void;
  onSave: (nextValue: string) => Promise<void>;
};

export const InlineTranslationEditDialog: React.FC<InlineTranslationEditDialogProps> = ({
  open,
  cultureKey,
  currentValue,
  onClose,
  onSave,
}) => {
  const t = useOptionalCultureT();
  const [draft, setDraft] = useState(currentValue);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(currentValue);
      setError(null);
      setSaving(false);
    }
  }, [currentValue, open]);

  if (!open || !cultureKey) {
    return null;
  }

  const masterLabel = lookupEmbeddedEnglish(cultureKey) || cultureKey;

  const requestClose = () => {
    if (!saving) onClose();
  };

  const handleSave = async () => {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      await onSave(draft);
      onClose();
    } catch (saveError) {
      setError(formatDeleteErrorMessage(saveError, t, 'inlineTranslation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={t('inlineTranslation.title')}
      title={(
        <span className="inline-flex items-center gap-2">
          <Languages className="h-4 w-4 shrink-0" aria-hidden />
          {t('inlineTranslation.title')}
        </span>
      )}
      onClose={requestClose}
      onBackdropClick={requestClose}
      closeOnEscape={!saving}
      backdropClassName={cn(INLINE_TRANSLATION_EDIT_DIALOG_BACKDROP_CLASS, '!z-[150]')}
      footer={(
        <>
          <AppButton intent="cancel" onClick={requestClose} disabled={saving}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            disabled={saving || !draft.trim() || draft.trim() === currentValue.trim()}
            onClick={() => { void handleSave(); }}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Save className="h-3.5 w-3.5" aria-hidden />}
            {saving ? t('actions.saving') : t('inlineTranslation.save')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4" data-inline-translation-ignore>
        <FormField label={t('inlineTranslation.key')} hint={t('inlineTranslation.keyHint')}>
          <p className={`text-start font-mono text-xs break-all ${TEXT_DEFAULT_CLASS}`}>
            <bdi>{cultureKey}</bdi>
          </p>
        </FormField>
        <FormField label={t('inlineTranslation.master')} hint={t('inlineTranslation.masterHint')}>
          <p className={`text-start text-sm ${TEXT_DEFAULT_CLASS}`}>
            <bdi lang="en">{masterLabel}</bdi>
          </p>
        </FormField>
        <FormField label={t('inlineTranslation.current')}>
          <p className={`text-start text-sm ${TEXT_DEFAULT_CLASS}`}>
            <bdi>{currentValue}</bdi>
          </p>
        </FormField>
        <FormField label={t('inlineTranslation.corrected')}>
          <UiInput
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={saving}
            autoFocus
          />
        </FormField>
        {error ? (
          <p className="text-xs font-semibold text-rose-600" role="alert"><bdi>{error}</bdi></p>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
