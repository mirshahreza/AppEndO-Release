import React, { useMemo } from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type {
  RecordPolicyDocument,
  RecordPolicyTreeNode,
  RecordPolicyTreeOp,
} from '../../api/contracts/record-policy';
import { collectFilterIdsFromTree, createFilterTreeRoot } from '../../api/contracts/record-policy';
import { UiCheckbox, UiSelect } from '..';
import { TEXT_SECONDARY_CLASS } from '../neutralTones';

type RecordScopeOperationScopeFieldProps = {
  filters: readonly RecordPolicyDocument[];
  tree: RecordPolicyTreeNode | undefined;
  onChange: (tree: RecordPolicyTreeNode | undefined) => void;
  disabled?: boolean;
};

const flattenFilterSelection = (
  tree: RecordPolicyTreeNode | undefined,
): { filterIds: string[]; op: RecordPolicyTreeOp } => {
  if (!tree) {
    return { filterIds: [], op: 'and' };
  }
  if (tree.kind === 'filter') {
    return { filterIds: [tree.filterId], op: 'and' };
  }
  const ids = collectFilterIdsFromTree(tree);
  return { filterIds: ids, op: tree.op };
};

const buildTreeFromSelection = (
  filterIds: string[],
  op: RecordPolicyTreeOp,
): RecordPolicyTreeNode | undefined => {
  const unique = [...new Set(filterIds.filter(Boolean))];
  if (unique.length === 0) {
    return undefined;
  }
  if (unique.length === 1) {
    return { kind: 'filter', filterId: unique[0]! };
  }
  const root = createFilterTreeRoot(unique);
  if (root.kind === 'group') {
    return { ...root, op };
  }
  return root;
};

export const RecordScopeOperationScopeField: React.FC<RecordScopeOperationScopeFieldProps> = ({
  filters,
  tree,
  onChange,
  disabled = false,
}) => {
  const t = useOptionalCultureT();
  const selection = useMemo(() => flattenFilterSelection(tree), [tree]);

  return (
    <div className="flex flex-col gap-3">
      <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>
        {t('recordScopeField.hint')}
      </p>
      {filters.length === 0 ? (
        <p className="text-xs text-amber-800">
          {t('recordScopeField.empty')}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5" role="group" aria-label={t('recordScopeField.filters')}>
          {filters.map((filter) => (
            <UiCheckbox
              key={filter.id}
              checked={selection.filterIds.includes(filter.id)}
              isDisabled={disabled}
              onChange={(event) => {
                const checked = Boolean(event.target.checked);
                const next = checked
                  ? [...selection.filterIds, filter.id]
                  : selection.filterIds.filter((id) => id !== filter.id);
                onChange(buildTreeFromSelection(next, selection.op));
              }}
            >
              <bdi>{filter.name}</bdi>
            </UiCheckbox>
          ))}
        </div>
      )}
      {selection.filterIds.length > 1 ? (
        <UiSelect
          size="sm"
          ariaLabel={t('recordScopeField.combine')}
          value={selection.op}
          disabled={disabled}
          onChange={(event) => {
            const op = event.target.value === 'or' ? 'or' : 'and';
            onChange(buildTreeFromSelection(selection.filterIds, op));
          }}
        >
          <option value="and">{t('recordScopeField.combineAnd')}</option>
          <option value="or">{t('recordScopeField.combineOr')}</option>
        </UiSelect>
      ) : null}
    </div>
  );
};