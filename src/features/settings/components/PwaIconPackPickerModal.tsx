import React, { useMemo, useState } from 'react';
import { Check, Images, Loader2, Search } from 'lucide-react';
import {
  formatNavigationIconRef,
  formatNavigationIconRefLabel,
} from '../../../shared/lib/navigationIcons/navigationIconRef';
import { listNavigationIconPacks } from '../../../shared/lib/navigationIcons/iconPackManifest';
import { loadNavigationIconPack } from '../../../shared/lib/navigationIcons/navigationIconPacks';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import type { NavigationIconPackId } from '../../../shared/lib/navigationIcons/types';
import { useNavigationIconPackEntries } from '../../../shared/lib/navigationIcons/useNavigationIconPackEntries';
import { CreateEditModalShell, UiInput, UiSelect } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { useOptionalCulture } from '../../../core/culture/CultureContext';
import { useSettingsFormT } from '../../../shared/settings/useSettingsFormT';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  settingsDialogCloseProps,
} from './form/SettingsDialogParts';
import { SETTINGS_CONTROL_CLASS, SETTINGS_SUBSECTION_LABEL_CLASS } from './form/SettingsFormPrimitives';
import { cn } from '../../../lib/utils';

/** Names exactly as each pack exports them; a wrong name shows the fallback gear. */
const DEFAULT_ICON_BY_PACK: Record<NavigationIconPackId, string> = {
  lucide: 'Box',
  tabler: 'IconBox',
  phosphor: 'Package',
  heroicons: 'CubeIcon',
  solar: 'Box',
  doodle: 'BoxIcon',
  marketeq: 'box',
};

/** More buttons than this make the grid slow; the search narrows the list. */
const MAX_VISIBLE_ICONS = 160;

type PwaIconPackPickerModalProps = {
  open: boolean;
  initialIconRef?: string;
  themeColor: string;
  onClose: () => void;
  onApply: (iconRef: string) => void | Promise<void>;
};

export const PwaIconPackPickerModal: React.FC<PwaIconPackPickerModalProps> = ({
  open,
  initialIconRef,
  themeColor,
  onClose,
  onApply,
}) => {
  const t = useSettingsFormT();
  const locale = useOptionalCulture()?.locale;
  const navigationPacks = useMemo(() => listNavigationIconPacks(), []);
  const [packId, setPackId] = useState<NavigationIconPackId>(navigationPacks[0]?.id ?? 'lucide');
  const [search, setSearch] = useState('');
  const [selectedIconRef, setSelectedIconRef] = useState(
    initialIconRef?.trim() || formatNavigationIconRef('lucide', DEFAULT_ICON_BY_PACK.lucide),
  );
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { iconNames, isLoading, loadError } = useNavigationIconPackEntries(packId, open);

  const filteredIcons = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) {
      return iconNames;
    }
    return iconNames.filter((name) => name.toLowerCase().includes(query));
  }, [iconNames, search]);

  if (!open) {
    return null;
  }

  const handleApply = async () => {
    setError(null);
    setIsApplying(true);
    try {
      await onApply(selectedIconRef);
      onClose();
    } catch (caught) {
      setError(formatDeleteErrorMessage(caught, t, 'settings.forms.pwa.iconPicker.applyFailed'));
    } finally {
      setIsApplying(false);
    }
  };

  const title = t('settings.forms.pwa.iconPicker.title');
  const visibleIcons = filteredIcons.slice(0, MAX_VISIBLE_ICONS);

  return (
    <CreateEditModalShell
      size="lg"
      title={<SettingsDialogTitle icon={<Images className="h-4 w-4 text-cyan-600" />}>{title}</SettingsDialogTitle>}
      ariaLabel={title}
      {...settingsDialogCloseProps(isApplying, onClose)}
      onBackdropClick={isApplying ? undefined : onClose}
      footer={(
        <>
          <SettingsDialogCancelButton onClick={onClose} disabled={isApplying} />
          <SettingsDialogSubmitButton
            onClick={() => { void handleApply(); }}
            isBusy={isApplying}
            busyLabel={t('actions.applying')}
            disabled={isLoading || Boolean(loadError)}
            icon={<Check className="h-3.5 w-3.5" aria-hidden />}
            label={t('settings.forms.pwa.iconPicker.apply')}
          />
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('settings.forms.pwa.iconPicker.intro')}</p>
        <SettingsDialogError message={error ?? (loadError ? t('settings.forms.pwa.iconPicker.loadFailed') : null)} />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-[180px_minmax(0,1fr)]">
          <div className="flex flex-col gap-[2px]">
            <label className={SETTINGS_SUBSECTION_LABEL_CLASS}>{t('settings.forms.pwa.iconPicker.pack')}</label>
            <UiSelect
              value={packId}
              ariaLabel={t('settings.forms.pwa.iconPicker.pack')}
              size="sm"
              className={SETTINGS_CONTROL_CLASS}
              onChange={(event) => {
                const nextPackId = event.target.value as NavigationIconPackId;
                setPackId(nextPackId);
                // The entries hook reports a failed load; this call only warms the cache.
                loadNavigationIconPack(nextPackId).catch(() => undefined);
                setSelectedIconRef(formatNavigationIconRef(nextPackId, DEFAULT_ICON_BY_PACK[nextPackId]));
              }}
            >
              {navigationPacks.map((pack) => (
                <option key={pack.id} value={pack.id}>{pack.label}</option>
              ))}
            </UiSelect>
          </div>

          <div className="flex flex-col gap-[2px]">
            <label className={SETTINGS_SUBSECTION_LABEL_CLASS}>{t('grid.search')}</label>
            <UiInput
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('settings.forms.pwa.iconPicker.searchPlaceholder')}
              ariaLabel={t('grid.search')}
              className={SETTINGS_CONTROL_CLASS}
              size="sm"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="shrink-0" style={{ color: themeColor }}>
            <NavigationIcon iconRef={selectedIconRef} className="h-10 w-10" />
          </span>
          <div className="min-w-0 text-sm">
            <p className={cn('truncate font-semibold', TEXT_STRONG_CLASS)}>
              <bdi>{formatNavigationIconRefLabel(selectedIconRef)}</bdi>
            </p>
            <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('settings.forms.pwa.iconPicker.previewHint')}</p>
          </div>
        </div>

        {isLoading ? (
          <p className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('settings.forms.pwa.iconPicker.loading')}
          </p>
        ) : (
          <div className="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6 md:grid-cols-8">
            {visibleIcons.map((iconName) => {
              const iconRef = formatNavigationIconRef(packId, iconName);
              const isSelected = iconRef === selectedIconRef;
              return (
                <button
                  key={iconRef}
                  type="button"
                  title={iconRef}
                  aria-label={iconRef}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedIconRef(iconRef)}
                  className={cn(
                    'flex h-12 items-center justify-center rounded-md border transition hover:border-primary/40',
                    SURFACE_BG_CLASS,
                    isSelected ? 'border-primary ring-2 ring-primary/20' : BORDER_DEFAULT_CLASS,
                  )}
                >
                  <NavigationIcon iconRef={iconRef} className={cn('h-5 w-5', TEXT_DEFAULT_CLASS)} />
                </button>
              );
            })}
          </div>
        )}

        {!isLoading && !loadError && filteredIcons.length === 0 ? (
          <div className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)}>
            <Search className="h-4 w-4" aria-hidden />
            {t('settings.forms.pwa.iconPicker.empty')}
          </div>
        ) : null}

        {visibleIcons.length < filteredIcons.length ? (
          <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
            {t('settings.forms.pwa.iconPicker.limited', {
              shown: visibleIcons.length.toLocaleString(locale),
              total: filteredIcons.length.toLocaleString(locale),
            })}
          </p>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
