import React, { useLayoutEffect, useRef, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import type { EdgeModelColumn } from '../../../shared/api/contracts/data-api';
import { cn } from '../../../lib/utils';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  ActionTooltip,
  ICON_ACTION_BUTTON_MD_CLASS,
  ICON_ACTION_DELETE_CLASS,
  NativeButton,
  UiInput,
} from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';
import { sanitizeEdgeColumnNameInput } from '../lib/edgeModelColumnUtils';
import { DatasheetCellSelect } from './DatasheetCellSelect';
import { EDGE_SEQUELIZE_TYPE_OPTIONS } from '../lib/edgeSequelizeTypes';

const SURFACE_CLASS = '!bg-white hover:!bg-white data-[hover=true]:!bg-white';
const CELL_CLASS = cn('border p-0 align-middle', BORDER_DEFAULT_CLASS, SURFACE_CLASS);
const HEADER_CLASS = cn('border px-1.5 py-1 text-xs font-bold', BORDER_DEFAULT_CLASS, TEXT_DEFAULT_CLASS, SURFACE_CLASS);
const INPUT_CLASS = cn(
  '!h-7 !min-h-7 w-full min-w-0 !rounded-none !border-0 px-1.5 text-xs font-semibold text-slate-800 !shadow-none',
  'focus:outline-none focus:!ring-1 focus:!ring-inset focus:!ring-indigo-300',
  // Locked base columns stay readable — beat HeroUI/browser disabled fading.
  'disabled:cursor-not-allowed disabled:!opacity-100 disabled:!text-slate-800',
  'disabled:[-webkit-text-fill-color:theme(colors.slate.800)]',
  SURFACE_CLASS,
);

const DELETE_BUTTON_CLASS = cn(
  ICON_ACTION_BUTTON_MD_CLASS,
  ICON_ACTION_DELETE_CLASS,
  'focus-visible:ring-2 focus-visible:ring-rose-300/80 disabled:hover:bg-transparent',
);

const BooleanMark: React.FC<{ value: boolean }> = ({ value }) => {
  const t = useOptionalCultureT();
  return value
    ? <Check className="h-3.5 w-3.5 text-emerald-700" aria-label={t('grid.boolean.yes')} />
    : <X className="h-3.5 w-3.5 text-rose-700" aria-label={t('grid.boolean.no')} />;
};

const FOCUS_RETRY_FRAMES = 12;

const findNameInput = (host: HTMLElement | null): HTMLInputElement | null => {
  if (!host) {
    return null;
  }
  const input = host.querySelector('input');
  return input instanceof HTMLInputElement ? input : null;
};

type TextCommitCellProps = {
  value: string;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  columnIndex: number;
  autoFocus?: boolean;
  /** Bumps when a new focus request targets this cell. */
  focusNonce?: number;
  /** When true, empty trimmed values are committed (clears optional fields). */
  allowEmpty?: boolean;
  /** Optional live input sanitizer (e.g. column identifiers). */
  sanitizeInput?: (value: string) => string;
  onCommit: (value: string) => void;
  /** Fired after commit when Enter is pressed (e.g. add next row). */
  onEnter?: () => void;
  /** Called once the name input successfully received focus. */
  onAutoFocused?: () => void;
};

const TextCommitCell: React.FC<TextCommitCellProps> = ({
  value,
  ariaLabel,
  disabled = false,
  className,
  columnIndex,
  autoFocus = false,
  focusNonce = 0,
  allowEmpty = false,
  sanitizeInput,
  onCommit,
  onEnter,
  onAutoFocused,
}) => {
  const [draft, setDraft] = useState(value ?? '');
  const hostRef = useRef<HTMLDivElement>(null);
  const onAutoFocusedRef = useRef(onAutoFocused);
  onAutoFocusedRef.current = onAutoFocused;

  useLayoutEffect(() => {
    setDraft(value ?? '');
  }, [value]);

  useLayoutEffect(() => {
    if (!autoFocus || disabled) {
      return;
    }

    let cancelled = false;
    let frame = 0;
    let rafId = 0;

    const tryFocus = () => {
      if (cancelled) {
        return;
      }

      const input = findNameInput(hostRef.current);
      if (input && !input.disabled) {
        input.focus();
        input.select();
        input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        onAutoFocusedRef.current?.();
        return;
      }

      frame += 1;
      if (frame < FOCUS_RETRY_FRAMES) {
        rafId = window.requestAnimationFrame(tryFocus);
      }
    };

    tryFocus();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [autoFocus, disabled, columnIndex, focusNonce]);

  const commit = () => {
    const sanitized = sanitizeInput ? sanitizeInput(draft ?? '') : (draft ?? '');
    const trimmed = sanitized.trim();
    if (trimmed !== (value ?? '') && (trimmed || allowEmpty)) {
      onCommit(trimmed);
      return;
    }

    setDraft(value ?? '');
  };

  return (
    <div
      ref={hostRef}
      data-designer-column-index={columnIndex}
      className="w-full min-w-0"
    >
      <UiInput
        aiAssist={false}
        autoDir={false}
        type="text"
        ariaLabel={ariaLabel}
        value={draft}
        disabled={disabled}
        autoFocus={autoFocus}
        className={cn(INPUT_CLASS, className)}
        onChange={(event) => {
          const nextValue = event.target.value;
          setDraft(sanitizeInput ? sanitizeInput(nextValue) : nextValue);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
            // Release this cell before the next row mounts so focus can move.
            event.currentTarget.blur();
            const addColumn = onEnter;
            window.requestAnimationFrame(() => {
              addColumn?.();
            });
            return;
          }
          if (event.key === 'Escape') {
            setDraft(value);
            event.currentTarget.blur();
          }
        }}
      />
    </div>
  );
};

type EdgeModelDesignerDatasheetProps = {
  columns: EdgeModelColumn[];
  /** Live outbound FK targets keyed by local column name (`table.column`). */
  foreignKeyTargets?: ReadonlyMap<string, string>;
  nativeTypeOptions: string[];
  readOnly: boolean;
  /** When true for a column, physical DB shape (name/type/delete) is locked. */
  isStructuralColumnLocked?: (columnName: string) => boolean;
  isLoading: boolean;
  focusColumnIndex: number | null;
  /** Increments on each focus request so the same row can be re-focused. */
  focusNonce?: number;
  onFocusColumnHandled: () => void;
  onUpdateColumn: (columnIndex: number, patch: Partial<EdgeModelColumn>) => void;
  onRemoveColumn: (columnIndex: number) => void;
  /** Enter in the column-name cell adds a blank field and focuses it. */
  onAddBlankColumn?: () => void;
};

export const EdgeModelDesignerDatasheet: React.FC<EdgeModelDesignerDatasheetProps> = ({
  columns,
  foreignKeyTargets,
  nativeTypeOptions,
  readOnly,
  isStructuralColumnLocked,
  isLoading,
  focusColumnIndex,
  focusNonce = 0,
  onFocusColumnHandled,
  onUpdateColumn,
  onRemoveColumn,
  onAddBlankColumn,
}) => {
  const t = useOptionalCultureT();

  if (isLoading) {
    return (
      <div role="status" className={cn('flex flex-1 items-center justify-center text-xs', TEXT_MUTED_CLASS, SURFACE_CLASS)}>
        {t('dataStudio.tableDesigner.loading')}
      </div>
    );
  }

  return (
    <div className={`edge-model-datasheet flex h-full min-h-0 flex-col overflow-hidden ${SURFACE_CLASS}`}>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className={`w-full min-w-[36rem] border-collapse text-xs ${SURFACE_CLASS}`}>
          <thead className="sticky top-0 z-[1]">
            <tr>
              <th className={`${HEADER_CLASS} w-[9.5rem] text-start`}>{t('dataStudio.tableDesigner.column')}</th>
              <th className={`${HEADER_CLASS} w-[8.5rem] text-start`}>{t('dataStudio.tableDesigner.nativeType')}</th>
              <th className={`${HEADER_CLASS} w-[7rem] text-start`}>{t('dataStudio.tableDesigner.runtimeType')}</th>
              <th className={`${HEADER_CLASS} w-10 text-center`} title={t('dataStudio.tableDesigner.nullableHint')}>{t('dataStudio.tableDesigner.nullable')}</th>
              <th className={`${HEADER_CLASS} w-10 text-center`} title={t('dataStudio.identity.primaryKey')}>{t('dataStudio.tableDesigner.primaryKeyShort')}</th>
              <th className={`${HEADER_CLASS} w-[7.5rem] text-start`}>{t('dataStudio.columnProps.foreignKey')}</th>
              <th className={`${HEADER_CLASS} w-9`} aria-label={t('dataStudio.relation.list.actions')} />
            </tr>
          </thead>
          <tbody className={SURFACE_CLASS}>
            {columns.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className={cn('border px-3 py-6 text-center', BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS)}
                >
                  {t('dataStudio.tableDesigner.empty')}
                </td>
              </tr>
            ) : columns.map((column, rowIndex) => {
              const columnLabel = column.name.trim()
                || interpolateOperationsTemplate(t('dataStudio.tableDesigner.columnNumber'), { number: rowIndex + 1 });
              const labelFor = (key: string) => interpolateOperationsTemplate(t(key), { name: columnLabel });
              const structuralLocked = readOnly || Boolean(isStructuralColumnLocked?.(column.name));
              const deleteLocked = structuralLocked || column.isPrimaryKey;
              const shouldFocusName = focusColumnIndex === rowIndex;
              const liveFkTarget = foreignKeyTargets?.get(column.name) ?? null;
              const isForeignKey = Boolean(liveFkTarget) || column.isForeignKey;
              const deleteTitle = column.isPrimaryKey
                ? t('dataStudio.tableDesigner.primaryKeyLocked')
                : (structuralLocked
                  ? t('dataStudio.tableDesigner.columnLocked')
                  : labelFor('dataStudio.tableDesigner.removeColumn'));

              return (
                <tr
                  key={`row-${rowIndex}`}
                  className={`group/datasheet-row ${SURFACE_CLASS}`}
                >
                  <td className={CELL_CLASS}>
                    <TextCommitCell
                      value={column.name}
                      ariaLabel={labelFor('dataStudio.tableDesigner.nameOf')}
                      disabled={structuralLocked}
                      columnIndex={rowIndex}
                      autoFocus={shouldFocusName}
                      focusNonce={shouldFocusName ? focusNonce : 0}
                      sanitizeInput={sanitizeEdgeColumnNameInput}
                      onCommit={(nextValue) => onUpdateColumn(rowIndex, { name: nextValue })}
                      onEnter={!readOnly ? onAddBlankColumn : undefined}
                      onAutoFocused={shouldFocusName ? onFocusColumnHandled : undefined}
                    />
                  </td>
                  <td className={CELL_CLASS}>
                    <DatasheetCellSelect
                      value={column.dataType}
                      options={nativeTypeOptions}
                      disabled={structuralLocked}
                      ariaLabel={labelFor('dataStudio.tableDesigner.nativeTypeOf')}
                      placeholder={column.dataType || t('dataStudio.tableDesigner.selectType')}
                      onChange={(value) => onUpdateColumn(rowIndex, { dataType: value })}
                    />
                  </td>
                  <td className={CELL_CLASS}>
                    <DatasheetCellSelect
                      value={column.sequelizeType}
                      options={[...EDGE_SEQUELIZE_TYPE_OPTIONS]}
                      disabled={structuralLocked}
                      ariaLabel={labelFor('dataStudio.tableDesigner.runtimeTypeOf')}
                      placeholder={column.sequelizeType || t('dataStudio.tableDesigner.selectType')}
                      onChange={(value) => onUpdateColumn(rowIndex, { sequelizeType: value })}
                    />
                  </td>
                  <td className={`${CELL_CLASS} text-center`}>
                    <div className="flex h-7 items-center justify-center">
                      <BooleanMark value={column.allowNull} />
                    </div>
                  </td>
                  <td className={`${CELL_CLASS} text-center`}>
                    <div className="flex h-7 items-center justify-center">
                      <BooleanMark value={column.isPrimaryKey} />
                    </div>
                  </td>
                  <td className={CELL_CLASS}>
                    <div className="flex h-7 min-w-0 items-center px-1.5">
                      {liveFkTarget ? (
                        <ActionTooltip content={interpolateOperationsTemplate(t('dataStudio.tableDesigner.references'), { name: `\u2068${liveFkTarget}\u2069` })}>
                          <span className="truncate font-mono text-xs font-semibold text-indigo-700">
                            <bdi>{liveFkTarget}</bdi>
                          </span>
                        </ActionTooltip>
                      ) : isForeignKey ? (
                        <span className="truncate font-semibold text-indigo-700">
                          {t('dataStudio.columnProps.foreignKey')}
                        </span>
                      ) : (
                        <span className={TEXT_MUTED_CLASS} aria-hidden="true">—</span>
                      )}
                    </div>
                  </td>
                  <td className={`${CELL_CLASS} text-center`}>
                    <NativeButton
                      type="button"
                      className={DELETE_BUTTON_CLASS}
                      disabled={deleteLocked}
                      aria-label={labelFor('dataStudio.tableDesigner.removeColumn')}
                      title={deleteTitle}
                      onClick={() => onRemoveColumn(rowIndex)}
                    >
                      <Trash2 className="pointer-events-none h-3.5 w-3.5" aria-hidden="true" />
                    </NativeButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
