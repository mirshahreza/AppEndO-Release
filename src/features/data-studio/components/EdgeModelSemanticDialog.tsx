import React, { useEffect, useMemo, useState } from 'react';
import { DatabaseZap, Plus, Save, Trash2, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { EdgeModelDefinition, EdgeModelSemanticLanguage } from '../../../shared/api/contracts/data-api';
import { usePatchEdgeModelMutation } from '../../../shared/api/queries/data-api';
import { useDbEnrichmentDocumentationQuery } from '../../../shared/api/queries/dbEnrichment';
import { formatApiErrorMessage } from '../../../shared/api/client';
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
    if (result.error || !documented) {
      setMessage({ tone: 'error', text: t('dataStudio.semantic.fillNothing') });
      return;
    }
    const { form: next, filled } = fillSemanticFormFromEnrichment(form, documented, targetModels);
    setForm(next);
    setMessage({ tone: 'info', text: filled > 0 ? t('dataStudio.semantic.fillDone') : t('dataStudio.semantic.fillNothing') });
  };

  const handleSave = async () => {
    setMessage(null);
    try {
      const saved = await patchMutation.mutateAsync({ modelId: model.id, patch: { semantic: formToSemantic(form) } });
      onSaved?.(saved);
      onClose();
    } catch (error) {
      setMessage({ tone: 'error', text: `${t('dataStudio.semantic.saveFailed')} ${formatApiErrorMessage(error)}` });
    }
  };

  return (
    <CreateEditModalShell
      size="lg"
      title={t('dataStudio.semantic.title')}
      subtitle={model.labels.title || model.objectName}
      onClose={onClose}
      onBackdropClick={onClose}
      bodyClassName={BODY_STRETCH_CLASS}
      footer={(
        <div className="flex items-center justify-between gap-2">
          <AppButton
            intent="secondary"
            size="sm"
            disabled={documentationQuery.isFetching}
            onClick={() => { void handleFillFromEnrichment(); }}
          >
            <DatabaseZap className="h-3.5 w-3.5" />
            {t('dataStudio.semantic.fillFromEnrichment')}
          </AppButton>
          <div className="flex gap-2">
            <AppButton intent="secondary" size="sm" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t('dataStudio.semantic.close')}
            </AppButton>
            <AppButton intent="primary" size="sm" disabled={patchMutation.isPending} onClick={() => { void handleSave(); }}>
              <Save className="h-3.5 w-3.5" />
              {t('dataStudio.semantic.save')}
            </AppButton>
          </div>
        </div>
      )}
    >
      <div className={`flex flex-col gap-3 ${BODY_STRETCH_CLASS}`}>
        <p className="text-xs text-slate-500">{t('dataStudio.semantic.hint')}</p>
        {message ? (
          <p role="status" className={message.tone === 'error' ? 'text-xs text-rose-600' : 'text-xs text-emerald-600'}>
            {message.text}
          </p>
        ) : null}

        <FormSection title={t('dataStudio.semantic.tableSection')} ink="accent">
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
            <p className="text-[11px] text-slate-400">{t('dataStudio.semantic.synonymsHint')}</p>
          </div>
        </FormSection>

        <FormSection
          title={t('dataStudio.semantic.columnsSection')}
          ink="accent"
          headerExtra={(
            <span className="text-[11px] font-medium text-slate-500">
              {`${describedCount} / ${columnNames.length}`}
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
          ink="accent"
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
              <p className="text-[11px] text-slate-400">{t('dataStudio.semantic.noRelationships')}</p>
            ) : null}
            {form.relationships.map((row, index) => (
              <div key={index} className="grid grid-cols-[1fr_1fr_1fr_1.4fr_auto] items-end gap-2">
                <UiSelect
                  size="sm"
                  value={row.column}
                  onChange={(event) => updateRelationship(index, { column: event.target.value })}
                  ariaLabel={t('dataStudio.semantic.relationshipColumn')}
                  placeholder={t('dataStudio.semantic.relationshipColumn')}
                >
                  {columnNames.map((name) => <option key={name} value={name}>{name}</option>)}
                </UiSelect>
                <UiSelect
                  size="sm"
                  value={row.model}
                  onChange={(event) => updateRelationship(index, { model: event.target.value, targetColumn: '' })}
                  ariaLabel={t('dataStudio.semantic.relationshipModel')}
                  placeholder={t('dataStudio.semantic.relationshipModel')}
                >
                  {targetModels.map((peer) => <option key={peer.id} value={peer.id}>{peer.objectName}</option>)}
                </UiSelect>
                <UiSelect
                  size="sm"
                  value={row.targetColumn}
                  onChange={(event) => updateRelationship(index, { targetColumn: event.target.value })}
                  ariaLabel={t('dataStudio.semantic.relationshipTargetColumn')}
                  placeholder={t('dataStudio.semantic.relationshipTargetColumn')}
                >
                  {columnsOfModel(row.model).map((name) => <option key={name} value={name}>{name}</option>)}
                </UiSelect>
                <UiInput
                  size="sm"
                  aiAssist={false}
                  className={CONTROL_CLASS}
                  value={row.description}
                  onChange={(event) => updateRelationship(index, { description: event.target.value })}
                  ariaLabel={t('dataStudio.semantic.relationshipDescription')}
                  placeholder={t('dataStudio.semantic.relationshipDescription')}
                />
                <AppButton
                  intent="secondary"
                  size="icon-sm"
                  aria-label={t('dataStudio.semantic.removeRelationship')}
                  title={t('dataStudio.semantic.removeRelationship')}
                  onClick={() => setForm((current) => (current
                    ? { ...current, relationships: current.relationships.filter((_, rowIndex) => rowIndex !== index) }
                    : current))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </AppButton>
              </div>
            ))}
          </div>
        </FormSection>
      </div>
    </CreateEditModalShell>
  );
};
