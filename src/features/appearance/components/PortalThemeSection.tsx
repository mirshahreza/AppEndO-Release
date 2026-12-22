import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Save } from 'lucide-react';
import { AccentColorPicker } from '../../../components/AccentColorPicker';
import { AppRouteLoading } from '../../../components/AppRouteLoading';
import { useOptionalCulture } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { setColorModePreview, useResolvedColorMode, type ResolvedColorMode } from '../../../shared/theme/colorMode';
import { DEFAULT_ACCENT_HEX } from '../../../shared/theme/accentColorUtils';
import {
  AppButton,
  BORDER_DEFAULT_CLASS,
  FormField,
  QueryErrorPanel,
  SectionEmptyState,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  UiSegmentedControl,
  UiSelect,
} from '../../../shared/ui';
import type { AppearancePageModel } from '../hooks/useAppearancePage';
import { appearanceLabel } from '../lib/appearanceCulture';
import { ThemeTokenEditor } from './ThemeTokenEditor';

const CARD_CLASS = `rounded-lg border ${BORDER_DEFAULT_CLASS} ${SURFACE_BG_CLASS} p-3`;
const CARD_TITLE_CLASS = `text-xs font-semibold uppercase tracking-wider ${TEXT_DEFAULT_CLASS}`;

/**
 * Admin-only portal theme editor (#116 step 5c-2): the Studio default accent, then one portal's
 * brand accent and colors with live contrast checks. The Studio chrome previews the draft.
 */
export const PortalThemeSection: React.FC<{ page: AppearancePageModel }> = ({ page }) => {
  const t = useOptionalCulture()?.t;
  const label = (suffix: string, fallback: string) => appearanceLabel(t, `portalTheme.${suffix}`, fallback);
  const { setEditingPortalTheme } = page;
  const previewMode = useResolvedColorMode();
  const colorModes: Array<{ id: ResolvedColorMode; label: string }> = [
    { id: 'light', label: appearanceLabel(t, 'shell.colorMode.light', 'Light') },
    { id: 'dim', label: appearanceLabel(t, 'shell.colorMode.dim', 'Dim') },
    { id: 'dark', label: appearanceLabel(t, 'shell.colorMode.dark', 'Dark') },
  ];

  useEffect(() => {
    setEditingPortalTheme(true);
    return () => setEditingPortalTheme(false);
  }, [setEditingPortalTheme]);

  const portalName = page.portals.find((portal) => portal.id === page.portalId)?.name ?? page.portalId ?? '';
  const failing = page.contrast.filter((pair) => !pair.ok);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="space-y-4 p-4">
        <p className={`max-w-3xl text-xs ${TEXT_SECONDARY_CLASS}`}>
          {label(
            'intro',
            'Each portal wears its own brand: inside a portal its accent and colors win over every user\'s own accent. Studio keeps the platform look; users still pick their own Studio accent.',
          )}
        </p>

        <section className={cn(CARD_CLASS, 'max-w-3xl')}>
          <h3 className={CARD_TITLE_CLASS}>{label('studioDefault.title', 'Studio default accent')}</h3>
          <p className={`mb-3 mt-1 text-xs ${TEXT_MUTED_CLASS}`}>
            {label('studioDefault.description', 'The Studio accent of users who never picked their own. Pick from the palette.')}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <AccentColorPicker
              size="md"
              value={page.studioDefaultAccentHex ?? DEFAULT_ACCENT_HEX}
              onSelect={(hex) => void page.saveStudioDefaultAccent(hex)}
              label={label('studioDefault.title', 'Studio default accent')}
            />
            {page.studioDefaultAccentHex ? (
              <p className={`font-mono text-xs font-semibold tabular-nums ${TEXT_STRONG_CLASS}`}>
                {page.studioDefaultAccentHex}
              </p>
            ) : (
              <p className={`text-xs font-semibold ${TEXT_STRONG_CLASS}`}>
                {label('studioDefault.platform', 'Platform default')}
              </p>
            )}
          </div>
        </section>

        {page.portals.length === 0 ? (
          <SectionEmptyState className="max-w-3xl">
            {label('empty', 'No portals yet. A portal theme can be set once a portal is added.')}
          </SectionEmptyState>
        ) : (
          <section className={cn(CARD_CLASS, 'max-w-3xl space-y-3')}>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 grow basis-full sm:max-w-xs sm:basis-0">
                <FormField label={label('portal', 'Portal')}>
                  <UiSelect
                    size="sm"
                    value={page.portalId ?? ''}
                    onChange={(event) => page.selectPortal(event.target.value)}
                    ariaLabel={label('portal', 'Portal')}
                  >
                    {page.portals.map((portal) => (
                      <option key={portal.id} value={portal.id}>{portal.name}</option>
                    ))}
                  </UiSelect>
                </FormField>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <AppButton
                  intent="utility"
                  size="sm"
                  onClick={() => void page.resetToDefault()}
                  disabled={!page.hasSavedTheme || page.isSaving}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {label('reset', 'Use platform default')}
                </AppButton>
                <AppButton
                  intent="primary"
                  size="sm"
                  onClick={() => void page.save()}
                  disabled={!page.canSave || page.isSaving}
                >
                  <Save className="h-3.5 w-3.5" />
                  {label('save', 'Save portal theme')}
                </AppButton>
              </div>
            </div>

            {page.draft ? (
              <div className="flex flex-wrap items-center gap-3">
                <AccentColorPicker
                  size="md"
                  value={page.draft.accentHex}
                  onSelect={page.setPortalAccent}
                  label={label('accent', 'Portal accent')}
                />
                <div className="min-w-0">
                  <p className={`font-mono text-xs font-semibold tabular-nums ${TEXT_STRONG_CLASS}`}>{page.draft.accentHex}</p>
                  <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
                    {page.isDirty
                      ? label('unsaved', 'Unsaved changes: the Studio around you shows the preview.')
                      : label('accentHint', `The brand accent of ${portalName}.`)}
                  </p>
                </div>
              </div>
            ) : null}

            {page.draft ? (
              <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
                <div className="min-w-0 grow basis-full sm:max-w-xs sm:basis-0">
                  <FormField
                    label={label('colorMode.title', 'Color mode in this portal')}
                    hint={label('colorMode.hint', 'A fixed mode wins over each user\'s own Light, Dim or Dark choice inside this portal.')}
                  >
                    <UiSelect
                      size="sm"
                      value={page.draft.colorMode ?? 'personal'}
                      onChange={(event) => {
                        const next = event.target.value;
                        page.setPortalColorMode(colorModes.find((mode) => mode.id === next)?.id ?? null);
                      }}
                      ariaLabel={label('colorMode.title', 'Color mode in this portal')}
                    >
                      <option value="personal">{label('colorMode.personal', 'Each user\'s own choice')}</option>
                      {colorModes.map((mode) => (
                        <option key={mode.id} value={mode.id}>{mode.label}</option>
                      ))}
                    </UiSelect>
                  </FormField>
                </div>
                <FormField label={label('preview.title', 'Preview')}>
                  <UiSegmentedControl
                    items={colorModes}
                    selectedKey={previewMode}
                    onSelectionChange={(key) => {
                      const mode = colorModes.find((item) => item.id === key);
                      if (mode) setColorModePreview(mode.id);
                    }}
                    ariaLabel={label('preview.aria', 'Preview color mode')}
                  />
                </FormField>
              </div>
            ) : null}

            {page.contrast.length > 0 ? (
              <div>
                <h4 className={`mb-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                  {label('contrast.title', 'Readable text (WCAG AA, at least 4.5:1)')}
                </h4>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {page.contrast.map((pair) => (
                    <li key={pair.id} className={`flex items-center gap-2 text-xs ${TEXT_SECONDARY_CLASS}`}>
                      {pair.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1">{label(`contrast.pair.${pair.id}`, pair.label)}</span>
                      <span className={cn('font-mono tabular-nums', pair.ok ? TEXT_MUTED_CLASS : 'font-semibold text-rose-700')}>
                        {pair.ratio.toFixed(2)}:1
                      </span>
                    </li>
                  ))}
                </ul>
                {failing.length > 0 ? (
                  <p className="mt-2 text-xs font-semibold text-rose-700" role="alert">
                    {label('contrast.blocked', 'Fix the pairs marked in red before saving.')}
                  </p>
                ) : null}
              </div>
            ) : null}

            {page.formError ? (
              <p className="text-xs font-semibold text-rose-700" role="alert">{page.formError}</p>
            ) : null}
          </section>
        )}
      </div>

      {page.portalId ? (
        page.isThemeError ? (
          <div className="p-4">
            <QueryErrorPanel
              message={label('loadFailed', 'Failed to load the portal theme.')}
              detail={page.themeErrorMessage}
              onRetry={page.retryLoad}
              isRetrying={page.isRefreshing}
            />
          </div>
        ) : page.isThemeLoading || !page.draft ? (
          <AppRouteLoading variant="embedded" />
        ) : (
          <div className={`flex min-h-[32rem] flex-col border-t ${BORDER_DEFAULT_CLASS}`}>
            <ThemeTokenEditor
              tokens={page.draft.tokens}
              onTokenChange={page.updateToken}
              onRegenerateFromBase={page.regenerateFromBase}
              onUndo={page.undo}
              onRedo={page.redo}
              canUndo={page.canUndo}
              canRedo={page.canRedo}
            />
          </div>
        )
      ) : null}
    </div>
  );
};
