import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Save, SquarePen, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton } from '../AppButton';
import { CreateEditModalShell } from '../CreateEditModalShell';
import { UiTextarea } from '../HeroFieldControls';
import { FormField } from '../FormSection';
import { QueryErrorPanel } from '../QueryErrorPanel';
import { formatDeleteErrorMessage } from '../../api/mutationErrorMessage';
import {
  fetchVocabSemanticContext,
  patchVocabSemanticContext,
} from '../../api/queries/euaFieldAssist';
import { showAppFeedbackToast } from '../appFeedbackToast';

export type ContextVocabSemanticEditDialogProps = {
  open: boolean;
  recordId: string | null;
  expectedParentId?: string;
  recordTitle?: string;
  onClose: () => void;
  onSaved?: () => void;
};

export const ContextVocabSemanticEditDialog: React.FC<ContextVocabSemanticEditDialogProps> = ({
  open,
  recordId,
  expectedParentId,
  recordTitle,
  onClose,
  onSaved,
}) => {
  const t = useOptionalCultureT();
  const [userGuidance, setUserGuidance] = useState('');
  const [semanticRubric, setSemanticRubric] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Record whose texts are in the form; saving anything else would overwrite stored text with blanks. */
  const [loadedRecordId, setLoadedRecordId] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    setSaveError(null);
    setLoadedRecordId(null);
    if (!open || !recordId?.trim()) {
      setUserGuidance('');
      setSemanticRubric('');
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    void fetchVocabSemanticContext(recordId)
      .then((record) => {
        if (cancelled) {
          return;
        }
        setUserGuidance(record.userGuidance);
        setSemanticRubric(record.semanticRubric);
        setLoadedRecordId(recordId);
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setLoadError(formatDeleteErrorMessage(error, t, 'vocabGuidance.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, recordId, reloadToken]);

  const handleSave = useCallback(async () => {
    if (!recordId?.trim() || loadedRecordId !== recordId) {
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await patchVocabSemanticContext(recordId, {
        userGuidance,
        semanticRubric,
        expectedParentId,
      });
      showAppFeedbackToast(t('vocabGuidance.saved'), { type: 'success' });
      onSaved?.();
      onClose();
    } catch (error) {
      setSaveError(formatDeleteErrorMessage(error, t, 'vocabGuidance.saveFailed'));
    } finally {
      setSaving(false);
    }
  }, [expectedParentId, loadedRecordId, onClose, onSaved, recordId, semanticRubric, t, userGuidance]);

  if (!open) {
    return null;
  }

  const trimmedTitle = recordTitle?.trim() ?? '';
  const canSave = Boolean(recordId?.trim()) && loadedRecordId === recordId;

  return (
    <CreateEditModalShell
      size="lg"
      title={t('vocabGuidance.title')}
      icon={<SquarePen />}
      subtitle={trimmedTitle ? <bdi>{trimmedTitle}</bdi> : undefined}
      onClose={onClose}
      closeDisabled={saving}
      footer={(
        <>
          <AppButton intent="cancel" onClick={onClose} isDisabled={saving}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            onClick={() => {
              void handleSave();
            }}
            isDisabled={saving || loading || !canSave}
          >
            {saving
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              : <Save className="h-3.5 w-3.5" aria-hidden />}
            {t(saving ? 'actions.saving' : 'actions.save')}
          </AppButton>
        </>
      )}
    >
      {loadError ? (
        <QueryErrorPanel message={loadError} onRetry={() => setReloadToken((token) => token + 1)} />
      ) : (
      <>
      <FormField label={t('vocabGuidance.userGuidance')}>
        <UiTextarea
          size="sm"
          rows={3}
          value={userGuidance}
          ariaLabel={t('vocabGuidance.userGuidance')}
          onChange={(event) => setUserGuidance(event.target.value)}
          isDisabled={loading || saving}
        />
      </FormField>
      <FormField label={t('vocabGuidance.rubric')}>
        <UiTextarea
          size="sm"
          rows={5}
          value={semanticRubric}
          ariaLabel={t('vocabGuidance.rubric')}
          onChange={(event) => setSemanticRubric(event.target.value)}
          isDisabled={loading || saving}
        />
      </FormField>
      {saveError ? <p role="alert" className="mt-3 text-xs font-semibold text-rose-600"><bdi>{saveError}</bdi></p> : null}
      </>
      )}
    </CreateEditModalShell>
  );
};
