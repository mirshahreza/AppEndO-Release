import React, { useMemo } from 'react';
import type {
  RecordPolicyDocument,
  RecordPolicyTreeNode,
  RecordPolicyTreeOp,
} from '../../api/contracts/record-policy';
import { collectFilterIdsFromTree, createFilterTreeRoot } from '../../api/contracts/record-policy';
import { UiCheckbox, UiSelect } from '..';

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
  const selection = useMemo(() => flattenFilterSelection(tree), [tree]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-slate-600">
        Named scope filters from this model. None selected ⇒ no row scope on this API (create is never scoped).
      </p>
      {filters.length === 0 ? (
        <p className="text-xs font-medium text-amber-800">
          Add named filters under Record Policies on this model first.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5" aria-label="Scope filters">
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
              {filter.name}
            </UiCheckbox>
          ))}
        </div>
      )}
      {selection.filterIds.length > 1 ? (
        <UiSelect
          size="sm"
          ariaLabel="Combine filters"
          value={selection.op}
          disabled={disabled}
          onChange={(event) => {
            const op = event.target.value === 'or' ? 'or' : 'and';
            onChange(buildTreeFromSelection(selection.filterIds, op));
          }}
        >
          <option value="and">Combine with AND</option>
          <option value="or">Combine with OR</option>
        </UiSelect>
      ) : null}
    </div>
  );
};