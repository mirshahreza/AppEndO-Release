import React, { useEffect, useState } from 'react';
import { Check, CircleHelp, Loader2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { EnglishOnlyCultureScope } from '../../core/culture/EnglishOnlyCultureScope';
import { formatDeleteErrorMessage } from '../api/mutationErrorMessage';
import { AppButton } from './AppButton';
import { CreateEditModalShell } from './CreateEditModalShell';
import { DesignerMarkdownEditorField } from './DesignerRichTextEditor';

export type FormHelpEditDialogProps = {
  open: boolean;
  title: string;
  initialValue: string;
  onSave: (value: string) => void | Promise<void>;
  onClose: () => void;
  saving?: boolean;
};

export const FormHelpEditDialog: React.FC<FormHelpEditDialogProps> = ({
  open,
  title,
  initialValue,
  onSave,
  onClose,
  saving = false,
}) => {
  const t = useOptionalCultureT();
  const [draft, setDraft] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = saving || submitting;

  useEffect(() => {
    if (open) {
      setDraft(initialValue);
      setError(null);
    }
  }, [initialValue, open]);

  if (!open) {
    return null;
  }

  const handleSave = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await onSave(draft);
      onClose();
    } catch (caught) {
      setError(formatDeleteErrorMessage(caught, t, 'formHelp.saveFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CreateEditModalShell
      title={title}
      icon={<CircleHelp />}
      size="md"
      onClose={onClose}
      closeDisabled={busy}
      footer={(
        <>
          <AppButton type="button" intent="cancel" onClick={onClose} disabled={busy}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            type="button"
            intent="primary"
            disabled={busy}
            onClick={() => void handleSave()}
          >
            {busy
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              : <Check className="h-3.5 w-3.5" aria-hidden />}
            {t(busy ? 'actions.saving' : 'formHelp.save')}
          </AppButton>
        </>
      )}
    >
      <EnglishOnlyCultureScope>
        <DesignerMarkdownEditorField
          value={draft}
          onChange={setDraft}
          ariaLabel={title}
          chromeVariant="flush"
          placeholder={t('formHelp.placeholder')}
        />
      </EnglishOnlyCultureScope>
      {error ? <p role="alert" className="mt-3 text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
    </CreateEditModalShell>
  );
};