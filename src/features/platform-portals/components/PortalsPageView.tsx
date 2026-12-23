import React, { useCallback, useMemo, useState } from 'react';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { Copy, LayoutGrid, Loader2, Lock, Plus, Save, Trash2, X } from 'lucide-react';
import { formatQueryError } from '../../../shared/api/client';
import { useBuilderAreaOpen } from '../../../shared/hooks/useBuilderAreaOpen';
import { useComponentDesignerDraftsQuery } from '../../../shared/api/queries/component-designer';
import type { DesignerVersionSummary } from '../../../shared/api/queries/component-designer';
import type {
  ExperienceManifestPortal,
} from '../../../shared/api/contracts/platform/experienceManifest';
import {
  portalUsesRedirectEntry,
  formatPortalUrlSegment,
  isBuiltInHomePortal,
  isBuiltInStudioPortal,
  isBuiltInComponentAlonePortal,
  isOperatorHiddenBuiltinPortal,
  validatePortalSegmentSlug,
} from '../../../shared/api/contracts/platform/experienceManifest';
import { STUDIO_PORTAL_SEGMENT, COMPONENT_ALONE_PORTAL_SEGMENT, HOME_SHELL_KEY, SITE_SHELL_LAYOUT_KEY } from '../../../shared/api/contracts/platform/mountConstants';
import {
  AppButton,
  AppTableGrid,
  CreateEditModalShell,
  FeatureToggleField,
  QueryErrorPanel,
  ToolbarActionGroupWithRefresh,
  ToolbarBuiltInFilter,
  ToolbarSearchInput,
  FormField,
  FormSection,
  UiInput,
  UiSelect,
  UiCheckboxChoiceList,
  UrlSegmentSlugInput,
  resolveFormFieldPairGridClass,
  FORM_THEME_INK_TITLE_CLASS,
  ListPageToolbarFrame,
  ListPageShell,
} from '../../../shared/ui';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  PAGE_TOOLBAR_SINGLE_ROW_CLASS,
} from '../../../shared/ui/surfaceClasses';
import { useCultureT } from '../../../core/culture/CultureContext';
import { columnCommonKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { createPortalGridColumns, portalRowActions, type ApplicationGridHandlers } from '../portalGridColumns';
import type { PortalsPageModel } from '../hooks/usePortalsPage';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { cn } from '../../../lib/utils';
import {
  buildCanonicalPortalLayoutDesignerHref,
  buildLayoutPickerItems,
  buildNotFoundPagePickerItems,
  formatPortalLayoutComponentPath,
  formatPortalLayoutDisplay,
  resolvePortalLayoutDesignerKey,
  toLayoutPickerKey,
} from '../../../shared/platform-portals/portalDesigner';
import { PortalAccessModal } from './PortalAccessModal';
import { PortalBrandFields, mergePortalBrand, normalizePortalBrandForSave } from './PortalBrandFields';
import { PortalAssistantFields, mergePortalAssistant } from './PortalAssistantFields';
import { withPortalBrandDefaults, type PortalBrand } from '../../../shared/api/contracts/platform/portalBrand';
import { resolveVerticalPortalDefaultWindowTitle } from '../../../app/platform/clientVerticalExtension';
import { PortalDeleteConfirmModal } from './PortalDeleteConfirmModal';
import {
  uploadPortalAssistantIcon,
  uploadPortalLogo,
  usePlatformCulturesQuery,
} from '../../../shared/api/queries/platform';
import {
  isCultureAllowedForPortal,
  normalizePortalAllowedCultures,
  normalizePortalDefaultCulture,
} from '../../../shared/api/contracts/platform/portalAllowedCultures';
import {
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

/** Select value for "use the app default"; never a culture id (those start with a letter). */
const APP_DEFAULT_CULTURE_OPTION = '_app-default';

/** Props of the navigations editor the page opens for one portal. */
export type PortalNavigationsModalRenderProps = {
  portal: ExperienceManifestPortal;
  onClose: () => void;
  onPortalUpdated?: () => void;
};

type PortalsPageViewProps = {
  page: PortalsPageModel;
  /**
   * Renders the navigations editor. It composes the platform-navigations feature, so
   * the widget layer supplies it (widgets/portal-navigations); without it the
   * Navigations action opens nothing.
   */
  renderNavigationsModal?: (props: PortalNavigationsModalRenderProps) => React.ReactNode;
};

const APPLICATION_FORM_CONTROL_CLASS = 'min-w-0 w-full !h-8 !min-h-8';
const APPLICATION_FORM_STATIC_CONTROL_CLASS =
  cn('flex h-8 w-full items-center rounded-md border border-indigo-100 px-3 text-sm', SURFACE_BG_CLASS, TEXT_DEFAULT_CLASS);

const MODAL_MUTATION_OPTIONS = { suppressFormError: true } as const;

function suggestDuplicateDefaults(
  source: ExperienceManifestPortal,
  usedSegments: string[],
  copySuffix: string,
): { segment: string; name: string } {
  const baseSegment = `${source.segment.trim()}-copy`;
  let segment = baseSegment;
  let counter = 2;
  while (usedSegments.includes(segment)) {
    segment = `${baseSegment}-${counter}`;
    counter += 1;
  }

  return {
    segment,
    name: `${source.name.trim()} ${copySuffix}`,
  };
}

export const PortalsPageView: React.FC<PortalsPageViewProps> = ({ page, renderNavigationsModal }) => {
  const t = useCultureT();
  const culturesQuery = usePlatformCulturesQuery();
  const componentDraftsQuery = useComponentDesignerDraftsQuery();
  const loadError = page.manifestQuery.isError ? page.manifestQuery.error : null;
  const [modal, setModal] = useState<{
    mode: 'create' | 'edit';
    segment?: string;
    form: ExperienceManifestPortal;
  } | null>(null);
  const [deleteSegment, setDeleteSegment] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<ExperienceManifestPortal | null>(null);
  const [duplicateSegmentInput, setDuplicateSegmentInput] = useState('');
  const [duplicateNameInput, setDuplicateNameInput] = useState('');
  const [portalFormError, setPortalFormError] = useState<string | null>(null);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const [accessTarget, setAccessTarget] = useState<ExperienceManifestPortal | null>(null);
  const [navigationsTarget, setNavigationsTarget] = useState<ExperienceManifestPortal | null>(null);
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [pendingAssistantIconFile, setPendingAssistantIconFile] = useState<File | null>(null);

  const cultureOptions = culturesQuery.data?.enabledCulturePackIds ?? ['us'];
  /** Every known culture pack id: a portal segment may not reuse one (#126). */
  const knownCultureIds = culturesQuery.data?.packs.map((pack) => pack.id) ?? cultureOptions;
  const cultureId = page.manifestQuery.data?.cultureId ?? cultureOptions[0] ?? 'us';
  const designerDrafts = (componentDraftsQuery.data ?? []) as DesignerVersionSummary[];

  const clientComponentsOpen = useBuilderAreaOpen('clientComponents');
  const resolveEditLayoutHref = useCallback(
    (row: ExperienceManifestPortal) => buildCanonicalPortalLayoutDesignerHref(
      cultureId,
      row,
      designerDrafts,
    ),
    [cultureId, designerDrafts],
  );

  const resolveRowIndex = useCallback(
    (row: ExperienceManifestPortal) => page.portals.indexOf(row),
    [page.portals],
  );

  const resolvePortalBrandForForm = useCallback((row: ExperienceManifestPortal): PortalBrand => {
    const base = withPortalBrandDefaults(row.brand);
    const verticalWindowTitle = resolveVerticalPortalDefaultWindowTitle(row.segment, row.shellKey);
    if (verticalWindowTitle && !row.brand?.windowTitle?.trim() && !base.windowTitle?.trim()) {
      return { ...base, windowTitle: verticalWindowTitle };
    }
    return base;
  }, []);

  const gridHandlers = useMemo((): ApplicationGridHandlers => ({
    resolveRowIndex,
    onEdit: (_index, row) => {
      setModal({
        mode: 'edit',
        segment: row.segment,
        form: {
          ...structuredClone(row),
          shellKey: toLayoutPickerKey(row.shellKey) || row.shellKey,
          brand: resolvePortalBrandForForm(row),
        },
      });
      setPendingLogoFile(null);
      setPendingAssistantIconFile(null);
    },
    resolveEditLayoutHref: clientComponentsOpen ? resolveEditLayoutHref : null,
    onAccess: (_index, application) => {
      setAccessTarget(application);
    },
    onNavigations: (_index, application) => {
      setNavigationsTarget(structuredClone(application));
    },
    onDuplicate: (_index, row) => {
      setDuplicateError(null);
      if (isBuiltInStudioPortal(row) || isBuiltInComponentAlonePortal(row)) {
        setDuplicateSegmentInput('');
        setDuplicateNameInput('');
      } else {
        const defaults = suggestDuplicateDefaults(
          row,
          page.portals.map((application) => application.segment),
          t('portals.copySuffix'),
        );
        setDuplicateSegmentInput(defaults.segment);
        setDuplicateNameInput(defaults.name);
      }
      setDuplicateTarget(row);
    },
    onDelete: (_index, row) => {
      setDeleteError(null);
      setDeleteSegment(row.segment);
    },
  }), [clientComponentsOpen, page, resolveEditLayoutHref, resolveRowIndex, t]);

  const columns = useMemo(() => createPortalGridColumns(gridHandlers, t), [gridHandlers, t]);

  const getCardRowActions = useCallback(
    (row: unknown) => portalRowActions(row as ExperienceManifestPortal, gridHandlers, t),
    [gridHandlers, t],
  );

  const redirectTargetOptions = page.shellPortals.filter(
    (portal) => portal.enabled && portal.segment !== modal?.form.segment,
  );

  const isHomeForm = modal ? isBuiltInHomePortal(modal.form) : false;
  const isStudioForm = modal ? isBuiltInStudioPortal(modal.form) : false;
  const isComponentAloneForm = modal ? isBuiltInComponentAlonePortal(modal.form) : false;
  const isSystemProtected = Boolean(
    modal && modal.mode === 'edit' && isOperatorHiddenBuiltinPortal(modal.form),
  );
  const isRedirectActive = modal ? Boolean(modal.form.redirectToSegment?.trim()) : false;
  const formFieldsLocked = isSystemProtected || !modal?.form.enabled;
  const bodyFieldsLocked = formFieldsLocked || isRedirectActive;
  const cultureFieldLocked = formFieldsLocked || !isRedirectActive;
  const segmentFieldLocked = formFieldsLocked || isRedirectActive || isHomeForm;

  const redirectSelectValue = modal?.form.redirectToSegment?.trim() || 'none';

  const layoutPickerItems = useMemo(
    () => buildLayoutPickerItems(designerDrafts, modal?.form.shellKey),
    [designerDrafts, modal?.form.shellKey],
  );

  const notFoundPagePickerItems = useMemo(
    () => buildNotFoundPagePickerItems(designerDrafts),
    [designerDrafts],
  );

  const notFoundSelectValue = modal?.form.notFoundPageRef?.trim() || 'none';

  const updateRedirectTarget = (value: string) => {
    setModal((current) => {
      if (!current) return current;
      const isRedirect = value !== 'none' && value.trim() !== '';
      const currentLayoutKey = current.form.shellKey.trim();
      const nextShellKey = !isRedirect
        && isBuiltInHomePortal(current.form)
        && (!currentLayoutKey || currentLayoutKey === HOME_SHELL_KEY)
        ? SITE_SHELL_LAYOUT_KEY
        : current.form.shellKey;
      return {
        ...current,
        form: {
          ...current.form,
          entryMode: isRedirect ? 'redirect' : 'shell',
          redirectToSegment: isRedirect ? value : null,
          redirectToCulture: isRedirect
            ? (current.form.redirectToCulture?.trim() || cultureOptions[0] || 'us')
            : null,
          notFoundPageRef: isRedirect ? null : current.form.notFoundPageRef,
          brand: isRedirect ? null : current.form.brand,
          allowedCultures: isRedirect ? null : current.form.allowedCultures,
          defaultCulture: isRedirect ? null : current.form.defaultCulture,
          shellKey: nextShellKey,
        },
      };
    });
  };

  const submitDuplicateApplication = async () => {
    if (!duplicateTarget) return;

    const segmentError = validatePortalSegmentSlug(duplicateSegmentInput, knownCultureIds);
    if (segmentError) {
      setDuplicateError(segmentError);
      return;
    }

    const segment = duplicateSegmentInput.trim();
    const name = duplicateNameInput.trim();
    if (!name) {
      setDuplicateError(t('portals.displayNameRequired'));
      return;
    }

    if (page.portals.some((application) => application.segment === segment)) {
      setDuplicateError(t('portals.segmentAlreadyUsed').replace('{segment}', segment));
      return;
    }

    try {
      await page.duplicatePortal(
        duplicateTarget.segment,
        { segment, name },
        MODAL_MUTATION_OPTIONS,
      );
      setDuplicateTarget(null);
      setDuplicateSegmentInput('');
      setDuplicateNameInput('');
      setDuplicateError(null);
    } catch (caught) {
      setDuplicateError(formatDeleteErrorMessage(caught, t, 'portals.duplicateFailed'));
    }
  };

  const closePortalModal = () => {
    setModal(null);
    setPendingLogoFile(null);
    setPendingAssistantIconFile(null);
    setPortalFormError(null);
  };

  const submitApplication = async () => {
    if (!modal || isSystemProtected || page.isSaving) return;
    setPortalFormError(null);

    const segment = modal.form.segment.trim();
    const name = modal.form.name.trim();

    if (!isBuiltInStudioPortal(modal.form) && !isBuiltInHomePortal(modal.form) && !isBuiltInComponentAlonePortal(modal.form)) {
      const segmentError = validatePortalSegmentSlug(
        segment,
        modal.mode === 'create' ? knownCultureIds : [],
      );
      if (segmentError) {
        setPortalFormError(segmentError);
        return;
      }
    }
    if (!name) {
      setPortalFormError(t('portals.nameRequired'));
      return;
    }

    if (isRedirectActive) {
      if (!modal.form.redirectToSegment?.trim()) {
        setPortalFormError(t('portals.redirectTargetApplicationRequired'));
        return;
      }
      if (!modal.form.redirectToCulture?.trim()) {
        setPortalFormError(t('portals.redirectTargetCultureRequired'));
        return;
      }
    } else {
      const layoutKey = modal.form.shellKey.trim() || segment;
      if (!layoutKey) {
        setPortalFormError(t('portals.layoutRequired'));
        return;
      }
    }

    const duplicate = page.portals.find(
      (application, index) => application.segment === segment && application.segment !== modal.segment,
    );
    if (duplicate) {
      setPortalFormError(t('portals.segmentAlreadyUsed').replace('{segment}', segment));
      return;
    }

    const nextBrand = normalizePortalBrandForSave(modal.form.brand, isRedirectActive);

    let nextApplication: ExperienceManifestPortal = isRedirectActive
      ? {
        ...modal.form,
        segment: isBuiltInHomePortal(modal.form) ? modal.form.segment : segment,
        name,
        entryMode: 'redirect',
        redirectToSegment: modal.form.redirectToSegment?.trim() || null,
        redirectToCulture: modal.form.redirectToCulture?.trim() || null,
        notFoundPageRef: null,
        brand: null,
        allowedCultures: null,
        defaultCulture: null,
        shellKey: modal.form.shellKey,
        pages: [],
        auth: null,
        navigationRef: undefined,
        designPackId: undefined,
      }
      : {
        ...modal.form,
        segment: isBuiltInStudioPortal(modal.form)
          ? STUDIO_PORTAL_SEGMENT
          : isBuiltInComponentAlonePortal(modal.form)
            ? COMPONENT_ALONE_PORTAL_SEGMENT
            : segment,
        name,
        shellKey: isBuiltInStudioPortal(modal.form) || isBuiltInComponentAlonePortal(modal.form)
          ? modal.form.shellKey
          : (toLayoutPickerKey(modal.form.shellKey) || modal.form.shellKey.trim() || segment),
        entryMode: 'shell',
        redirectToSegment: null,
        redirectToCulture: null,
        notFoundPageRef: modal.form.notFoundPageRef?.trim() || null,
        brand: nextBrand,
        allowedCultures: normalizePortalAllowedCultures(modal.form.allowedCultures),
        defaultCulture: normalizePortalDefaultCulture(modal.form.defaultCulture),
      };

    try {
      if (modal.mode === 'create') {
        await page.savePortal('create', nextApplication, modal.segment, MODAL_MUTATION_OPTIONS);
      }

      if (pendingLogoFile && !isRedirectActive) {
        try {
          const logoUrl = await uploadPortalLogo(nextApplication.segment, pendingLogoFile);
          nextApplication = {
            ...nextApplication,
            brand: mergePortalBrand(nextApplication.brand, { logoUrl }),
          };
        } catch (caught) {
          setModal({
            mode: 'edit',
            segment: nextApplication.segment,
            form: nextApplication,
          });
          setPortalFormError(formatDeleteErrorMessage(caught, t, 'portals.logoUploadFailed'));
          return;
        }
      }

      if (pendingAssistantIconFile && !isRedirectActive) {
        try {
          const iconUrl = await uploadPortalAssistantIcon(nextApplication.segment, pendingAssistantIconFile);
          nextApplication = {
            ...nextApplication,
            brand: mergePortalAssistant(nextApplication.brand, { iconUrl }),
          };
        } catch (caught) {
          setModal({
            mode: 'edit',
            segment: nextApplication.segment,
            form: nextApplication,
          });
          setPortalFormError(formatDeleteErrorMessage(caught, t, 'portals.assistantIconUploadFailed'));
          return;
        }
      }

      if (modal.mode !== 'create' || pendingLogoFile || pendingAssistantIconFile) {
        await page.savePortal(
          'update',
          nextApplication,
          nextApplication.segment,
          MODAL_MUTATION_OPTIONS,
        );
      }

      closePortalModal();
    } catch (caught) {
      setPortalFormError(formatDeleteErrorMessage(caught, t, 'portals.saveFailed'));
    }
  };

  return (
    <ListPageShell>
      <ListPageToolbarFrame>

        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <ToolbarSearchInput
            value={page.query}
            onChange={page.setQuery}
            placeholder={t('portals.searchPlaceholder')}
            ariaLabel={t('grid.search')}
          />
          <ToolbarBuiltInFilter
            value={page.builtInFilter}
            onChange={page.setBuiltInFilter}
          />
        </div>

        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh
            onRefresh={() => { void page.retryLoad(); }}
            isRefreshing={page.manifestQuery.isFetching && !page.manifestQuery.isLoading}
            actions={[
              {
                id: 'add-portal',
                label: t('portals.addPortal'),
                icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'create',
                priority: 'always',
                onClick: () => {
                  setPendingLogoFile(null);
                  setPendingAssistantIconFile(null);
                  setModal({ mode: 'create', form: page.createEmptyPortal() });
                },
              },
            ]}
          />
        </div>
      </ListPageToolbarFrame>

      <AppTableGrid
        presentation="auto"
        persistListKey={APP_LIST_PREFERENCE_KEYS.platformPortals}
        columns={columns}
        getCardRowActions={getCardRowActions}
        rows={page.displayPortals}
        getRowKey={(row) => row.segment}
        isLoading={page.manifestQuery.isLoading}
        loadingMessage={t('portals.loading')}
        errorContent={
          loadError ? (
            <QueryErrorPanel
              message={t('portals.loadFailed')}
              detail={formatQueryError(loadError, t('portals.loadFailedDetail'))}
              onRetry={() => { void page.retryLoad(); }}
            />
          ) : undefined
        }
        isEmpty={!page.manifestQuery.isLoading && page.displayPortals.length === 0}
        emptyMessage={page.query.trim() ? t('portals.noResults') : t('portals.empty')}
        compact={{ tablet: { cardsPerRow: 2 } }}
      />

      {modal ? (
        <CreateEditModalShell
          ariaLabel={t(modal.mode === 'create' ? 'portals.addPortal' : 'portals.editPortal')}
          title={(
            <span className="flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              {t(modal.mode === 'create' ? 'portals.addPortal' : 'portals.editPortal')}
            </span>
          )}
          size="3xl"
          onClose={page.isSaving ? () => undefined : closePortalModal}
          closeOnEscape={false}
          footerClassName="!mt-0"
          footer={isSystemProtected ? undefined : (
            <>
              <AppButton intent="cancel" size="sm" disabled={page.isSaving} onClick={closePortalModal}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton
                intent="primary"
                size="sm"
                disabled={page.isSaving}
                onClick={() => { void submitApplication(); }}
              >
                {page.isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                {page.isSaving ? t('actions.saving') : t('actions.save')}
              </AppButton>
            </>
          )}
        >
          <div className="flex flex-col gap-3">
            {portalFormError ? (
              <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{portalFormError}</bdi></p>
            ) : null}
            <fieldset
              disabled={isSystemProtected}
              className="m-0 min-w-0 border-0 p-0"
            >
              <div className="-mx-[15px] -mt-[15px] -mb-[15px] flex flex-col">
              {modal.mode === 'edit' ? (
                <section className="flex items-center justify-between gap-3 border-b border-[color:var(--app-accent-border)] bg-[color-mix(in_srgb,var(--app-accent-wash)_48%,var(--color-white))] px-[15px] py-3">
                  <FeatureToggleField
                    id="portal-enabled"
                    className={isSystemProtected ? 'min-w-0 opacity-60' : 'min-w-0'}
                    checked={modal.form.enabled}
                    disabled={page.isSaving || isSystemProtected}
                    onChange={(checked) => setModal((current) => (
                      current ? { ...current, form: { ...current.form, enabled: checked } } : current
                    ))}
                    title={t(columnCommonKey('enabled'))}
                    titleClassName={FORM_THEME_INK_TITLE_CLASS.accent}
                  />
                  {isSystemProtected ? (
                    <p className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-amber-800">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('portals.systemProtected')}
                    </p>
                  ) : null}
                </section>
              ) : null}

              <div className={`flex flex-col gap-1 px-[15px] py-4 ${formFieldsLocked ? 'opacity-60' : ''}`}>
                <FormSection title={t('portals.basicsSection')}>
                  <div className={resolveFormFieldPairGridClass(true)}>
                    <FormField label={t('portals.urlSegment')} className={segmentFieldLocked ? 'opacity-60' : undefined}>
                      {isHomeForm ? (
                        <div className={APPLICATION_FORM_STATIC_CONTROL_CLASS}>
                          <code className="text-xs text-indigo-700">/</code>
                          <span className={cn('ms-2 text-xs', TEXT_MUTED_CLASS)}>{modal.form.name}</span>
                        </div>
                      ) : isStudioForm && modal.mode === 'edit' ? (
                        <div className={APPLICATION_FORM_STATIC_CONTROL_CLASS}>
                          <code className="text-xs text-indigo-700">/studio</code>
                          <span className={cn('ms-2 text-xs', TEXT_MUTED_CLASS)}>{t('portals.builtinStudio')}</span>
                        </div>
                      ) : isComponentAloneForm && modal.mode === 'edit' ? (
                        <div className={APPLICATION_FORM_STATIC_CONTROL_CLASS}>
                          <code className="text-xs text-indigo-700">/component-alone</code>
                          <span className={cn('ms-2 text-xs', TEXT_MUTED_CLASS)}>{t('portals.builtinComponentAlone')}</span>
                        </div>
                      ) : (
                        <UrlSegmentSlugInput
                          size="sm"
                          className={APPLICATION_FORM_CONTROL_CLASS}
                          value={modal.form.segment}
                          onChange={(nextSegment) => setModal((current) => (
                            current ? { ...current, form: { ...current.form, segment: nextSegment } } : current
                          ))}
                          ariaLabel={t('portals.applicationUrlSegmentAria')}
                          placeholder={t('portals.urlSegmentPlaceholder')}
                          disabled={segmentFieldLocked}
                          helperText=""
                        />
                      )}
                    </FormField>

                    <FormField label={t('portals.displayName')}>
                      <UiInput
                        size="sm"
                        className={APPLICATION_FORM_CONTROL_CLASS}
                        value={modal.form.name}
                        onChange={(event) => setModal((current) => (
                          current ? { ...current, form: { ...current.form, name: event.target.value } } : current
                        ))}
                        ariaLabel={t('portals.applicationNameAria')}
                        disabled={formFieldsLocked}
                        autoDir
                      />
                    </FormField>
                  </div>
                </FormSection>

                <PortalBrandFields
                  brand={modal.form.brand}
                  disabled={bodyFieldsLocked}
                  labels={{
                    section: t('portals.brandSection'),
                    helper: t('portals.brandHelper'),
                    logo: t('portals.logo'),
                    logoAria: t('portals.logoAria'),
                    logoEmpty: t('portals.logoEmpty'),
                    logoHint: t('portals.logoHint'),
                    title: t('portals.brandTitle'),
                    titleAria: t('portals.brandTitleAria'),
                    titlePlaceholder: t('portals.brandTitlePlaceholder'),
                    titleHint: t('portals.brandTitleHint'),
                    windowTitle: t('portals.brandWindowTitle'),
                    windowTitleAria: t('portals.brandWindowTitleAria'),
                    windowTitlePlaceholder: t('portals.brandWindowTitlePlaceholder'),
                    windowTitleHint: t('portals.brandWindowTitleHint'),
                    aboutTitle: t('portals.aboutTitle'),
                    aboutTitleAria: t('portals.aboutTitleAria'),
                    aboutTitlePlaceholder: t('portals.aboutTitlePlaceholder'),
                    aboutTitleHint: t('portals.aboutTitleHint'),
                    aboutBody: t('portals.aboutBody'),
                    aboutBodyAria: t('portals.aboutBodyAria'),
                    aboutBodyPlaceholder: t('portals.aboutBodyPlaceholder'),
                    aboutBodyHint: t('portals.aboutBodyHint'),
                  }}
                  onBrandChange={(brand) => setModal((current) => (
                    current ? { ...current, form: { ...current.form, brand } } : current
                  ))}
                  onLogoFile={setPendingLogoFile}
                />

                <PortalAssistantFields
                  brand={modal.form.brand}
                  disabled={bodyFieldsLocked}
                  labels={{
                    section: t('portals.assistantSection'),
                    helper: t('portals.assistantHelper'),
                    enabled: t('portals.assistantEnabled'),
                    icon: t('portals.assistantIcon'),
                    iconAria: t('portals.assistantIconAria'),
                    iconEmpty: t('portals.assistantIconEmpty'),
                    iconHint: t('portals.assistantIconHint'),
                    name: t('portals.assistantName'),
                    nameAria: t('portals.assistantNameAria'),
                    namePlaceholder: t('portals.assistantNamePlaceholder'),
                    nameHint: t('portals.assistantNameHint'),
                  }}
                  onBrandChange={(brand) => setModal((current) => (
                    current ? { ...current, form: { ...current.form, brand } } : current
                  ))}
                  onIconFile={setPendingAssistantIconFile}
                />

                <FormSection
                  title={t('portals.redirectSection')}
                  hint={t('portals.redirectHelper')}
                  divided
                >
                  <div className={resolveFormFieldPairGridClass(true)}>
                    <FormField label={t('portals.redirectToApplication')}>
                      <UiSelect
                        size="sm"
                        className={APPLICATION_FORM_CONTROL_CLASS}
                        ariaLabel={t('portals.redirectTargetApplicationAria')}
                        value={redirectSelectValue}
                        disabled={formFieldsLocked}
                        onChange={(event) => updateRedirectTarget(event.target.value)}
                      >
                        <option value="none">{t('portals.redirectNoneOption')}</option>
                        {redirectTargetOptions.map((application) => (
                          <option key={application.segment} value={application.segment}>
                            {application.name} ({formatPortalUrlSegment(application.segment)})
                          </option>
                        ))}
                      </UiSelect>
                    </FormField>

                    <FormField
                      label={t('portals.redirectTargetCulture')}
                      className={cultureFieldLocked ? 'opacity-60' : undefined}
                    >
                      <UiSelect
                        size="sm"
                        className={APPLICATION_FORM_CONTROL_CLASS}
                        ariaLabel={t('portals.redirectTargetCultureAria')}
                        value={modal.form.redirectToCulture ?? ''}
                        disabled={cultureFieldLocked}
                        onChange={(event) => setModal((current) => (
                          current ? {
                            ...current,
                            form: { ...current.form, redirectToCulture: event.target.value },
                          } : current
                        ))}
                      >
                        <option value="">{t('portals.selectCulture')}</option>
                        {cultureOptions.map((cultureId) => (
                          <option key={cultureId} value={cultureId}>{cultureId}</option>
                        ))}
                      </UiSelect>
                    </FormField>
                  </div>
                </FormSection>

                <FormSection
                  title={t(columnCommonKey('layout'))}
                  hint={t('portals.layoutHelper')}
                  divided
                  className={bodyFieldsLocked ? 'opacity-60' : undefined}
                >
                  <div className={resolveFormFieldPairGridClass(true)}>
                    <FormField label={t(columnCommonKey('layout'))}>
                      {isStudioForm && modal.mode === 'edit' ? (
                        <div className={APPLICATION_FORM_STATIC_CONTROL_CLASS}>
                          <code className="font-mono text-xs text-indigo-700">
                            {formatPortalLayoutDisplay(modal.form)}
                          </code>
                          <span className={cn('ms-2 text-xs', TEXT_MUTED_CLASS)}>{t('portals.builtinAdminLayout')}</span>
                        </div>
                      ) : isComponentAloneForm && modal.mode === 'edit' ? (
                        <div className={APPLICATION_FORM_STATIC_CONTROL_CLASS}>
                          <code className="font-mono text-xs text-indigo-700">
                            {formatPortalLayoutDisplay(modal.form)}
                          </code>
                          <span className={cn('ms-2 text-xs', TEXT_MUTED_CLASS)}>{t('portals.builtinComponentAloneLayout')}</span>
                        </div>
                      ) : (
                        <div className="min-w-0 w-full">
                          <UiSelect
                            size="sm"
                            className={APPLICATION_FORM_CONTROL_CLASS}
                            ariaLabel={t('portals.layoutAria')}
                            value={toLayoutPickerKey(modal.form.shellKey)}
                            disabled={bodyFieldsLocked}
                            onChange={(event) => setModal((current) => (
                              current ? { ...current, form: { ...current.form, shellKey: event.target.value } } : current
                            ))}
                          >
                            <option value="">{t('portals.selectLayout')}</option>
                            {layoutPickerItems.map((item) => (
                              <option key={item.id} value={item.layoutKey}>
                                {item.componentPath}
                              </option>
                            ))}
                          </UiSelect>
                          <p className={cn('mt-[2px] ps-[4px] font-mono text-xs', TEXT_MUTED_CLASS)}>
                            {formatPortalLayoutComponentPath(resolvePortalLayoutDesignerKey(modal.form))}
                          </p>
                        </div>
                      )}
                    </FormField>

                    <FormField label={t('portals.notFoundPage')} hint={t('portals.notFoundPageHelper')}>
                      <UiSelect
                        size="sm"
                        className={APPLICATION_FORM_CONTROL_CLASS}
                        ariaLabel={t('portals.notFoundPageAria')}
                        value={notFoundSelectValue}
                        disabled={bodyFieldsLocked}
                        onChange={(event) => setModal((current) => {
                          if (!current) return current;
                          const next = event.target.value;
                          return {
                            ...current,
                            form: {
                              ...current.form,
                              notFoundPageRef: next === 'none' ? null : next,
                            },
                          };
                        })}
                      >
                        <option value="none">{t('portals.notFoundPageNone')}</option>
                        {notFoundSelectValue !== 'none'
                          && !notFoundPagePickerItems.some((item) => item.componentPath === notFoundSelectValue)
                          ? (
                            <option value={notFoundSelectValue}>{notFoundSelectValue}</option>
                          )
                          : null}
                        {notFoundPagePickerItems.map((item) => (
                          <option key={item.id} value={item.componentPath}>
                            {item.label}
                          </option>
                        ))}
                      </UiSelect>
                    </FormField>
                  </div>
                </FormSection>

                <FormSection
                  title={t('portals.allowedCulturesSection')}
                  hint={t('portals.allowedCulturesHelper')}
                  divided
                  className={bodyFieldsLocked ? 'opacity-60' : undefined}
                >
                  <UiCheckboxChoiceList
                    idPrefix="portal-allowed-culture"
                    orientation="horizontal"
                    disabled={bodyFieldsLocked}
                    options={cultureOptions.map((optionCultureId) => ({
                      id: optionCultureId,
                      label: optionCultureId,
                      checked: (modal.form.allowedCultures ?? []).includes(optionCultureId),
                      onChange: (checked: boolean) => setModal((current) => {
                        if (!current) return current;
                        const selected = new Set(current.form.allowedCultures ?? []);
                        if (checked) {
                          selected.add(optionCultureId);
                        } else {
                          selected.delete(optionCultureId);
                        }
                        const nextAllowed = normalizePortalAllowedCultures([...selected]);
                        const keepDefault = current.form.defaultCulture
                          && isCultureAllowedForPortal(nextAllowed, current.form.defaultCulture);
                        return {
                          ...current,
                          form: {
                            ...current.form,
                            allowedCultures: nextAllowed,
                            defaultCulture: keepDefault ? current.form.defaultCulture : null,
                          },
                        };
                      }),
                    }))}
                  />
                  <FormField
                    label={t('portals.defaultCulture')}
                    hint={t('portals.defaultCultureHelper')}
                  >
                    <UiSelect
                      size="sm"
                      className={APPLICATION_FORM_CONTROL_CLASS}
                      ariaLabel={t('portals.defaultCultureAria')}
                      value={modal.form.defaultCulture || APP_DEFAULT_CULTURE_OPTION}
                      disabled={bodyFieldsLocked}
                      onChange={(event) => setModal((current) => (
                        current ? {
                          ...current,
                          form: {
                            ...current.form,
                            defaultCulture: event.target.value === APP_DEFAULT_CULTURE_OPTION
                              ? null
                              : normalizePortalDefaultCulture(event.target.value),
                          },
                        } : current
                      ))}
                    >
                      <option value={APP_DEFAULT_CULTURE_OPTION}>{t('portals.defaultCultureAppDefault')}</option>
                      {cultureOptions
                        .filter((optionCultureId) => isCultureAllowedForPortal(
                          modal.form.allowedCultures,
                          optionCultureId,
                        ))
                        .map((optionCultureId) => (
                          <option key={optionCultureId} value={optionCultureId}>{optionCultureId}</option>
                        ))}
                    </UiSelect>
                  </FormField>
                </FormSection>
              </div>
            </div>
            </fieldset>
          </div>
        </CreateEditModalShell>
      ) : null}

      {navigationsTarget && renderNavigationsModal
        ? renderNavigationsModal({
            portal: navigationsTarget,
            onClose: () => {
              setNavigationsTarget(null);
              void page.retryLoad();
            },
            onPortalUpdated: () => { void page.retryLoad(); },
          })
        : null}

      {accessTarget && !portalUsesRedirectEntry(accessTarget) ? (
        <PortalAccessModal
          open
          portal={accessTarget}
          isSaving={page.isSaving}
          onClose={() => setAccessTarget(null)}
          onSave={async (auth) => {
            await page.savePortal('update', {
              ...accessTarget,
              auth,
            }, accessTarget.segment, MODAL_MUTATION_OPTIONS);
            setAccessTarget(null);
          }}
        />
      ) : null}

      {duplicateTarget ? (
        <CreateEditModalShell
          ariaLabel={t('actions.duplicateApplication')}
          title={(
            <span className="flex items-center gap-2">
              <Copy className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              {t('actions.duplicateApplication')}
            </span>
          )}
          size="sm"
          onClose={() => { if (!page.isSaving) setDuplicateTarget(null); }}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" disabled={page.isSaving} onClick={() => setDuplicateTarget(null)}>
                <X className="h-3.5 w-3.5" />
                {t('actions.cancel')}
              </AppButton>
              <AppButton
                intent="primary"
                size="sm"
                disabled={page.isSaving}
                onClick={() => { void submitDuplicateApplication(); }}
              >
                {page.isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}
                {page.isSaving ? t('portals.duplicating') : t('portals.duplicateAction')}
              </AppButton>
            </>
          )}
        >
          <div>
            {duplicateError ? (
              <p role="alert" className="mb-3 text-xs font-semibold text-rose-600"><bdi>{duplicateError}</bdi></p>
            ) : null}
            <FormSection title={t('portals.basicsSection')}>
            <div className={resolveFormFieldPairGridClass(true)}>
              <FormField label={t('portals.urlSegment')}>
                <UrlSegmentSlugInput
                  size="sm"
                  value={duplicateSegmentInput}
                  onChange={(nextSegment) => {
                    setDuplicateError(null);
                    setDuplicateSegmentInput(nextSegment);
                  }}
                  ariaLabel={t('portals.duplicateUrlSegmentAria')}
                  placeholder={t('portals.duplicateUrlSegmentPlaceholder')}
                />
              </FormField>
              <FormField label={t('portals.displayName')}>
                <UiInput
                  size="sm"
                  className={APPLICATION_FORM_CONTROL_CLASS}
                  value={duplicateNameInput}
                  onChange={(event) => {
                    setDuplicateError(null);
                    setDuplicateNameInput(event.target.value);
                  }}
                  ariaLabel={t('portals.duplicateDisplayNameAria')}
                  placeholder={t('portals.duplicateDisplayNamePlaceholder')}
                  autoDir
                />
              </FormField>
            </div>
            </FormSection>
          </div>
        </CreateEditModalShell>
      ) : null}

      {deleteSegment ? (
        <PortalDeleteConfirmModal
          segment={deleteSegment}
          deleteError={deleteError}
          isDeleting={page.isSaving}
          onClose={() => {
            setDeleteSegment(null);
            setDeleteError(null);
          }}
          onConfirm={() => {
            setDeleteError(null);
            void page.removePortal(deleteSegment, MODAL_MUTATION_OPTIONS)
              .then(() => {
                setDeleteSegment(null);
                setDeleteError(null);
              })
              .catch((caught) => {
                setDeleteError(formatDeleteErrorMessage(caught, t));
              });
          }}
        />
      ) : null}
    </ListPageShell>
  );
};

