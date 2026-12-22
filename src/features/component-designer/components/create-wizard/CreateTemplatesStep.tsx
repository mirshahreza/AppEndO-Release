import * as React from 'react';
import { NativeButton } from '../../../../shared/ui/NativeButton';
import { UiSegmentedControl } from '../../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  NEUTRAL_BADGE_TONE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import {
  NEW_LAYOUT_CATEGORY_OPTIONS,
  countPresetsForCategory,
  filterPresetsByCategory,
  getPresetCategories,
  renderPresetMiniPreview,
  type NewLayoutPreset,
  type NewLayoutPresetCategory,
} from '../../../../domain/component-designer/layout-presets/newLayoutPresets';
import { useWizardText, WizardNotice } from '../bindingWizardParts';
import type { NewLayoutPresetId } from '../../../../domain/component-designer/layout-presets/types';

const categoryKey = (category: NewLayoutPresetCategory): string => (
  category === 'all' ? 'designer.catalog.all' : `designer.createWizard.category.${category}`
);

type CreateTemplatesStepProps = {
  selectedCategory: NewLayoutPresetCategory;
  onCategoryChange: (category: NewLayoutPresetCategory) => void;
  selectedPresetId: NewLayoutPresetId | null;
  onSelectPreset: (presetId: NewLayoutPresetId) => void;
};

export const CreateTemplatesStep: React.FC<CreateTemplatesStepProps> = ({
  selectedCategory,
  onCategoryChange,
  selectedPresetId,
  onSelectPreset,
}) => {
  const { t, text, count: formatCount } = useWizardText();
  const filteredPresets = React.useMemo(
    () => filterPresetsByCategory(selectedCategory),
    [selectedCategory],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5">
        <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>
          {t('designer.createWizard.templatesHint')}
        </p>
        <span className={cn('text-xs', TEXT_MUTED_CLASS)}>
          {text('designer.createWizard.templatesCount', { count: filteredPresets.length })}
        </span>
      </div>
      <div className="shrink-0 overflow-x-auto pb-1">
        <UiSegmentedControl
          className="w-max"
          ariaLabel={t('designer.createWizard.categoryFilter')}
          selectedKey={selectedCategory}
          onSelectionChange={(key) => {
            const next = NEW_LAYOUT_CATEGORY_OPTIONS.find((category) => category.value === key);
            if (next) {
              onCategoryChange(next.value);
            }
          }}
          items={NEW_LAYOUT_CATEGORY_OPTIONS.map(({ value }) => ({
            id: value,
            label: `${t(categoryKey(value))} (${formatCount(countPresetsForCategory(value))})`,
          }))}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {filteredPresets.map((preset) => (
            <NewLayoutPresetCard
              key={preset.id}
              preset={preset}
              selected={selectedPresetId === preset.id}
              onSelect={onSelectPreset}
            />
          ))}
        </div>
        {filteredPresets.length === 0 ? (
          <WizardNotice tone="info">{t('designer.newLayout.emptyCategory')}</WizardNotice>
        ) : null}
      </div>
    </div>
  );
};

type NewLayoutPresetCardProps = {
  preset: NewLayoutPreset;
  selected: boolean;
  onSelect: (presetId: NewLayoutPresetId) => void;
};

const NewLayoutPresetCard: React.FC<NewLayoutPresetCardProps> = ({ preset, selected, onSelect }) => {
  const { t } = useWizardText();
  const categories = getPresetCategories(preset);
  return (
    <NativeButton
      onClick={() => onSelect(preset.id)}
      aria-pressed={selected}
      className={cn(
        'group flex h-full flex-col overflow-hidden rounded-lg border text-start transition-colors',
        SURFACE_BG_CLASS,
        selected
          ? 'border-primary-500 ring-2 ring-primary-500'
          : cn(BORDER_DEFAULT_CLASS, 'hover:border-primary-500'),
      )}
    >
      <div dir="ltr" className={cn('aspect-[4/3] w-full overflow-hidden border-b', BORDER_SUBTLE_CLASS)}>
        {/* The mini layouts are drawn small, then doubled to fill the picture area. */}
        <div className="h-1/2 w-1/2 origin-top-left scale-[2]">{renderPresetMiniPreview(preset.id)}</div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2">
        <span className={cn('truncate text-sm font-semibold', TEXT_STRONG_CLASS)}>
          {t(`designer.presets.${preset.id}.title`)}
        </span>
        <span className={cn('line-clamp-2 text-xs', TEXT_SECONDARY_CLASS)}>
          {t(`designer.presets.${preset.id}.description`)}
        </span>
        <div className="mt-auto flex flex-wrap gap-1 pt-1">
          {categories.slice(0, 2).map((category) => (
            <span key={category} className={cn('rounded border px-1.5 text-xs', NEUTRAL_BADGE_TONE_CLASS)}>
              {t(categoryKey(category))}
            </span>
          ))}
        </div>
      </div>
    </NativeButton>
  );
};
