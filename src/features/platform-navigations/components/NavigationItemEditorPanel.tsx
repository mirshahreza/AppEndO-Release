import React, { useEffect, useState } from 'react';
import { Search, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { cn } from '../../../lib/utils';
import {
  NAVIGATION_ITEM_REGIONS,
  type NavigationItemRegion,
  type NavigationManifestItem,
} from '../../../shared/api/contracts/platform/navigation';
import {
  parsePlatformRouteBindingAuth,
  platformAuthFromAccessControl,
} from '../../../shared/api/contracts/platform/platformAccessControl';
import {
  normalizeFunctionAccessControl,
  resolveFunctionAccessMode,
  type FunctionAccessControl,
} from '../../../shared/api/contracts/server-functions/accessControl';
import { resolveNavigationRoutePatternForPageKey } from '../../../shared/lib/navigationItemTargets';
import {
  AccessControlActionIcon,
  AccessControlModal,
  AppButton,
  FormField,
  UiInput,
  UiSelect,
} from '../../../shared/ui';
import { GRID_ACTION_ACCESS_CLASS } from '../../../shared/ui/surfaceClasses';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import { formatNavigationIconRefLabel } from '../../../shared/lib/navigationIcons/navigationIconRef';
import {
  findNavigationComponentOption,
  isNavigationRedirectPortal,
  NAVIGATION_DEFAULT_OPTION_VALUE,
  navigationSelectValueToNullable,
  useNavigationEditorOptions,
} from '../../../shared/platform-navigations/useNavigationEditorOptions';
import type { NavigationManifestEditorModel } from '../hooks/useNavigationManifestEditor';
import {
  NAV_DEFAULT_ICON_COLOR,
  NAV_DEFAULT_LABEL_COLOR,
} from '../../../shared/platform-navigations/navigationConstants';
import { resolveNavColor } from '../../../shared/platform-navigations/navigationTailwindColorOptions';
import { NavigationComponentPickerDialog } from './dialogs/NavigationComponentPickerDialog';
import { NavigationIconPickerDialog } from '../../../shared/ui/NavigationIconPickerDialog';
import {
  NavigationGroupedField,
  NavigationGroupedPickerButton,
  NAVIGATION_GROUPED_FIELD_DISPLAY_CLASS,
  NAVIGATION_GROUPED_FIELD_INPUT_CLASS,
} from '../../../shared/platform-navigations/NavigationGroupedField';
import { NavigationTailwindColorPicker } from '../../../shared/platform-navigations/NavigationTailwindColorPicker';
import { TEXT_DEFAULT_CLASS, TEXT_SECONDARY_CLASS, TEXT_SUBTLE_CLASS } from '../../../shared/ui/neutralTones';

const NAVIGATION_ITEM_REGION_LABEL_KEYS: Record<NavigationItemRegion, string> = {
  side: 'navigations.item.region.side',
  'sidebar-footer': 'navigations.item.region.sidebarFooter',
  header: 'navigations.item.region.header',
};

const ACCESS_LIST_FIELDS = ['allowRoles', 'allowUsers', 'denyRoles', 'denyUsers'] as const;

/** Who may open the item: the mode, or the filled role and user lists. */
const accessText = (auth: NavigationManifestItem['auth'], t: TranslationFn): string => {
  const access = parsePlatformRouteBindingAuth(auth);
  const mode = resolveFunctionAccessMode(access);
  if (mode === 'public' || mode === 'authenticated') return t(`accessControl.mode.${mode}`);
  const lists = normalizeFunctionAccessControl(access);
  const filled = ACCESS_LIST_FIELDS
    .filter((field) => lists[field].length > 0)
    .map((field) => `${t(`accessControl.column.${field}`)}: ${lists[field].join(', ')}`);
  return filled.length > 0 ? filled.join(' · ') : t('accessControl.mode.specific');
};

type NavigationItemEditorPanelProps = {
  page: NavigationManifestEditorModel;
  groupIndex: number;
  itemPath: number[];
  item: NavigationManifestItem;
};

export const NavigationItemEditorPanel: React.FC<NavigationItemEditorPanelProps> = ({
  page,
  groupIndex,
  itemPath,
  item,
}) => {
  const t = useOptionalCultureT();
  const editorOptions = useNavigationEditorOptions(Boolean(page.editorId));
  const [componentPickerOpen, setComponentPickerOpen] = useState(false);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [draftAccess, setDraftAccess] = useState<FunctionAccessControl>(() => (
    parsePlatformRouteBindingAuth(item.auth)
  ));

  useEffect(() => {
    if (!accessModalOpen) {
      return;
    }
    setDraftAccess(parsePlatformRouteBindingAuth(item.auth));
  }, [accessModalOpen, item.auth]);

  const selectedComponent = findNavigationComponentOption(
    item.pageKey,
    editorOptions.componentOptions,
    editorOptions.designerDrafts,
  );
  const iconLabel = formatNavigationIconRefLabel(item.icon);
  const labelColor = resolveNavColor(item.labelColor, NAV_DEFAULT_LABEL_COLOR);
  const iconColor = resolveNavColor(item.iconColor, NAV_DEFAULT_ICON_COLOR);
  const isRedirectPortal = isNavigationRedirectPortal(
    item.portalSegment,
    editorOptions.portalOptions,
  );

  const updateItem = (patch: Partial<NavigationManifestItem>) => {
    page.updateDraftItem(groupIndex, itemPath, patch);
  };

  const handleCultureChange = (value: string) => {
    updateItem({ cultureId: navigationSelectValueToNullable(value) });
  };

  const handleRegionChange = (value: string) => {
    updateItem({
      region: value === 'side' ? undefined : value as NavigationItemRegion,
    });
  };

  const handlePortalChange = (value: string) => {
    const portalSegment = navigationSelectValueToNullable(value);
    const nextPatch: Partial<NavigationManifestItem> = { portalSegment };

    if (isNavigationRedirectPortal(portalSegment, editorOptions.portalOptions)) {
      nextPatch.pageKey = undefined;
      nextPatch.routePattern = undefined;
    } else if (item.pageKey?.trim() && editorOptions.runtimeConfig) {
      nextPatch.routePattern = resolveNavigationRoutePatternForPageKey(
        editorOptions.runtimeConfig,
        item.pageKey,
        portalSegment,
        editorOptions.designerDrafts,
      );
    }

    updateItem(nextPatch);
  };

  const handleComponentClear = () => {
    updateItem({ pageKey: undefined, routePattern: undefined });
  };

  const handleComponentSelect = (pageKey: string) => {
    if (!editorOptions.runtimeConfig) {
      updateItem({ pageKey });
      return;
    }

    updateItem({
      pageKey,
      routePattern: resolveNavigationRoutePatternForPageKey(
        editorOptions.runtimeConfig,
        pageKey,
        item.portalSegment,
        editorOptions.designerDrafts,
      ),
    });
  };

  return (
    <>
      <FormField label={t('navigations.item.label')}>
        <NavigationGroupedField
          leading={(
            <NavigationTailwindColorPicker
              value={labelColor}
              defaultColor={NAV_DEFAULT_LABEL_COLOR}
              ariaLabel={t('navigations.item.labelColor')}
              onChange={(nextValue) => updateItem({ labelColor: nextValue })}
            />
          )}
        >
          <UiInput
            size="sm"
            aiAssist={false}
            className={cn(
              NAVIGATION_GROUPED_FIELD_INPUT_CLASS,
              '!rounded-none !border-0 !bg-transparent !shadow-none',
            )}
            value={item.label ?? ''}
            placeholder={t('navigations.item.labelPlaceholder')}
            ariaLabel={t('navigations.item.label')}
            onChange={(event) => updateItem({ label: event.target.value })}
          />
        </NavigationGroupedField>
      </FormField>

      <FormField label={t('navigations.collapsedLabel')}>
        <UiInput
          size="sm"
          aiAssist={false}
          value={item.collapsedLabel ?? ''}
          placeholder={t('navigations.collapsedLabelPlaceholder')}
          ariaLabel={t('navigations.collapsedLabel')}
          onChange={(event) => updateItem({ collapsedLabel: event.target.value.trim() || undefined })}
        />
      </FormField>

      <FormField label={t('navigations.item.culture')}>
        <UiSelect
          size="sm"
          value={item.cultureId?.trim() || NAVIGATION_DEFAULT_OPTION_VALUE}
          onChange={(event) => handleCultureChange(event.target.value)}
        >
          <option value={NAVIGATION_DEFAULT_OPTION_VALUE}>{t('navigations.default')}</option>
          {editorOptions.cultureOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </UiSelect>
      </FormField>

      <FormField label={t('navigations.item.portal')}>
        <UiSelect
          size="sm"
          value={item.portalSegment?.trim() || NAVIGATION_DEFAULT_OPTION_VALUE}
          onChange={(event) => handlePortalChange(event.target.value)}
        >
          <option value={NAVIGATION_DEFAULT_OPTION_VALUE}>{t('navigations.default')}</option>
          {editorOptions.portalOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </UiSelect>
      </FormField>

      <FormField label={t('navigations.item.location')}>
        <UiSelect
          size="sm"
          value={item.region ?? 'side'}
          onChange={(event) => handleRegionChange(event.target.value)}
        >
          {NAVIGATION_ITEM_REGIONS.map((region) => (
            <option key={region} value={region}>{t(NAVIGATION_ITEM_REGION_LABEL_KEYS[region])}</option>
          ))}
        </UiSelect>
      </FormField>

      <FormField label={t('navigations.item.component')}>
        <NavigationGroupedField
          disabled={isRedirectPortal}
          trailing={!isRedirectPortal ? (
            <div className="flex items-stretch">
              {(selectedComponent || item.pageKey?.trim()) ? (
                <NavigationGroupedPickerButton
                  ariaLabel={t('navigations.item.clearComponent')}
                  onClick={handleComponentClear}
                >
                  <X className="h-3.5 w-3.5" />
                </NavigationGroupedPickerButton>
              ) : null}
              <NavigationGroupedPickerButton
                ariaLabel={t('navigations.componentPicker.title')}
                onClick={() => setComponentPickerOpen(true)}
              >
                <Search className="h-3.5 w-3.5" />
              </NavigationGroupedPickerButton>
            </div>
          ) : undefined}
        >
          <div
            className={cn(
              NAVIGATION_GROUPED_FIELD_DISPLAY_CLASS,
              isRedirectPortal && TEXT_SUBTLE_CLASS,
            )}
          >
            <span className="truncate">
              {isRedirectPortal
                ? t('navigations.redirectNoComponent')
                : selectedComponent
                  ? `${selectedComponent.title} (${selectedComponent.loaderRef})`
                  : item.pageKey?.trim() || t('navigations.notSelected')}
            </span>
          </div>
        </NavigationGroupedField>
      </FormField>

      <FormField label={t('navigations.item.icon')}>
        <NavigationGroupedField
          leading={(
            <NavigationTailwindColorPicker
              value={iconColor}
              defaultColor={NAV_DEFAULT_ICON_COLOR}
              ariaLabel={t('navigations.item.iconColor')}
              onChange={(nextValue) => updateItem({ iconColor: nextValue })}
            />
          )}
          trailing={(
            <NavigationGroupedPickerButton
              ariaLabel={t('navigations.item.pickIcon')}
              onClick={() => setIconPickerOpen(true)}
            >
              <Search className="h-3.5 w-3.5" />
            </NavigationGroupedPickerButton>
          )}
        >
          <div className={NAVIGATION_GROUPED_FIELD_DISPLAY_CLASS}>
            <NavigationIcon iconRef={item.icon} className={`h-4 w-4 shrink-0 ${TEXT_SECONDARY_CLASS}`} />
            <span className="truncate font-mono text-xs">
              {iconLabel}
            </span>
          </div>
        </NavigationGroupedField>
      </FormField>

      <FormField label={t('navigations.item.access')}>
        <NavigationGroupedField
          trailing={(
            <NavigationGroupedPickerButton
              ariaLabel={t('navigations.item.editAccess')}
              className={GRID_ACTION_ACCESS_CLASS}
              onClick={() => setAccessModalOpen(true)}
            >
              <AccessControlActionIcon />
            </NavigationGroupedPickerButton>
          )}
        >
          <div className={NAVIGATION_GROUPED_FIELD_DISPLAY_CLASS}>
            <span className={`truncate text-xs ${TEXT_DEFAULT_CLASS}`}>
              {item.auth
                ? accessText(item.auth, t)
                : t('navigations.item.accessDefault')}
            </span>
          </div>
        </NavigationGroupedField>
      </FormField>

      <div className="mt-2 pt-4">
        <AppButton
          intent="destructive-soft"
          size="sm"
          className="self-start"
          onClick={() => page.editorActions.removeItem(groupIndex, itemPath)}
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t('navigations.item.remove')}
        </AppButton>
      </div>

      <AccessControlModal
        open={accessModalOpen}
        titlePath={item.label?.trim() || t('navigations.nodeItem')}
        accessControl={draftAccess}
        onChange={setDraftAccess}
        onClose={() => setAccessModalOpen(false)}
        onSave={() => {
          updateItem({ auth: platformAuthFromAccessControl(draftAccess) });
          setAccessModalOpen(false);
        }}
      />

      <NavigationComponentPickerDialog
        open={componentPickerOpen && !isRedirectPortal}
        components={editorOptions.componentOptions}
        selectedPageKey={item.pageKey}
        onClose={() => setComponentPickerOpen(false)}
        onSelect={handleComponentSelect}
      />

      <NavigationIconPickerDialog
        open={iconPickerOpen}
        selectedIcon={item.icon}
        onClose={() => setIconPickerOpen(false)}
        onSelect={(icon) => updateItem({ icon })}
      />
    </>
  );
};
