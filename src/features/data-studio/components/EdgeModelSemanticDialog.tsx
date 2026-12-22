import React, { useEffect, useMemo, useState } from 'react';
import { DatabaseZap, Languages, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { useCultureT, useOptionalCulture } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { EdgeModelDefinition, EdgeModelSemanticLanguage } from '../../../shared/api/contracts/data-api';
import { usePatchEdgeModelMutation } from '../../../shared/api/queries/data-api';
import { useDbEnrichmentDocumentationQuery } from '../../../shared/api/queries/dbEnrichment';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  FormSection,
  UiCheckbox,
  UiInput,
  UiSelect,
  UiTextarea,
} from '../../../shared/ui';
import { BORDER_SUBTLE_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import {
  emptySemanticColumnForm,
  fillSemanticFormFromEnrichment,
  formToSemantic,
  isSemanticColumnFormFilled,
  semanticToForm,
  type EdgeModelSemanticForm,
  type SemanticColumnForm,
  type SemanticRelationshipForm,
  type SemanticSynonymsForm,
} from '../lib/edgeModelSemanticForm';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';
import { formatActionError } from '../lib/dialogMessage';

/**
 * #31 Phase 4 (decision 16) — "Meaning for the assistant": the Edge model's semantic layer
 * (description, en/fa/ar synonyms, per-column meaning, enum samples, personal flag, relationships).
 * Saved on its own PATCH (`semantic`), apart from the modeler's autosave draft.
 */

const FIELD_CLASS = 'w-full min-w-0';
const CONTROL_CLASS = 'block w-full min-w-0';
const BODY_STRETCH_CLASS =
  'w-full min-w-0 [&_[data-slot=input]]:!w-full [&_[data-slot=input-wrapper]]:!w-full [&_[data-slot=textarea]]:!w-full';

const SYNONYM_FIELDS: ReadonlyArray<{ language: EdgeModelSemanticLanguage; labelKey: string; dir: 'rtl' | 'ltr' }> = [
  { language: 'fa', labelKey: 'dataStudio.semantic.synonymsFa', dir: 'rtl' },
  { language: 'en', labelKey: 'dataStudio.semantic.synonymsEn', dir: 'ltr' },
  { language: 'ar', labelKey: 'dataStudio.semantic.synonymsAr', dir: 'rtl' },
];

const SynonymFields: React.FC<{
  value: SemanticSynonymsForm;
  onChange: (next: SemanticSynonymsForm) => void;
  ariaPrefix: string;
}> = ({ value, onChange, ariaPrefix }) => {
  const t = useCultureT();
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      {SYNONYM_FIELDS.map(({ language, labelKey, dir }) => (
        <FormField key={language} label={t(labelKey)} className={FIELD_CLASS}>
          <UiInput
            size="sm"
            aiAssist={false}
            dir={dir}
            className={CONTROL_CLASS}
            value={value[language]}
            onChange={(event) => onChange({ ...value, [language]: event.target.value })}
            ariaLabel={`${ariaPrefix} ${t(labelKey)}`}
          />
        </FormField>
      ))}
    </div>
  );
};

type EdgeModelSemanticDialogProps = {
  open: boolean;
  onClose: () => void;
  model: EdgeModelDefinition;
  /** Models of the same data source, for relationship targets and DB enrichment relations. */
  peerModels: readonly EdgeModelDefinition[];
  onSaved?: (model: EdgeModelDefinition) => void;
};

export const EdgeModelSemanticDialog: React.FC<EdgeModelSemanticDialogProps> = ({
  open,
  onClose,
  model,
  peerModels,
  onSaved,
}) => {
  const t = useCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const columnNames = useMemo(() => model.columns.map((column) => column.name), [model.columns]);
  const [form, setForm] = useState<EdgeModelSemanticForm | null>(null);
  const [selectedColumn, setSelectedColumn] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'info'; text: string } | null>(null);
  const patchMutation = usePatchEdgeModelMutation();
  const documentationQuery = useDbEnrichmentDocumentationQuery(model.dataSourceId, { enabled: false });

  useEffect(() => {
    if (!open) {
      setForm(null);
      setMessage(null);
      return;
    }
    setForm((current) => current ?? semanticToForm(model.semantic, columnNames));
    setSelectedColumn((current) => (current && columnNames.includes(current) ? current : columnNames[0] ?? ''));
  }, [open, model.semantic, columnNames]);

  if (!open || !form) {
    return null;
  }

  const describedCount = columnNames.filter((name) => isSemanticColumnFormFilled(form.columns[name])).length;
  const column = form.columns[selectedColumn] ?? emptySemanticColumnForm();
  const targetModels = peerModels.filter((peer) => peer.dataSourceId === model.dataSourceId);
  const columnsOfModel = (modelId: string): string[] => (
    (modelId === model.id ? model : targetModels.find((peer) => peer.id === modelId))?.columns.map((item) => item.name) ?? []
  );

  const updateColumn = (patch: Partial<SemanticColumnForm>) => setForm((current) => (
    current
      ? { ...current, columns: { ...current.columns, [selectedColumn]: { ...(current.columns[selectedColumn] ?? emptySemanticColumnForm()), ...patch } } }
      : current
  ));

  const updateRelationship = (index: number, patch: Partial<SemanticRelationshipForm>) => setForm((current) => {
    if (!current) return current;
    const relationships = [...current.relationships];
    relationships[index] = { ...relationships[index]!, ...patch };
    return { ...current, relationships };
  });

  const handleFillFromEnrichment = async () => {
    setMessage(null);
    const result = await documentationQuery.refetch();
    const documented = result.data?.objects.find((object) => (
      object.objectType === model.objectType && object.objectName.toLowerCase() === model.objectName.toLowerCase()
    ));
    if (result.error) {
      setMessage({
        tone: 'error',
        text: formatActionError(result.error, t, 'dataStudio.semantic.fillFailed'),
      });
      return;
    }
    if (!documented) {
      setMessage({ tone: 'info', text: t('dataStudio.semantic.fillNothing') });
      return;
    }
    const { form: next, filled } = fillSemanticFormFromEnrichment(form, documented, targetModels);
    setForm(next);
    setMessage({ tone: 'info', text: filled > 0 ? t('dataStudio.semantic.fillDone') : t('dataStudio.semantic.fillNothing') });
  };

  const handleSave = async () => {
    if (patchMutation.isPending) return;
    setMessage(null);
    try {
      const saved = await patchMutation.mutateAsync({ modelId: model.id, patch: { semantic: formToSemantic(form) } });
      onSaved?.(saved);
      onClose();
    } catch (error) {
      setMessage({ tone: 'error', text: formatActionError(error, t, 'dataStudio.semantic.saveFailed') });
    }
  };

  const isSaving = patchMutation.isPending;
  const isFilling = documentationQuery.isFetching;
  const title = t('dataStudio.semantic.title');

  return (
    <CreateEditModalShell
      size="lg"
      ariaLabel={title}
      title={<DialogHeaderTitle icon={Languages} title={title} />}
      subtitle={<bdi>{model.labels.title || model.objectName}</bdi>}
      showCloseButton={!isSaving}
      closeOnEscape={!isSaving}
      onClose={isSaving ? ignoreClose : onClose}
      onBackdropClick={isSaving ? ignoreClose : onClose}
      bodyClassName={BODY_STRETCH_CLASS}
      footer={(
        <>
          <AppButton
            intent="secondary"
            size="sm"
            className="me-auto"
            disabled={isFilling || isSaving}
            onClick={() => { void handleFillFromEnrichment(); }}
          >
            {isFilling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <DatabaseZap className="h-3.5 w-3.5" />}
            {t(isFilling ? 'dataStudio.semantic.filling' : 'dataStudio.semantic.fillFromEnrichment')}
          </AppButton>
          <AppButton intent="cancel" size="sm" disabled={isSaving} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={isSaving || isFilling} onClick={() => { void handleSave(); }}>
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {t(isSaving ? 'actions.saving' : 'dataStudio.semantic.save')}
          </AppButton>
        </>
      )}
    >
      <div className={`flex flex-col gap-3 ${BODY_STRETCH_CLASS}`}>
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('dataStudio.semantic.hint')}</p>
        {message?.tone === 'info' ? (
          <p role="status" className="text-xs text-emerald-700">{message.text}</p>
        ) : null}
        {message?.tone === 'error' ? <DialogErrorText>{message.text}</DialogErrorText> : null}

        <FormSection title={t('dataStudio.semantic.tableSection')}>
          <div className="flex flex-col gap-2">
            <FormField label={t('dataStudio.semantic.description')} hint={t('dataStudio.semantic.descriptionHint')} className={FIELD_CLASS}>
              <UiTextarea
                size="sm"
                aiAssist={false}
                rows={2}
                className="block w-full min-w-0 resize-none"
                value={form.description}
                onChange={(event) => setForm((current) => (current ? { ...current, description: event.target.value } : current))}
                ariaLabel={t('dataStudio.semantic.description')}
              />
            </FormField>
            <SynonymFields
              value={form.synonyms}
              ariaPrefix={t('dataStudio.semantic.tableSection')}
              onChange={(synonyms) => setForm((current) => (current ? { ...current, synonyms } : current))}
            />
            <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.semantic.synonymsHint')}</p>
          </div>
        </FormSection>

        <FormSection
          title={t('dataStudio.semantic.columnsSection')}
          headerExtra={(
            <span className={cn('text-xs', TEXT_MUTED_CLASS)}>
              {interpolateOperationsTemplate(t('dataStudio.semantic.describedCount'), {
                count: describedCount.toLocaleString(locale),
                total: columnNames.length.toLocaleString(locale),
              })}
            </span>
          )}
        >
          <div className="flex flex-col gap-2">
            <FormField label={t('dataStudio.semantic.column')} className={FIELD_CLASS}>
              <UiSelect
                size="sm"
                value={selectedColumn}
                onChange={(event) => setSelectedColumn(event.target.value)}
                ariaLabel={t('dataStudio.semantic.column')}
              >
                {columnNames.map((name) => (
                  <option key={name} value={name}>
                    {isSemanticColumnFormFilled(form.columns[name]) ? `${name} *` : name}
                  </option>
                ))}
              </UiSelect>
            </FormField>
            <FormField label={t('dataStudio.semantic.columnDescription')} className={FIELD_CLASS}>
              <UiInput
                size="sm"
                aiAssist={false}
                className={CONTROL_CLASS}
                value={column.description}
                onChange={(event) => updateColumn({ description: event.target.value })}
                ariaLabel={t('dataStudio.semantic.columnDescription')}
              />
            </FormField>
            <SynonymFields
              value={column.synonyms}
              ariaPrefix={selectedColumn}
              onChange={(synonyms) => updateColumn({ synonyms })}
            />
            <FormField label={t('dataStudio.semantic.enumSamples')} hint={t('dataStudio.semantic.enumSamplesHint')} className={FIELD_CLASS}>
              <UiInput
                size="sm"
                aiAssist={false}
                className={CONTROL_CLASS}
                value={column.enumSamples}
                onChange={(event) => updateColumn({ enumSamples: event.target.value })}
                ariaLabel={t('dataStudio.semantic.enumSamples')}
              />
            </FormField>
            <UiCheckbox
              size="sm"
              checked={column.personal}
              onChange={(event) => updateColumn({ personal: event.target.checked })}
            >
              {t('dataStudio.semantic.personal')}
            </UiCheckbox>
          </div>
        </FormSection>

        <FormSection
          title={t('dataStudio.semantic.relationshipsSection')}
          headerExtra={(
            <AppButton
              intent="secondary"
              size="sm"
              onClick={() => setForm((current) => (current
                ? { ...current, relationships: [...current.relationships, { column: '', model: '', targetColumn: '', description: '' }] }
                : current))}
            >
              <Plus className="h-3.5 w-3.5" />
              {t('dataStudio.semantic.addRelationship')}
            </AppButton>
          )}
        >
          <div className="flex flex-col gap-2">
            {form.relationships.length === 0 ? (
              <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('dataStudio.semantic.noRelationships')}</p>
            ) : null}
            {form.relationships.map((row, index) => (
              <div
                key={index}
                className={cn(
                  'grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]',
                  index > 0 && 'border-t pt-2',
                  BORDER_SUBTLE_CLASS,
                )}
              >
                <div className="min-w-0 col-span-2 sm:col-span-1">
                  <UiSelect
                    size="sm"
                    className={CONTROL_CLASS}
                    value={row.column}
                    onChange={(event) => updateRelationship(index, { column: event.target.value })}
                    ariaLabel={t('dataStudio.semantic.relationshipColumn')}
                    placeholder={t('dataStudio.semantic.relationshipColumn')}
                  >
                    {columnNames.map((name) => <option key={name} value={name}>{name}</option>)}
                  </UiSelect>
                </div>
                <div className="min-w-0 col-span-2 sm:col-span-1">
                  <UiSelect
                    size="sm"
                    className={CONTROL_CLASS}
                    value={row.model}
                    onChange={(event) => updateRelationship(index, { model: event.target.value, targetColumn: '' })}
                    ariaLabel={t('dataStudio.semantic.relationshipModel')}
                    placeholder={t('dataStudio.semantic.relationshipModel')}
                  >
                    {targetModels.map((peer) => <option key={peer.id} value={peer.id}>{peer.objectName}</option>)}
                  </UiSelect>
                </div>
                <div className="min-w-0 col-span-2">
                  <UiSelect
                    size="sm"
                    className={CONTROL_CLASS}
                    value={row.targetColumn}
                    onChange={(event) => updateRelationship(index, { targetColumn: event.target.value })}
                    ariaLabel={t('dataStudio.semantic.relationshipTargetColumn')}
                    placeholder={t('dataStudio.semantic.relationshipTargetColumn')}
                  >
                    {columnsOfModel(row.model).map((name) => <option key={name} value={name}>{name}</option>)}
                  </UiSelect>
                </div>
                <div className="min-w-0 sm:col-span-3">
                  <UiInput
                    size="sm"
                    aiAssist={false}
                    className={CONTROL_CLASS}
                    value={row.description}
                    onChange={(event) => updateRelationship(index, { description: event.target.value })}
                    ariaLabel={t('dataStudio.semantic.relationshipDescription')}
                    placeholder={t('dataStudio.semantic.relationshipDescription')}
                  />
                </div>
                <AppButton
                  intent="secondary"
                  size="icon-sm"
                  className="justify-self-end"
                  aria-label={t('dataStudio.semantic.removeRelationship')}
                  title={t('dataStudio.semantic.removeRelationship')}
                  onClick={() => setForm((current) => (current
                    ? { ...current, relationships: current.relationships.filter((_, rowIndex) => rowIndex !== index) }
                    : current))}
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                </AppButton>
              </div>
            ))}
          </div>
        </FormSection>
      </div>
    </CreateEditModalShell>
  );
};
