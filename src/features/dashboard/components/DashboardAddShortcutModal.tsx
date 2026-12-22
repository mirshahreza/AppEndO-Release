import React, { useEffect, useMemo, useState } from 'react';
import { ImageIcon, Link2, Plus, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import {
  normalizeDashboardHomeShortcutPath,
  type DashboardHomeShortcut,
} from '../../../shared/lib/dashboardHomeShortcuts';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import { formatNavigationIconRefLabel } from '../../../shared/lib/navigationIcons/navigationIconRef';
import {
  AppButton,
  AppSearchBox,
  CreateEditModalShell,
  FormField,
  FormSection,
  NativeButton,
  NavigationIconPickerDialog,
  UiInput,
  resolveFormFieldPairGridClass,
} from '../../../shared/ui';
import {
  DASHBOARD_SHORTCUT_FREE_FORM_ID,
  DASHBOARD_SHORTCUT_OTHER_GROUP,
  composeDashboardShortcutPath,
  createDashboardShortcutFromFreePath,
  createDashboardShortcutFromTarget,
  filterDashboardShortcutTargets,
  type DashboardShortcutQueryPair,
  type DashboardShortcutTarget,
} from '../dashboardShortcutPicker';
import { useDashboardShortcutTargets } from '../hooks/useDashboardShortcutTargets';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type DashboardAddShortcutModalProps = {
  open: boolean;
  onClose: () => void;
  onAdd: (shortcut: DashboardHomeShortcut) => boolean;
};

type QueryRow = DashboardShortcutQueryPair & { id: number };

const emptyQueryRow = (id: number): QueryRow => ({ id, key: '', value: '' });

export const DashboardAddShortcutModal: React.FC<DashboardAddShortcutModalProps> = ({
  open,
  onClose,
  onAdd,
}) => {
  const t = useOptionalCultureT();
  const targets = useDashboardShortcutTargets();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [icon, setIcon] = useState('');
  const [itemSlug, setItemSlug] = useState('');
  const [queryRows, setQueryRows] = useState<QueryRow[]>([emptyQueryRow(1)]);
  const [nextQueryId, setNextQueryId] = useState(2);
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [freePath, setFreePath] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }
    setSearch('');
    setSelectedId(null);
    setLabel('');
    setIcon('');
    setItemSlug('');
    setFreePath('');
    setQueryRows([emptyQueryRow(1)]);
    setNextQueryId(2);
    setIconPickerOpen(false);
  }, [open]);

  const filteredTargets = useMemo(
    () => filterDashboardShortcutTargets(targets, search),
    [search, targets],
  );

  const groupedTargets = useMemo(() => {
    const groups: Array<{ heading: string | null; items: DashboardShortcutTarget[] }> = [];
    for (const target of filteredTargets) {
      const last = groups[groups.length - 1];
      if (last && last.heading === target.group) {
        last.items.push(target);
      } else {
        groups.push({ heading: target.group, items: [target] });
      }
    }
    return groups;
  }, [filteredTargets]);

  const isFreeForm = selectedId === DASHBOARD_SHORTCUT_FREE_FORM_ID;
  const selectedTarget = isFreeForm
    ? null
    : targets.find((target) => target.id === selectedId) ?? null;
  const queryPairs = queryRows.map(({ key, value }) => ({ key, value }));
  const normalizedFreePath = normalizeDashboardHomeShortcutPath(freePath);
  const previewPath = isFreeForm
    ? (normalizedFreePath ?? '')
    : selectedTarget
      ? composePreviewPath(selectedTarget, itemSlug, queryPairs)
      : '';
  const trimmedLabel = label.trim();
  const canSubmit = isFreeForm
    ? Boolean(trimmedLabel && normalizedFreePath)
    : Boolean(selectedTarget && trimmedLabel && previewPath);

  const resetAndClose = () => {
    onClose();
  };

  const selectTarget = (target: DashboardShortcutTarget) => {
    setSelectedId(target.id);
    setLabel(target.label);
    setIcon(target.icon?.trim() ?? '');
    setItemSlug('');
    setFreePath('');
    setQueryRows([emptyQueryRow(1)]);
    setNextQueryId(2);
  };

  const selectFreeForm = () => {
    setSelectedId(DASHBOARD_SHORTCUT_FREE_FORM_ID);
    setLabel('');
    setIcon('');
    setItemSlug('');
    setFreePath('');
    setQueryRows([emptyQueryRow(1)]);
    setNextQueryId(2);
  };

  const handleSubmit = () => {
    const shortcut = isFreeForm
      ? createDashboardShortcutFromFreePath({ label, icon, path: freePath })
      : selectedTarget
        ? createDashboardShortcutFromTarget(selectedTarget, {
          label,
          icon,
          itemSlug,
          queryPairs,
        })
        : null;
    if (!shortcut) {
      return;
    }
    onAdd(shortcut);
    resetAndClose();
  };

  if (!open) {
    return null;
  }

  return (
    <CreateEditModalShell
      size="maximized"
      ariaLabel={t('dashboard.myShortcuts.addLink')}
      title={(
        <span className="flex items-center gap-2">
          <Link2 className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {t('dashboard.myShortcuts.addLink')}
        </span>
      )}
      gradient={false}
      shellClassName="flex min-h-0 flex-col overflow-hidden"
      bodyOuterClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !min-h-0 !p-0"
      onClose={resetAndClose}
      onBackdropClick={resetAndClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={resetAndClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="primary" size="sm" onClick={handleSubmit} disabled={!canSubmit}>
            <Plus className="h-3.5 w-3.5" />
            {t('dashboard.myShortcuts.addLink')}
          </AppButton>
        </>
      )}
    >
      <div className="flex h-full min-h-0 flex-1 flex-col sm:flex-row">
        <aside className={cn('flex max-h-64 w-full shrink-0 flex-col border-b sm:max-h-none sm:w-1/3 sm:border-b-0 sm:border-e', BORDER_DEFAULT_CLASS)}>
          <div className={cn('shrink-0 border-b px-3 py-2', BORDER_DEFAULT_CLASS)}>
            <AppSearchBox
              value={search}
              onChange={setSearch}
              placeholder={t('dashboard.myShortcuts.search')}
              ariaLabel={t('dashboard.myShortcuts.search')}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div className="mb-3">
              <p className={cn('px-2 pb-1 text-xs font-semibold', TEXT_MUTED_CLASS)}>
                {t('dashboard.myShortcuts.customLink')}
              </p>
              <NativeButton
                type="button"
                aria-label={t('dashboard.myShortcuts.customLink')}
                aria-pressed={isFreeForm}
                className={cn(
                  'flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-2 text-start transition-colors',
                  isFreeForm
                    ? 'bg-indigo-50 text-indigo-950'
                    : cn('hover:bg-slate-50', TEXT_STRONG_CLASS),
                )}
                onClick={selectFreeForm}
              >
                <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md border', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
                  <Link2 className={cn('h-4 w-4', isFreeForm ? 'text-indigo-700' : TEXT_SECONDARY_CLASS)} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-normal">{t('dashboard.myShortcuts.customLink')}</span>
                  <span className={cn('block truncate text-xs', TEXT_MUTED_CLASS)}>{t('dashboard.myShortcuts.pathHint')}</span>
                </span>
              </NativeButton>
            </div>
            {groupedTargets.map((group) => (
              <div key={group.heading ?? '__ungrouped'} className="mb-3 last:mb-0">
                {group.heading ? (
                  <p className={cn('px-2 pb-1 text-xs font-semibold', TEXT_MUTED_CLASS)}>
                    {group.heading === DASHBOARD_SHORTCUT_OTHER_GROUP
                      ? t('dashboard.myShortcuts.otherPages')
                      : group.heading}
                  </p>
                ) : null}
                <div className="flex flex-col gap-0.5">
                  {group.items.map((target) => {
                    const isSelected = target.id === selectedId;
                    return (
                      <NativeButton
                        key={target.id}
                        type="button"
                        aria-label={target.label}
                        aria-pressed={isSelected}
                        className={cn(
                          'flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-2 text-start transition-colors',
                          isSelected
                            ? 'bg-indigo-50 text-indigo-950'
                            : cn('hover:bg-slate-50', TEXT_STRONG_CLASS),
                        )}
                        onClick={() => selectTarget(target)}
                      >
                        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md border', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
                          <NavigationIcon
                            iconRef={target.icon}
                            className={cn('h-4 w-4', isSelected ? 'text-indigo-700' : TEXT_SECONDARY_CLASS)}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-normal">{target.label}</span>
                          <span className={cn('block truncate font-mono text-xs', TEXT_MUTED_CLASS)}><bdi dir="ltr">{target.path}</bdi></span>
                        </span>
                      </NativeButton>
                    );
                  })}
                </div>
              </div>
            ))}
            {filteredTargets.length === 0 ? (
              <p className={cn('px-2 py-10 text-center text-sm', TEXT_MUTED_CLASS)}>
                {t('dashboard.myShortcuts.noMatchingPages')}
              </p>
            ) : null}
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-4">
          {isFreeForm || selectedTarget ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                handleSubmit();
              }}
            >
              <FormSection
                title={t('dashboard.myShortcuts.appearance')}
                hint={t('dashboard.myShortcuts.appearanceHint')}
              >
                <div className={resolveFormFieldPairGridClass(true)}>
                  <FormField
                    label={t('dashboard.myShortcuts.label')}
                    hint={t('dashboard.myShortcuts.labelHint')}
                    required
                    invalid={!trimmedLabel}
                  >
                    <UiInput
                      size="sm"
                      value={label}
                      ariaLabel={t('dashboard.myShortcuts.label')}
                      onChange={(event) => setLabel(event.target.value)}
                      autoDir
                      isInvalid={!trimmedLabel}
                    />
                  </FormField>
                  <FormField
                    label={t('dashboard.myShortcuts.icon')}
                    hint={t('dashboard.myShortcuts.iconHint')}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md border', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
                        {icon.trim() || selectedTarget?.icon ? (
                          <NavigationIcon
                            iconRef={icon || selectedTarget?.icon}
                            className={cn('h-4 w-4', TEXT_DEFAULT_CLASS)}
                          />
                        ) : (
                          <Link2 className={cn('h-4 w-4', TEXT_MUTED_CLASS)} aria-hidden />
                        )}
                      </span>
                      <AppButton
                        type="button"
                        size="sm"
                        intent="secondary"
                        className="flex min-w-0 flex-1 justify-start"
                        aria-label={t('dashboard.myShortcuts.chooseIcon')}
                        onClick={() => setIconPickerOpen(true)}
                      >
                        <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className={cn('truncate text-xs', icon.trim() && 'font-mono')}>
                          {icon.trim()
                            ? formatNavigationIconRefLabel(icon)
                            : t('dashboard.myShortcuts.chooseIcon')}
                        </span>
                      </AppButton>
                    </div>
                  </FormField>
                </div>
              </FormSection>

              {isFreeForm ? (
                <FormSection
                  title={t('dashboard.myShortcuts.path')}
                  divided
                >
                  <FormField
                    label={t('dashboard.myShortcuts.path')}
                    hint={t('dashboard.myShortcuts.pathHint')}
                    required
                    invalid={Boolean(freePath.trim() && !normalizedFreePath)}
                  >
                    <UiInput
                      size="sm"
                      value={freePath}
                      ariaLabel={t('dashboard.myShortcuts.path')}
                      onChange={(event) => setFreePath(event.target.value)}
                      dir="ltr"
                      isInvalid={Boolean(freePath.trim() && !normalizedFreePath)}
                    />
                  </FormField>
                  {freePath.trim() && !normalizedFreePath ? (
                    <p role="alert" className="text-xs text-rose-600">{t('dashboard.myShortcuts.pathInvalid')}</p>
                  ) : null}
                  {normalizedFreePath ? (
                    <FormField label={t('dashboard.myShortcuts.preview')}>
                      <p className={cn('truncate rounded-md border bg-slate-50 px-2.5 py-1.5 font-mono text-xs', BORDER_DEFAULT_CLASS, TEXT_SECONDARY_CLASS)} dir="ltr">
                        {normalizedFreePath}
                      </p>
                    </FormField>
                  ) : null}
                </FormSection>
              ) : selectedTarget ? (
              <FormSection
                title={t('dashboard.myShortcuts.parameters')}
                hint={t('dashboard.myShortcuts.parametersHint')}
                divided
              >
                {selectedTarget.itemMode === 'edit' ? (
                  <FormField
                    label={t('dashboard.myShortcuts.recordKey')}
                    hint={t('dashboard.myShortcuts.recordKeyHint')}
                  >
                    <UiInput
                      size="sm"
                      value={itemSlug}
                      ariaLabel={t('dashboard.myShortcuts.recordKey')}
                      onChange={(event) => setItemSlug(event.target.value)}
                      dir="ltr"
                    />
                  </FormField>
                ) : null}
                {selectedTarget.itemMode === 'remainder' ? (
                  <FormField
                    label={t('dashboard.myShortcuts.extraPath')}
                    hint={t('dashboard.myShortcuts.extraPathHint')}
                  >
                    <UiInput
                      size="sm"
                      value={itemSlug}
                      ariaLabel={t('dashboard.myShortcuts.extraPath')}
                      onChange={(event) => setItemSlug(event.target.value)}
                      dir="ltr"
                    />
                  </FormField>
                ) : null}
                {queryRows.map((row) => (
                  <div key={row.id} className="flex items-end gap-2">
                    <FormField
                      label={t('dashboard.myShortcuts.queryName')}
                      className="min-w-0 flex-1"
                    >
                      <UiInput
                        size="sm"
                        value={row.key}
                        ariaLabel={t('dashboard.myShortcuts.queryName')}
                        onChange={(event) => setQueryRows((current) => current.map((item) => (
                          item.id === row.id ? { ...item, key: event.target.value } : item
                        )))}
                        dir="ltr"
                      />
                    </FormField>
                    <FormField
                      label={t('dashboard.myShortcuts.queryValue')}
                      className="min-w-0 flex-1"
                    >
                      <UiInput
                        size="sm"
                        value={row.value}
                        ariaLabel={t('dashboard.myShortcuts.queryValue')}
                        onChange={(event) => setQueryRows((current) => current.map((item) => (
                          item.id === row.id ? { ...item, value: event.target.value } : item
                        )))}
                        autoDir
                      />
                    </FormField>
                    <AppButton
                      type="button"
                      size="icon-sm"
                      intent="secondary"
                      tabStop="skip"
                      className="mb-0.5"
                      aria-label={t('dashboard.myShortcuts.removeQueryParam')}
                      onClick={() => setQueryRows((current) => (
                        current.length <= 1
                          ? [emptyQueryRow(row.id)]
                          : current.filter((item) => item.id !== row.id)
                      ))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </AppButton>
                  </div>
                ))}
                <AppButton
                  type="button"
                  intent="secondary"
                  onClick={() => {
                    setQueryRows((current) => [...current, emptyQueryRow(nextQueryId)]);
                    setNextQueryId((current) => current + 1);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('dashboard.myShortcuts.addQueryParam')}
                </AppButton>
                <FormField
                  label={t('dashboard.myShortcuts.preview')}
                >
                  <p className={cn('truncate rounded-md border bg-slate-50 px-2.5 py-1.5 font-mono text-xs', BORDER_DEFAULT_CLASS, TEXT_SECONDARY_CLASS)} dir="ltr">
                    {previewPath}
                  </p>
                </FormField>
              </FormSection>
              ) : null}
              <NativeButton type="submit" className="sr-only" disabled={!canSubmit} tabIndex={-1}>
                {t('dashboard.myShortcuts.addLink')}
              </NativeButton>
            </form>
          ) : (
            <div className="flex h-full min-h-[12rem] items-center justify-center">
              <p className={cn('max-w-sm text-center text-sm', TEXT_MUTED_CLASS)}>
                {t('dashboard.myShortcuts.selectPageHint')}
              </p>
            </div>
          )}
        </section>
      </div>
      <NavigationIconPickerDialog
        open={iconPickerOpen}
        selectedIcon={icon || selectedTarget?.icon || undefined}
        onClose={() => setIconPickerOpen(false)}
        onSelect={(nextIcon) => {
          setIcon(nextIcon);
          setIconPickerOpen(false);
        }}
      />
    </CreateEditModalShell>
  );
};

const composePreviewPath = (
  target: DashboardShortcutTarget,
  itemSlug: string,
  queryPairs: DashboardShortcutQueryPair[],
): string => composeDashboardShortcutPath({
  basePath: target.path,
  itemMode: target.itemMode,
  itemSlug,
  queryPairs,
});
