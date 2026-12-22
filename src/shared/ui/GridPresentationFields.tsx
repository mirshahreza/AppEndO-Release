import React from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { GridCardBelowTier, GridPresentationMode } from '../lib/appTableGridPresentation';
import { gridTabletTierUsesCardGrid } from '../lib/appTableGridPresentation';
import type { GridCompactCardsPerRow } from '../lib/gridCompactViewport';
import type {
  GridPresentationFieldsConfig,
  GridPresentationInheritLayout,
  GridPresentationTriState,
  GridRowActionsFieldsConfig,
} from '../lib/gridPresentationConfigBridge';
import { FormField, FormSection } from './FormSection';
import { UiSelect } from './HeroFieldControls';

export type {
  GridPresentationFieldsConfig,
  GridPresentationInheritLayout,
  GridPresentationTriState,
  GridRowActionsFieldsConfig,
} from '../lib/gridPresentationConfigBridge';

export type GridPresentationFieldsChrome = {
  fieldClassName?: string;
  selectClassName?: string;
  fieldsStackClassName?: string;
  sectionTone?: 'default' | 'muted';
  useSections?: boolean;
};

type GridPresentationFieldsProps = {
  variant?: 'grid' | 'tree';
  config: GridPresentationFieldsConfig;
  onChange: (patch: Partial<GridPresentationFieldsConfig>) => void;
  showPresentation?: boolean;
  showCompact?: boolean;
  chrome?: GridPresentationFieldsChrome;
};

const DEFAULT_FIELD_CLASS = 'min-w-0';
const DEFAULT_SELECT_CLASS = 'w-full';
const DEFAULT_STACK_CLASS = 'flex flex-col gap-2';

const PRESENTATION_OPTIONS: ReadonlyArray<{ value: GridPresentationMode }> = [
  { value: 'table' },
  { value: 'auto' },
  { value: 'cards' },
  { value: 'table-scroll' },
];

const COMPACT_LAYOUT_OPTIONS: ReadonlyArray<{ value: GridPresentationInheritLayout }> = [
  { value: 'inherit' },
  { value: 'keep-table' },
  { value: 'table-scroll' },
  { value: 'cards' },
];

function FieldStack({
  children,
  chrome,
}: {
  children: React.ReactNode;
  chrome: GridPresentationFieldsChrome;
}) {
  if (chrome.useSections === false) {
    return <>{children}</>;
  }
  return <div className={chrome.fieldsStackClassName ?? DEFAULT_STACK_CLASS}>{children}</div>;
}

export const GridPresentationFields: React.FC<GridPresentationFieldsProps> = ({
  variant = 'grid',
  config,
  onChange,
  showPresentation = true,
  showCompact = true,
  chrome = {},
}) => {
  const t = useOptionalCultureT();
  const fieldClassName = chrome.fieldClassName ?? DEFAULT_FIELD_CLASS;
  const selectClassName = chrome.selectClassName ?? DEFAULT_SELECT_CLASS;
  const sectionTone = chrome.sectionTone ?? 'default';
  const presentationOptions = variant === 'tree'
    ? PRESENTATION_OPTIONS.filter((option) => option.value !== 'table-scroll')
    : PRESENTATION_OPTIONS;
  const layoutOptions = variant === 'tree'
    ? COMPACT_LAYOUT_OPTIONS.filter((option) => option.value !== 'table-scroll')
    : COMPACT_LAYOUT_OPTIONS;
  const presentationValue = variant === 'tree' && config.presentation === 'table-scroll'
    ? 'table'
    : config.presentation;

  const showTabletCardsPerRow = variant === 'grid'
    && gridTabletTierUsesCardGrid({
      presentation: config.presentation,
      cardBelow: config.cardBelow,
      compactTabletLayout: config.compactTabletLayout,
    });

  const presentationFields = (
    <FieldStack chrome={chrome}>
      <FormField label={t('gridPresentation.presentation')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={presentationValue}
          onChange={(event) => onChange({ presentation: event.target.value as GridPresentationMode })}
          ariaLabel={t('gridPresentation.presentation')}
        >
          {presentationOptions.map((option) => (
            <option key={option.value} value={option.value}>{t(`gridPresentation.option.mode.${option.value}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('gridPresentation.cardFrom')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={config.cardBelow}
          onChange={(event) => onChange({
            cardBelow: event.target.value as GridCardBelowTier,
          })}
          ariaLabel={t('gridPresentation.cardFrom')}
        >
          <option value="phone">{t('gridPresentation.option.from.phone')}</option>
          <option value="tablet">{t('gridPresentation.option.from.tablet')}</option>
          <option value="desktop">{t('gridPresentation.option.from.desktop')}</option>
        </UiSelect>
      </FormField>
    </FieldStack>
  );

  const compactFields = (
    <FieldStack chrome={chrome}>
      <FormField label={t('gridPresentation.phoneLayout')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={config.compactPhoneLayout}
          onChange={(event) => onChange({
            compactPhoneLayout: event.target.value as GridPresentationInheritLayout,
          })}
          ariaLabel={t('gridPresentation.phoneLayout')}
        >
          {layoutOptions.map((option) => (
            <option key={option.value} value={option.value}>{t(`gridPresentation.option.layout.${option.value}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('gridPresentation.tabletLayout')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={config.compactTabletLayout}
          onChange={(event) => onChange({
            compactTabletLayout: event.target.value as GridPresentationInheritLayout,
          })}
          ariaLabel={t('gridPresentation.tabletLayout')}
        >
          {layoutOptions.map((option) => (
            <option key={option.value} value={option.value}>{t(`gridPresentation.option.layout.${option.value}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      {showTabletCardsPerRow ? (
        <FormField
          label={t('gridPresentation.tabletPerRow')}
          className={fieldClassName}
          reserveHintSlot={false}
          hint={t('gridPresentation.tabletPerRowHint')}
        >
          <UiSelect
            size="sm"
            className={selectClassName}
            value={String(config.compactTabletCardsPerRow ?? 2)}
            onChange={(event) => onChange({
              compactTabletCardsPerRow: Number(event.target.value) as GridCompactCardsPerRow,
            })}
            ariaLabel={t('gridPresentation.tabletPerRow')}
          >
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
          </UiSelect>
        </FormField>
      ) : null}
      {variant === 'grid' ? (
        <FormField label={t('gridPresentation.freezeFirst')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            className={selectClassName}
            value={config.compactFreezeFirstColumn ?? 'inherit'}
            onChange={(event) => onChange({
              compactFreezeFirstColumn: event.target.value as GridPresentationTriState,
            })}
            ariaLabel={t('gridPresentation.freezeFirst')}
          >
            <option value="inherit">{t('gridPresentation.option.auto')}</option>
            <option value="on">{t('gridPresentation.option.on')}</option>
            <option value="off">{t('gridPresentation.option.off')}</option>
          </UiSelect>
        </FormField>
      ) : null}
      <FormField label={t('gridPresentation.collapseExtra')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={config.compactCollapseExtraFields ? 'yes' : 'no'}
          onChange={(event) => onChange({
            compactCollapseExtraFields: event.target.value === 'yes',
          })}
          ariaLabel={t('gridPresentation.collapseExtra')}
        >
          <option value="no">{t('gridPresentation.option.showAll')}</option>
          <option value="yes">{t('gridPresentation.option.behindMore')}</option>
        </UiSelect>
      </FormField>
      {config.compactCollapseExtraFields ? (
        <FormField label={t('gridPresentation.visibleFields')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            className={selectClassName}
            value={String(config.compactVisibleFieldCount ?? 3)}
            onChange={(event) => onChange({
              compactVisibleFieldCount: Number(event.target.value),
            })}
            ariaLabel={t('gridPresentation.visibleFields')}
          >
            {[1, 2, 3, 4, 5, 6].map((count) => (
              <option key={count} value={String(count)}>{count}</option>
            ))}
          </UiSelect>
        </FormField>
      ) : null}
      <FormField label={t('gridPresentation.cardActions')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={config.compactShowActions ? 'yes' : 'no'}
          onChange={(event) => onChange({
            compactShowActions: event.target.value === 'yes',
          })}
          ariaLabel={t('gridPresentation.cardActions')}
        >
          <option value="yes">{t('gridPresentation.option.show')}</option>
          <option value="no">{t('gridPresentation.option.hide')}</option>
        </UiSelect>
      </FormField>
      {variant === 'grid' ? (
        <FormField label={t('gridPresentation.cardMeta')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            className={selectClassName}
            value={config.compactShowMeta ? 'yes' : 'no'}
            onChange={(event) => onChange({
              compactShowMeta: event.target.value === 'yes',
            })}
            ariaLabel={t('gridPresentation.cardMeta')}
          >
            <option value="yes">{t('gridPresentation.option.show')}</option>
            <option value="no">{t('gridPresentation.option.hide')}</option>
          </UiSelect>
        </FormField>
      ) : null}
    </FieldStack>
  );

  return (
    <>
      {showPresentation ? (
        chrome.useSections === false ? presentationFields : (
          <FormSection title={t('gridPresentation.presentation')} tone={sectionTone}>
            {presentationFields}
          </FormSection>
        )
      ) : null}
      {showCompact ? (
        chrome.useSections === false ? compactFields : (
          <FormSection title={t('gridPresentation.compact')} tone={sectionTone}>
            {compactFields}
          </FormSection>
        )
      ) : null}
    </>
  );
};

type GridRowActionsFieldsProps = {
  config: GridRowActionsFieldsConfig;
  onChange: (patch: Partial<GridRowActionsFieldsConfig>) => void;
  chrome?: GridPresentationFieldsChrome;
};

export const GridRowActionsFields: React.FC<GridRowActionsFieldsProps> = ({
  config,
  onChange,
  chrome = {},
}) => {
  const t = useOptionalCultureT();
  const fieldClassName = chrome.fieldClassName ?? DEFAULT_FIELD_CLASS;
  const selectClassName = chrome.selectClassName ?? DEFAULT_SELECT_CLASS;

  return (
    <>
      <FormField label={t('gridPresentation.rowActions')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={config.rowActions ? 'yes' : 'no'}
          onChange={(event) => onChange({ rowActions: event.target.value === 'yes' })}
          ariaLabel={t('gridPresentation.rowActions')}
        >
          <option value="yes">{t('gridPresentation.option.show')}</option>
          <option value="no">{t('gridPresentation.option.hide')}</option>
        </UiSelect>
      </FormField>
      {config.rowActions ? (
        <FormField label={t('gridPresentation.visibleActions')} className={fieldClassName} reserveHintSlot={false}>
          <UiSelect
            size="sm"
            className={selectClassName}
            value={String(config.maxVisibleActions)}
            onChange={(event) => onChange({ maxVisibleActions: Number(event.target.value) })}
            ariaLabel={t('gridPresentation.visibleActions')}
          >
            {[1, 2, 3, 4, 5].map((count) => (
              <option key={count} value={String(count)}>{count}</option>
            ))}
          </UiSelect>
        </FormField>
      ) : null}
    </>
  );
};

export function GridHeightField({
  fillHeight,
  onChange,
  ariaLabel,
  fieldClassName = DEFAULT_FIELD_CLASS,
  selectClassName = DEFAULT_SELECT_CLASS,
}: {
  fillHeight: boolean;
  onChange: (fillHeight: boolean) => void;
  ariaLabel?: string;
  fieldClassName?: string;
  selectClassName?: string;
}) {
  const t = useOptionalCultureT();
  return (
    <FormField label={t('gridPresentation.height')} className={fieldClassName} reserveHintSlot={false}>
      <UiSelect
        size="sm"
        className={selectClassName}
        value={fillHeight ? 'fill' : 'content'}
        onChange={(event) => onChange(event.target.value === 'fill')}
        ariaLabel={ariaLabel ?? t('gridPresentation.height')}
      >
        <option value="fill">{t('gridPresentation.option.fill')}</option>
        <option value="content">{t('gridPresentation.option.content')}</option>
      </UiSelect>
    </FormField>
  );
}
