import React, { useEffect, useState } from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { RecordEventReasonAsk, RecordEventReasonCapture } from '../api/contracts/record-events';
import { hasAssignedReasonFolder } from '../api/contracts/record-events';
import { formatDeleteErrorMessage } from '../api/mutationErrorMessage';
import { ensureChangeReasonFolder } from '../api/queries/changeReasonFolder';
import { ChangeReasonVocabManager } from './ChangeReasonVocabManager';
import { FormField } from './FormSection';
import { UiCheckbox, UiSelect } from './HeroFieldControls';

export type ChangeReasonPolicyForm = {
  reasonAsk: RecordEventReasonAsk;
  reasonCapture: RecordEventReasonCapture;
  reasonVocabNodeId: string;
  reasonIncludeGeneral: boolean;
};

export const emptyChangeReasonPolicyForm = (): ChangeReasonPolicyForm => ({
  reasonAsk: 'off',
  reasonCapture: 'both',
  reasonVocabNodeId: '',
  reasonIncludeGeneral: true,
});

export const changeReasonPolicyFromMeta = (
  policy?: { reasonAsk?: RecordEventReasonAsk; reasonCapture?: RecordEventReasonCapture; reasonVocabNodeId?: string; reasonIncludeGeneral?: boolean } | null,
): ChangeReasonPolicyForm => {
  const assigned = policy?.reasonVocabNodeId?.trim() ?? '';
  return {
    ...emptyChangeReasonPolicyForm(),
    reasonAsk: policy?.reasonAsk ?? 'off',
    reasonCapture: policy?.reasonCapture ?? 'both',
    reasonVocabNodeId: hasAssignedReasonFolder(assigned) ? assigned : '',
    reasonIncludeGeneral: policy?.reasonIncludeGeneral !== false,
  };
};

export const pruneChangeReasonPolicy = (
  form: ChangeReasonPolicyForm,
): {
  reasonAsk: RecordEventReasonAsk;
  reasonCapture?: RecordEventReasonCapture;
  reasonVocabNodeId?: string;
  reasonIncludeGeneral?: boolean;
} | undefined => {
  const folderPatch = hasAssignedReasonFolder(form.reasonVocabNodeId)
    ? { reasonVocabNodeId: form.reasonVocabNodeId.trim() }
    : {};
  if (form.reasonAsk === 'off') {
    return Object.keys(folderPatch).length > 0
      ? { reasonAsk: 'off', ...folderPatch }
      : undefined;
  }
  return {
    reasonAsk: form.reasonAsk,
    reasonCapture: form.reasonCapture,
    ...folderPatch,
    ...(form.reasonIncludeGeneral ? {} : { reasonIncludeGeneral: false }),
  };
};

/** Persist Ask off explicitly so function APIs do not fall back to code constants. */
export const serializeFunctionChangeReasonPolicy = (
  form: ChangeReasonPolicyForm,
): NonNullable<ReturnType<typeof pruneChangeReasonPolicy>> => (
  pruneChangeReasonPolicy(form) ?? { reasonAsk: 'off' }
);

type ChangeReasonPolicyFieldsProps = {
  value: ChangeReasonPolicyForm;
  onChange: (patch: Partial<ChangeReasonPolicyForm>) => void;
  folderOwnerKey: string;
  folderTitle: string;
  disabled?: boolean;
};

export const ChangeReasonPolicyFields: React.FC<ChangeReasonPolicyFieldsProps> = ({
  value,
  onChange,
  folderOwnerKey,
  folderTitle,
  disabled = false,
}) => {
  const t = useOptionalCultureT();
  const reasonOff = value.reasonAsk === 'off';
  const fieldsDisabled = disabled;
  const [managerOpen, setManagerOpen] = useState(false);
  const [activeFolderId, setActiveFolderId] = useState(value.reasonVocabNodeId);
  const [ensuring, setEnsuring] = useState(false);
  const [ensureError, setEnsureError] = useState<string | null>(null);

  useEffect(() => {
    if (value.reasonVocabNodeId) {
      setActiveFolderId(value.reasonVocabNodeId);
    }
  }, [value.reasonVocabNodeId]);

  const openManager = async () => {
    if (fieldsDisabled || !folderOwnerKey.trim()) return;
    setEnsuring(true);
    setEnsureError(null);
    try {
      const folderId = await ensureChangeReasonFolder({
        ownerKey: folderOwnerKey,
        title: folderTitle,
        storedNodeId: value.reasonVocabNodeId,
      });
      setActiveFolderId(folderId);
      if (folderId !== value.reasonVocabNodeId) {
        onChange({ reasonVocabNodeId: folderId });
      }
      setManagerOpen(true);
    } catch (error) {
      setEnsureError(formatDeleteErrorMessage(error, t, 'changeReasonPolicy.itemsFailed'));
    } finally {
      setEnsuring(false);
    }
  };

  return (
    <>
      <FormField
        label={t('changeReasonPolicy.ask')}
        className="min-w-0 w-full"
        hint={t('changeReasonPolicy.askHint')}
      >
        <UiSelect
          size="sm"
          ariaLabel={t('changeReasonPolicy.ask')}
          value={value.reasonAsk}
          disabled={fieldsDisabled}
          onChange={(event) => onChange({ reasonAsk: event.target.value as RecordEventReasonAsk })}
        >
          <option value="off">{t('changeReasonPolicy.ask.off')}</option>
          <option value="optional">{t('changeReasonPolicy.ask.optional')}</option>
          <option value="required">{t('changeReasonPolicy.ask.required')}</option>
        </UiSelect>
      </FormField>
      <FormField label={t('changeReasonPolicy.capture')} className="min-w-0 w-full">
        <UiSelect
          size="sm"
          ariaLabel={t('changeReasonPolicy.capture')}
          value={value.reasonCapture}
          disabled={fieldsDisabled || reasonOff}
          onChange={(event) => onChange({ reasonCapture: event.target.value as RecordEventReasonCapture })}
        >
          <option value="both">{t('changeReasonPolicy.capture.both')}</option>
          <option value="code">{t('changeReasonPolicy.capture.code')}</option>
          <option value="text">{t('changeReasonPolicy.capture.text')}</option>
        </UiSelect>
      </FormField>
      <FormField label={t('changeReasonPolicy.general')} className="min-w-0 w-full">
        <UiCheckbox
          size="sm"
          checked={value.reasonIncludeGeneral}
          disabled={fieldsDisabled || reasonOff}
          onChange={(event) => onChange({ reasonIncludeGeneral: event.target.checked })}
        >
          {t('changeReasonPolicy.generalCheck')}
        </UiCheckbox>
      </FormField>
      <FormField
        label={t('changeReasonPolicy.items')}
        hint={t('changeReasonPolicy.itemsHint')}
        className="min-w-0 w-full"
      >
        <ChangeReasonVocabManager
          vocabNodeId={activeFolderId || value.reasonVocabNodeId}
          folderTitle={folderTitle}
          disabled={fieldsDisabled}
          open={managerOpen}
          onOpenRequest={() => { void openManager(); }}
          onClose={() => setManagerOpen(false)}
          opening={ensuring}
        />
        {ensureError ? (
          <p role="alert" className="mt-1 text-xs text-rose-700">{ensureError}</p>
        ) : null}
      </FormField>
    </>
  );
};
