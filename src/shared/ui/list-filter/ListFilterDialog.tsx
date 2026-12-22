import React from 'react';
import { Check, ListFilter, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton } from '../AppButton';
import { CreateEditModalShell } from '../CreateEditModalShell';
import { UiWhereBuilder } from '../where-builder/UiWhereBuilder';
import { WHERE_BUILDER_LIST_FILTER_CHROME } from '../where-builder/whereBuilderPresets';
import type { WhereField, WhereGroupNode, WhereOperator } from '../where-builder/whereBuilderModel';
import { formatListWhereSummary } from './listWhereFilter';

export type ListFilterDialogProps = {
  isOpen: boolean;
  title?: string;
  fields: readonly WhereField[];
  operators?: readonly WhereOperator[];
  value: WhereGroupNode;
  onChange: (next: WhereGroupNode) => void;
  onApply: () => void;
  onClose: () => void;
};

export const ListFilterDialog: React.FC<ListFilterDialogProps> = ({
  isOpen,
  title,
  fields,
  operators,
  value,
  onChange,
  onApply,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const filterLabel = title ?? t('actions.filter');
  const summary = formatListWhereSummary(value, fields);

  if (!isOpen) return null;

  return (
    <CreateEditModalShell
      size="3xl"
      title={filterLabel}
      icon={<ListFilter />}
      onClose={onClose}
      subtitle={(
        <p className="min-w-0 text-xs leading-relaxed text-slate-600">
          {summary ? <bdi className="font-mono">{summary}</bdi> : t('whereBuilder.emptyApplyHint')}
        </p>
      )}
      subtitleTone="elevated"
      shellClassName="flex flex-col overflow-hidden"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0"
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" onClick={onApply}>
            <Check className="h-3.5 w-3.5" />
            {t('actions.apply')}
          </AppButton>
        </>
      )}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <UiWhereBuilder
          value={value}
          onChange={onChange}
          fields={fields}
          operators={operators}
          ariaLabel={filterLabel}
          {...WHERE_BUILDER_LIST_FILTER_CHROME}
        />
      </div>
    </CreateEditModalShell>
  );
};
