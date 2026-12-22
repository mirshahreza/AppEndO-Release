import React from 'react';
import { X } from 'lucide-react';
import { useOptionalCulture } from '../../core/culture/CultureContext';
import { CULTURE_ACTION_FALLBACK_LABELS } from '../../core/culture/cultureShellKeys';
import { AppButton } from './AppButton';
import { ToolbarActionGroup, type ToolbarActionItem } from './ToolbarActionGroup';
import { useToolbarRovingFocus } from './useToolbarRovingFocus';

export type ToolbarBatchBarProps = {
  /** Number of selected rows; the bar renders nothing at 0. */
  selectedCount: number;
  /** Translated count text, e.g. culture.t('users.selectedCount', { count }). */
  selectionLabel: string;
  /** Labeled actions for the selection, in toolbar order (destructive before the primary). */
  actions: readonly ToolbarActionItem[];
  onClearSelection: () => void;
  /** Accessible name of the toolbar. */
  ariaLabel?: string;
};

/**
 * Selection batch bar (`ui.toolbar.batch-bar`): replaces the page toolbar's action cluster
 * while 1+ rows are selected — count, labeled bulk actions, then Clear selection.
 * Escape clears the selection. Actions fold into ⋯ by `priority`, as in `ToolbarActionGroup`.
 * On phone the count and Clear take the first row, the actions the second.
 */
export const ToolbarBatchBar: React.FC<ToolbarBatchBarProps> = ({
  selectedCount,
  selectionLabel,
  actions,
  onClearSelection,
  ariaLabel = 'Selection actions',
}) => {
  const culture = useOptionalCulture();
  const { rootRef, onKeyDown, onFocus } = useToolbarRovingFocus<HTMLDivElement>();

  const batchActions = actions.map((action): ToolbarActionItem => ({ intent: 'secondary', ...action }));

  if (selectedCount <= 0) {
    return null;
  }

  const clearLabel = culture?.ready
    ? culture.t('actions.clearSelection')
    : CULTURE_ACTION_FALLBACK_LABELS['actions.clearSelection'] ?? 'Clear selection';

  return (
    <div
      ref={rootRef}
      role="toolbar"
      aria-label={ariaLabel}
      onFocus={onFocus}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClearSelection();
          return;
        }
        onKeyDown(event);
      }}
      className="flex min-w-0 shrink-0 flex-nowrap items-center gap-2 max-sm:w-full max-sm:flex-wrap"
      data-testid="toolbar-batch-bar"
    >
      <span className="whitespace-nowrap text-xs font-semibold text-slate-700 max-sm:me-auto" aria-live="polite">
        {selectionLabel}
      </span>
      <div className="flex max-sm:order-1 max-sm:w-full max-sm:justify-end">
        <ToolbarActionGroup nested actions={batchActions} />
      </div>
      <AppButton intent="cancel" size="sm" onClick={onClearSelection} title={clearLabel}>
        <X className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="whitespace-nowrap max-xl:sr-only">{clearLabel}</span>
      </AppButton>
    </div>
  );
};
