import React, { useEffect, useState } from 'react';
import { Check, Loader2, SlidersHorizontal, X } from 'lucide-react';
import { AttributeValuesForm } from '../../shared/attributes/AttributeValuesForm';
import type { AttributeValueItem } from '../../shared/api/contracts/attributes/types';
import {
  attributeValuesToFormState,
  buildAttributeValuesPayload,
} from '../../shared/api/queries/attributeValues';
import { useUpdateMyEditableAttributesMutation } from '../../shared/api/queries/profile';
import { formatDeleteErrorMessage } from '../../shared/api/mutationErrorMessage';
import { AppButton, AppToast, CreateEditModalShell } from '../../shared/ui';
import { useCultureT } from '../../core/culture/CultureContext';
import { profileKey } from '../../core/culture/translations/cultureKeyHelpers';
import { useAuth } from '../../contexts/AuthContext';
import { TEXT_SECONDARY_CLASS } from '../../shared/ui/neutralTones';

type ProfilePreferencesModalProps = {
  open: boolean;
  items: AttributeValueItem[];
  onClose: () => void;
};

export const ProfilePreferencesModal: React.FC<ProfilePreferencesModalProps> = ({
  open,
  items,
  onClose,
}) => {
  const t = useCultureT();
  const { refreshSession } = useAuth();
  const updateMutation = useUpdateMyEditableAttributesMutation();
  const [valuesBySettingsAttributeId, setValuesByDefinitionId] = useState<Record<number, unknown>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setValuesByDefinitionId(attributeValuesToFormState(items));
    setSaveError(null);
  }, [open, items]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // The success toast outlives the dialog, which closes as soon as the save lands.
  const toastElement = toast ? <AppToast type={toast.type} text={toast.text} /> : null;

  if (!open) return toastElement;

  const handleSave = async () => {
    if (isSaving) return;
    setSaveError(null);
    setIsSaving(true);
    try {
      const payload = buildAttributeValuesPayload(items, valuesBySettingsAttributeId);
      const { data, response } = await updateMutation.mutateAsync(payload);

      if (!response.ok || !data.success) {
        setSaveError(typeof data.error === 'string' && data.error.trim()
          ? data.error
          : t(profileKey('errors.savePreferences')));
        return;
      }
    } catch (error) {
      setSaveError(formatDeleteErrorMessage(error, t, profileKey('errors.savePreferences')));
      return;
    } finally {
      setIsSaving(false);
    }

    setToast({ type: 'success', text: t(profileKey('success.preferencesSaved')) });
    onClose();
    await Promise.resolve(refreshSession()).catch(() => undefined);
  };

  const requestClose = () => {
    if (!isSaving) onClose();
  };

  return (
    <>
      {toastElement}
      <CreateEditModalShell
        size="lg"
        backdropClassName="z-[170]"
        ariaLabel={t(profileKey('modals.editPreferences'))}
        title={(
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden />
            {t(profileKey('modals.editPreferences'))}
          </span>
        )}
        onClose={requestClose}
        closeOnEscape={!isSaving}
        footer={(
          <>
            <AppButton intent="cancel" onClick={requestClose} disabled={isSaving}>
              <X className="h-3.5 w-3.5" />
              {t(profileKey('actions.cancel'))}
            </AppButton>
            <AppButton intent="primary" onClick={() => void handleSave()} disabled={isSaving}>
              {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
              {isSaving ? t(profileKey('actions.saving')) : t(profileKey('actions.savePreferences'))}
            </AppButton>
          </>
        )}
      >
        <p className={`text-xs mb-3 ${TEXT_SECONDARY_CLASS}`}>{t(profileKey('modals.editPreferencesIntro'))}</p>
        <AttributeValuesForm
          items={items}
          valuesBySettingsAttributeId={valuesBySettingsAttributeId}
          onValueChange={(settingsAttributeId, value) => {
            setValuesByDefinitionId((current) => ({ ...current, [settingsAttributeId]: value }));
          }}
          disabled={isSaving}
        />
        {saveError ? <p role="alert" className="mt-3 text-xs font-semibold text-rose-600"><bdi>{saveError}</bdi></p> : null}
      </CreateEditModalShell>
    </>
  );
};
