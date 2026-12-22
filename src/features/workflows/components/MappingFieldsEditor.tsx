import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS } from '../../../shared/ui/surfaceClasses';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, UiInput } from '../../../shared/ui';
import { ExpressionField } from './ExpressionField';
import type { CanonicalExpression, CanonicalMapping } from '../types';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

/** Editor for one `CanonicalMapping` (ACTION input/config, END output, WORK_ITEM input) — a set of
 * named fields, each an `ExpressionField`. Mirrors the exact `{type:'OBJECT', fields:{k:{type:
 * 'EXPRESSION', expression}}}` shape `applyDraftOperations` validates, so a field built here is
 * indistinguishable from one hand-written in the raw-JSON editor. */
export const MappingFieldsEditor: React.FC<{
  label: string;
  definitionId: number;
  mapping: CanonicalMapping;
  onChange: (mapping: CanonicalMapping) => void;
  context: { consumerNodeKey: string | null; isWaitEventContext: boolean; isWorkItemOutputContext: boolean; isOutputAssignmentContext: boolean; isForEachItemContext: boolean };
  /** See `ReferencePickerInput`'s prop of the same name — threaded through unchanged. */
  getOutputFieldNames?: (nodeKey: string) => string[];
  getOutputFieldPaths?: (nodeKey: string) => string[][];
}> = ({ label, definitionId, mapping, onChange, context, getOutputFieldNames, getOutputFieldPaths }) => {
  const t = useOptionalCultureT();
  const [newFieldName, setNewFieldName] = useState('');
  const fieldNames = Object.keys(mapping.fields ?? {});

  const setFieldExpression = (fieldName: string, expression: CanonicalExpression) => {
    onChange({ type: 'OBJECT', fields: { ...mapping.fields, [fieldName]: { type: 'EXPRESSION', expression } } });
  };

  const removeField = (fieldName: string) => {
    const next = { ...mapping.fields };
    delete next[fieldName];
    onChange({ type: 'OBJECT', fields: next });
  };

  const addField = () => {
    const name = newFieldName.trim();
    if (!name || fieldNames.includes(name)) return;
    setFieldExpression(name, { op: 'LITERAL', value: '' });
    setNewFieldName('');
  };

  return (
    <div className="flex flex-col gap-2">
      <span className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{label}</span>
      {fieldNames.length === 0 ? <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.form.noFields')}</p> : null}
      {fieldNames.map((fieldName) => {
        const currentValue = mapping.fields[fieldName];
        const currentExpression = currentValue?.type === 'EXPRESSION' ? currentValue.expression : undefined;
        return (
          <div key={fieldName} className={`flex items-end gap-1.5 rounded border p-1.5 ${BORDER_SUBTLE_CLASS}`}>
            <div className="flex-1">
              <ExpressionField
                label={fieldName}
                definitionId={definitionId}
                value={currentExpression}
                onChange={(expression) => setFieldExpression(fieldName, expression)}
                context={context}
                getOutputFieldNames={getOutputFieldNames}
                getOutputFieldPaths={getOutputFieldPaths}
              />
            </div>
            <button
              type="button"
              className={cn(ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS)}
              onClick={() => removeField(fieldName)}
              title={t('workflows.form.removeField')}
              aria-label={t('workflows.form.removeField')}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        );
      })}
      <div className="flex gap-1.5">
        <UiInput
          size="sm"
          aiAssist={false}
          value={newFieldName}
          onChange={(e) => setNewFieldName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addField(); } }}
          placeholder={t('workflows.form.newFieldName')}
          className="flex-1 text-xs"
        />
        <AppButton type="button" intent="secondary" size="sm" onClick={addField} disabled={!newFieldName.trim()}>
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {t('workflows.form.add')}
        </AppButton>
      </div>
    </div>
  );
};
