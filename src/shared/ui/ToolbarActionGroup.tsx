import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, MoreHorizontal } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import { useViewportTier } from '../lib/useViewportTier';
import { isCompactChromeTier, type ViewportTier } from '../lib/viewportTokens';
import { AppButton } from './AppButton';
import type { ButtonIntent } from './buttonSemantics';
import { pageGuideLocalProps } from './shell/pageGuide/pageGuideChrome';
import {
  SPLIT_BUTTON_MENU_PANEL_FIXED_CLASS,
  SplitButtonMenuItem,
  useFixedDropDownMenuStyle,
  useSplitButtonMenu,
} from './AppSplitButton';
import { overlayMotionDocumentDir, overlayMotionPanelProps } from './overlay-motion/overlayMotion';
import { ToolbarCreateControl } from './ToolbarCreateControl';
import { useToolbarRovingFocus } from './useToolbarRovingFocus';

/**
 * Overflow priority (`ui.toolbar.overflow-priority`):
 * `always` never leaves the bar; `high` stays from lg; `low` (default) shows inline from xl
 * and moves into ⋯ first when space runs out.
 */
export type ToolbarActionPriority = 'always' | 'high' | 'low';

/** Glyphs allowed to stay icon-only (`ui.toolbar.icon-only-allowlist`). Every other action is labeled from lg. */
export type ToolbarIconOnlyKind =
  | 'refresh'
  | 'filter'
  | 'settings'
  | 'more'
  | 'close'
  | 'back'
  | 'search'
  | 'expand-collapse'
  | 'copy';

export type ToolbarActionItem = {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  intent?: ButtonIntent;
  disabled?: boolean;
  /** Tooltip; for a disabled action say why it is unavailable. */
  title?: string;
  /** Page-guide hint. When set, replaces the generic create/action auto-stop. */
  guideHint?: string;
  priority?: ToolbarActionPriority;
  /** Allowlisted glyph that stays icon-only (tooltip + aria-label carry the label). */
  iconOnly?: ToolbarIconOnlyKind;
  loading?: boolean;
  /** Actions that share a group (e.g. Undo + Redo) move into ⋯ together, so a pair is never split. */
  group?: string;
};

/** At most this many visible actions besides Refresh (`ui.toolbar.overflow-priority`). */
export const TOOLBAR_MAX_VISIBLE_ACTIONS = 5;

export type ToolbarActionPlan = {
  visible: ToolbarActionItem[];
  overflow: ToolbarActionItem[];
};

/**
 * Splits non-create actions into the inline bar and the ⋯ menu.
 * Pure so the priority rules stay testable without a viewport.
 */
export function planToolbarActions(input: {
  actions: readonly ToolbarActionItem[];
  tier: ViewportTier;
  overflowSecondary?: 'compact' | 'always';
  /** Slots already taken by the create control. */
  reservedSlots?: number;
}): ToolbarActionPlan {
  const { actions, tier, overflowSecondary = 'compact', reservedSlots = 0 } = input;
  const priorityOf = (action: ToolbarActionItem): ToolbarActionPriority => action.priority ?? 'low';

  let inline: (action: ToolbarActionItem) => boolean;
  if (isCompactChromeTier(tier) || overflowSecondary === 'always') {
    inline = (action) => priorityOf(action) === 'always';
  } else if (tier === 'desktop') {
    inline = (action) => priorityOf(action) !== 'low';
  } else {
    inline = () => true;
  }

  const visible = actions.filter(inline);
  const budget = Math.max(0, TOOLBAR_MAX_VISIBLE_ACTIONS - reservedSlots);
  // Over budget: low then high leave first, starting farthest from the primary (the start of the bar).
  for (const level of ['low', 'high'] as const) {
    while (visible.length > budget) {
      const index = visible.findIndex((action) => priorityOf(action) === level);
      if (index < 0) {
        break;
      }
      const { group } = visible[index];
      if (group) {
        for (let i = visible.length - 1; i >= 0; i -= 1) {
          if (visible[i].group === group) {
            visible.splice(i, 1);
          }
        }
      } else {
        visible.splice(index, 1);
      }
    }
  }

  const visibleIds = new Set(visible.map((action) => action.id));
  return {
    visible,
    overflow: actions.filter((action) => !visibleIds.has(action.id)),
  };
}

type ToolbarActionButtonProps = {
  action: ToolbarActionItem;
};

const ToolbarActionButton: React.FC<ToolbarActionButtonProps> = ({ action }) => {
  const iconOnly = action.iconOnly != null;
  const icon = action.loading
    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
    : action.icon;

  return (
    <AppButton
      intent={action.intent}
      size={iconOnly ? 'icon-md' : 'sm'}
      onClick={action.onClick}
      disabled={action.disabled}
      title={iconOnly ? (action.title ?? action.label) : action.title}
      aria-label={iconOnly ? action.label : undefined}
      {...(action.guideHint
        ? pageGuideLocalProps(action.label, action.guideHint, action.intent === 'create' ? 16 : 18)
        : {})}
    >
      {icon}
      {iconOnly ? null : <span className="whitespace-nowrap">{action.label}</span>}
    </AppButton>
  );
};

export type ToolbarActionGroupProps = {
  actions?: ToolbarActionItem[];
  /** Extra items folded into the ⋯ menu on phone + tablet — e.g. Refresh. */
  compactOverflowActions?: ToolbarActionItem[];
  /**
   * When `always`, every action that is not `priority: 'always'` stays in ⋯ on every tier
   * (dense list toolbars). Default `compact` follows the priority rules.
   */
  overflowSecondary?: 'compact' | 'always';
  /** Rendered last inside the toolbar (Refresh). */
  trailing?: React.ReactNode;
  /** Accessible name of the toolbar. */
  ariaLabel?: string;
  /** Inside another `role="toolbar"` (batch bar), which owns the role and the arrow keys. */
  nested?: boolean;
};

/**
 * Page toolbar actions (`docs/standards/ui-toolbar.md` §Action order, labels and overflow):
 * - order: actions as given, then ⋯, then the one create (Plus + "New" from lg), then Refresh
 * - labels from lg; only allowlisted glyphs (`iconOnly`) stay icon-only
 * - never wraps; actions move into ⋯ by priority, at most 5 visible besides Refresh
 * - phone + tablet: `always` actions + ⋯
 * - `role="toolbar"` with one Tab stop and arrow-key movement once it holds 3+ controls
 */
export const ToolbarActionGroup: React.FC<ToolbarActionGroupProps> = ({
  actions = [],
  compactOverflowActions = [],
  overflowSecondary = 'compact',
  trailing,
  ariaLabel,
  nested = false,
}) => {
  const t = useOptionalCultureT();
  const tier = useViewportTier();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useSplitButtonMenu(menuOpen, setMenuOpen, [menuPanelRef]);
  // The actions cluster scrolls horizontally (overflow-y hidden), so the menu renders fixed in a portal.
  // `flip` keeps the menu on screen when ⋯ sits at the physical left edge (RTL, or a start-side group).
  const fixedMenuStyle = useFixedDropDownMenuStyle(menuOpen, menuRef, { align: 'end', flip: true, panelRef: menuPanelRef });
  const menuMotion = overlayMotionPanelProps({
    kind: 'popover',
    origin: 'top-end',
    dir: overlayMotionDocumentDir(),
  });
  const createActions = actions.filter((action) => action.intent === 'create');
  const nonCreateActions = actions.filter((action) => action.intent !== 'create');

  const plan = planToolbarActions({
    actions: nonCreateActions,
    tier,
    overflowSecondary,
    reservedSlots: createActions.length > 0 ? 1 : 0,
  });
  let inlineActions = plan.visible;
  let menuActions = [...plan.overflow, ...compactOverflowActions];
  // Items folded in for phone/tablet (Refresh) belong at the very end when shown inline.
  let endActions: ToolbarActionItem[] = [];
  // Never a ⋯ menu with a single item: show that action inline instead.
  if (menuActions.length === 1) {
    const only = menuActions[0]!;
    if (compactOverflowActions.includes(only)) {
      endActions = [only];
    } else {
      inlineActions = [...inlineActions, only];
    }
    menuActions = [];
  }

  const controlCount = inlineActions.length
    + endActions.length
    + (menuActions.length > 0 ? 1 : 0)
    + (createActions.length > 0 ? 1 : 0)
    + (trailing ? 1 : 0);
  const isToolbar = !nested && controlCount >= 3;
  const { rootRef, onKeyDown, onFocus } = useToolbarRovingFocus<HTMLDivElement>(isToolbar);

  if (controlCount === 0) {
    return null;
  }

  return (
    <div
      ref={rootRef}
      role={isToolbar ? 'toolbar' : undefined}
      aria-label={isToolbar ? ariaLabel ?? t('sharedUi.toolbar.pageActions') : undefined}
      onKeyDown={isToolbar ? onKeyDown : undefined}
      onFocus={isToolbar ? onFocus : undefined}
      className="flex shrink-0 flex-nowrap items-center gap-2"
      data-testid="toolbar-action-group"
    >
      {inlineActions.map((action) => (
        <ToolbarActionButton key={action.id} action={action} />
      ))}
      {menuActions.length > 0 ? (
        <div className="relative" ref={menuRef}>
          <AppButton
            intent="utility"
            size="icon-md"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={t('actions.moreActions')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={t('actions.moreActions')}
          >
            <MoreHorizontal className="h-4 w-4" />
          </AppButton>
          {menuOpen && typeof document !== 'undefined' ? createPortal(
            <div
              ref={menuPanelRef}
              className={cn(SPLIT_BUTTON_MENU_PANEL_FIXED_CLASS, 'min-w-[10rem]', menuMotion.className)}
              data-overlay-kind={menuMotion['data-overlay-kind']}
              data-overlay-origin={menuMotion['data-overlay-origin']}
              data-overlay-dir={menuMotion['data-overlay-dir']}
              style={fixedMenuStyle}
              role="menu"
            >
              {menuActions.map((action) => (
                <SplitButtonMenuItem
                  key={action.id}
                  icon={action.loading
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    : action.icon}
                  disabled={action.disabled}
                  onClick={() => {
                    action.onClick();
                    setMenuOpen(false);
                  }}
                >
                  {action.label}
                </SplitButtonMenuItem>
              ))}
            </div>,
            document.body,
          ) : null}
        </div>
      ) : null}
      {createActions.length > 0 ? (
        <ToolbarCreateControl
          items={createActions.map((action) => ({
            id: action.id,
            label: action.label,
            onClick: action.onClick,
            icon: action.icon,
            guideHint: action.guideHint,
          }))}
        />
      ) : null}
      {endActions.map((action) => (
        <ToolbarActionButton key={action.id} action={action} />
      ))}
      {trailing}
    </div>
  );
};
