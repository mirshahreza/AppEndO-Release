import React from 'react';
import { Loader2, X } from 'lucide-react';
import { useOptionalCulture } from '../../core/culture/CultureContext';
import { CULTURE_ACTION_FALLBACK_LABELS } from '../../core/culture/cultureShellKeys';
import { AppButton } from './AppButton';
import { PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS } from './surfaceClasses';
import type { ToolbarActionItem } from './ToolbarActionGroup';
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
 * Escape clears the selection.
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
      className="flex min-w-0 shrink-0 flex-nowrap items-center gap-2"
      data-testid="toolbar-batch-bar"
    >
      <span className="whitespace-nowrap text-xs font-semibold text-slate-700" aria-live="polite">
        {selectionLabel}
      </span>
      <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
      {actions.map((action) => (
        <AppButton
          key={action.id}
          intent={action.intent ?? 'secondary'}
          size="sm"
          onClick={action.onClick}
          disabled={action.disabled}
          title={action.title}
        >
          {action.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : action.icon}
          <span className="whitespace-nowrap">{action.label}</span>
        </AppButton>
      ))}
      <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
      <AppButton intent="cancel" size="sm" onClick={onClearSelection}>
        <X className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="whitespace-nowrap">{clearLabel}</span>
      </AppButton>
    </div>
  );
};
