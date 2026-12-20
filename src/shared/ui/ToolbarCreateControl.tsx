import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { AppButton } from './AppButton';
import { AppSplitButton, SplitButtonMenuItem } from './AppSplitButton';
import { PAGE_GUIDE_EN } from '../../core/culture/translations/pageGuideEn';
import { pageGuideLocalProps } from './shell/pageGuide/pageGuideChrome';
import { useOptionalCulture } from '../../core/culture/CultureContext';
import { CULTURE_ACTION_FALLBACK_LABELS } from '../../core/culture/cultureShellKeys';
import { useViewportTier } from '../lib/useViewportTier';
import { isCompactChromeTier } from '../lib/viewportTokens';

export type ToolbarCreateItem = {
  id: string;
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  guideHint?: string;
};

export type ToolbarCreateControlProps = {
  items: readonly ToolbarCreateItem[];
  'data-testid'?: string;
  triggerAriaLabel?: string;
  menuAriaLabel?: string;
};

/**
 * Toolbar create (`ui.button.new-plus-icon.secondary`, owner decision T1):
 * from lg Plus + label as the toolbar's one primary (intent create); below lg an icon-only Plus.
 * Two or more targets become one Plus menu labeled "New".
 */
export const ToolbarCreateControl: React.FC<ToolbarCreateControlProps> = ({
  items,
  'data-testid': testId = 'toolbar-create',
  triggerAriaLabel,
  menuAriaLabel = 'Create options',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const culture = useOptionalCulture();
  const labeled = !isCompactChromeTier(useViewportTier());
  const newLabel = culture?.ready
    ? culture.t('actions.new')
    : CULTURE_ACTION_FALLBACK_LABELS['actions.new'] ?? 'New';

  if (items.length === 0) {
    return null;
  }

  const resolvedTriggerLabel = triggerAriaLabel
    ?? (items.length > 1 ? newLabel : (items[0]?.label ?? 'Create'));

  if (items.length === 1) {
    const item = items[0]!;
    const guideProps = item.guideHint
      ? pageGuideLocalProps(item.label, item.guideHint, 16)
      : pageGuideLocalProps(
        resolvedTriggerLabel,
        PAGE_GUIDE_EN['pageGuide.page.create.hint'],
        16,
      );

    return (
      <AppButton
        type="button"
        intent={labeled ? 'create' : 'secondary'}
        size={labeled ? 'sm' : 'icon-md'}
        onClick={item.onClick}
        aria-label={labeled ? undefined : item.label}
        title={labeled ? undefined : item.label}
        data-testid={testId}
        {...guideProps}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        {labeled ? <span className="whitespace-nowrap">{item.label}</span> : null}
      </AppButton>
    );
  }

  return (
    <span data-testid={testId}>
      <AppSplitButton
        intent={labeled ? 'create' : 'secondary'}
        size="sm"
        label={labeled ? newLabel : undefined}
        icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
        menuFixed
        menuAlign="end"
        isOpen={menuOpen}
        onOpenChange={setMenuOpen}
        triggerAriaLabel={resolvedTriggerLabel}
        menuAriaLabel={menuAriaLabel}
        {...pageGuideLocalProps(
          resolvedTriggerLabel,
          PAGE_GUIDE_EN['pageGuide.page.createMenu.hint'],
          16,
        )}
      >
        {items.map((item) => (
          <SplitButtonMenuItem
            key={item.id}
            icon={item.icon}
            onClick={() => {
              setMenuOpen(false);
              item.onClick();
            }}
          >
            {item.label}
          </SplitButtonMenuItem>
        ))}
      </AppSplitButton>
    </span>
  );
};
