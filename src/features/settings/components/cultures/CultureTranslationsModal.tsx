import React from 'react';
import { Languages, Save } from 'lucide-react';
import { useOptionalCulture } from '../../../../core/culture/CultureContext';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import {
  AppToast,
  CreateEditModalShell,
  GridPagingFooter,
  QueryErrorPanel,
  ToolbarSearchInput,
  UiInput,
  APP_TABLE_GRID_HEADER_CELL_CLASS,
  APP_TABLE_GRID_ROW_CLASS,
  APP_TABLE_GRID_SCROLL_CLASS,
  APP_TABLE_GRID_STATE_PANEL_CLASS,
  APP_TABLE_GRID_TABLE_CLASS,
  APP_TABLE_GRID_TBODY_CLASS,
  APP_TABLE_GRID_THEAD_CLASS,
} from '../../../../shared/ui';
import { useBelowSm } from '../../../../shared/lib/useBelowSm';
import { DIVIDE_SUBTLE_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../../shared/ui/neutralTones';
import { cn } from '../../../../lib/utils';
import type { CultureTranslationsModalModel } from './useCultureTranslationsModal';
import { EXPLICIT_LTR_TEXT_CHROME_CLASS } from '../../../../shared/lib/appTableGridColumnTextDirection';
import { cultureTranslationColumnDir } from './cultureTranslationsUtils';
import { resolveCultureDisplayLabel } from './constants';
import {
  SettingsDialogCancelButton,
  SettingsDialogError,
  SettingsDialogSubmitButton,
  SettingsDialogTitle,
  isolateText,
  settingsDialogCloseProps,
} from '../form/SettingsDialogParts';

type CultureTranslationsModalProps = {
  page: CultureTranslationsModalModel;
};

const CULTURE_COLUMN_CELL_CLASS = 'px-3 py-2 text-start align-top';
const REFERENCE_COLUMN_CLASS = cn('px-3 py-2 align-top', EXPLICIT_LTR_TEXT_CHROME_CLASS);
// Lines the table text up with the dialog's 15px edge, whichever way each cell reads.
const TABLE_CELL_INSET_CLASS = '[&_tr>th]:!px-[15px] [&_tr>td]:!px-[15px]';
const REFERENCE_HEADER_CLASS = cn(APP_TABLE_GRID_HEADER_CELL_CLASS, EXPLICIT_LTR_TEXT_CHROME_CLASS);

/** Lets a long dotted key wrap after a dot instead of in the middle of a word. */
const keyWithBreaks = (key: string): React.ReactNode => key.split('.').map((part, index, parts) => (
  <React.Fragment key={index}>{part}{index < parts.length - 1 ? <>.<wbr /></> : null}</React.Fragment>
));

export const CultureTranslationsModal: React.FC<CultureTranslationsModalProps> = ({ page }) => {
  const t = useSettingsFormT();
  const locale = useOptionalCulture()?.locale;
  const isPhone = useBelowSm();

  if (!page.open) {
    return null;
  }

  const cultures = page.activeCultureColumns;
  const translationData = page.resolvedTranslationsData;
  const masterBundle = translationData?.masterBundle ?? {};
  const loadError = page.translationsQuery.isError ? page.translationsQuery.error : null;
  const totalKeyCount = page.presentation.totalCount;

  const renderValueInput = (key: string, culture: (typeof cultures)[number]) => {
    const value = page.draft[culture.id]?.[key] ?? '';
    const defaultValue = translationData?.defaultBundles[culture.translationBundleId]?.[key]
      ?? translationData?.defaultBundles[culture.id]?.[key]
      ?? '';
    const isOverridden = value.trim() !== defaultValue.trim();
    return (
      <div dir={cultureTranslationColumnDir(culture)} className="w-full [&_input]:text-start">
        <UiInput
          value={value}
          onChange={(event) => page.updateTranslation(key, culture.id, event.target.value)}
          size="sm"
          className={cn('w-full', isOverridden && 'border-cyan-300')}
          ariaLabel={t('settings.cultures.valueAria', {
            name: isolateText(resolveCultureDisplayLabel(culture)),
            key: isolateText(key),
          })}
        />
      </div>
    );
  };

  return (
    <>
      <CreateEditModalShell
        size="maximized"
        gradient={false}
        title={(
          <SettingsDialogTitle icon={<Languages className="h-4 w-4 text-cyan-600" />}>
            {page.activeTitle}
          </SettingsDialogTitle>
        )}
        ariaLabel={page.activeTitle}
        {...settingsDialogCloseProps(page.isSaving, page.close)}
        // A stray click outside must not throw away translations that are not saved yet.
        onBackdropClick={page.isSaving || page.isDirty ? undefined : page.close}
        footer={(
          <>
            <SettingsDialogCancelButton
              onClick={page.close}
              disabled={page.isSaving}
              label={page.isDirty ? undefined : t('actions.close')}
            />
            <SettingsDialogSubmitButton
              onClick={() => { void page.save(); }}
              isBusy={page.isSaving}
              disabled={!page.isDirty}
              icon={<Save className="h-3.5 w-3.5" aria-hidden />}
              label={t('settings.cultures.saveTranslations')}
            />
          </>
        )}
        shellClassName="flex flex-col overflow-hidden"
        bodyOuterClassName="flex min-h-0 flex-1 flex-col !overflow-hidden"
        bodyClassName="flex h-full min-h-0 flex-1 flex-col overflow-hidden !p-0"
        subtitle={(
          <div className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <ToolbarSearchInput
              value={page.search}
              onChange={page.setSearch}
              placeholder={t('settings.cultures.searchKeys')}
              ariaLabel={t('grid.search')}
            />
            <p className={cn('flex flex-wrap gap-x-3 text-xs', TEXT_SECONDARY_CLASS)}>
              <span>{t('settings.cultures.keysCount', { count: totalKeyCount.toLocaleString(locale) })}</span>
              {page.mode === 'all' ? (
                <span>{t('settings.cultures.culturesCount', { count: cultures.length.toLocaleString(locale) })}</span>
              ) : null}
            </p>
          </div>
        )}
      >
        {page.formError ? (
          <div className="shrink-0 px-[15px] py-2">
            <SettingsDialogError message={page.formError} />
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 flex-col">
          <div
            className={cn(APP_TABLE_GRID_SCROLL_CLASS, 'min-h-0 flex-1')}
            onScroll={page.presentation.handleScrollEnd}
          >
            {page.translationsQuery.isLoading ? (
              <div className={APP_TABLE_GRID_STATE_PANEL_CLASS}>
                {t('settings.cultures.translationsLoading')}
              </div>
            ) : loadError ? (
              <QueryErrorPanel
                message={t('settings.cultures.translationsFailed')}
                onRetry={() => { void page.translationsQuery.refetch(); }}
                isRetrying={page.translationsQuery.isFetching}
              />
            ) : cultures.length === 0 ? (
              <div className={APP_TABLE_GRID_STATE_PANEL_CLASS}>
                {t('settings.cultures.translationsFailed')}
              </div>
            ) : totalKeyCount === 0 ? (
              <div className={APP_TABLE_GRID_STATE_PANEL_CLASS}>
                {t('grid.hint.empty')}
              </div>
            ) : isPhone ? (
              // Three columns do not fit a phone: one stacked block per key instead.
              <ul className={cn('divide-y', DIVIDE_SUBTLE_CLASS)}>
                {page.visibleKeys.map((key) => (
                  <li key={key} className="space-y-1.5 px-[15px] py-3">
                    <p dir="ltr" className={cn('break-words text-start font-mono text-xs', TEXT_MUTED_CLASS)}>
                      {keyWithBreaks(key)}
                    </p>
                    <p dir="ltr" className={cn('break-words text-start text-sm', TEXT_STRONG_CLASS)}>{masterBundle[key] ?? key}</p>
                    {cultures.map((culture) => (
                      <div key={culture.id} className="space-y-0.5">
                        {cultures.length > 1 ? (
                          <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}><bdi>{resolveCultureDisplayLabel(culture)}</bdi></p>
                        ) : null}
                        {renderValueInput(key, culture)}
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            ) : (
              <table className={cn(APP_TABLE_GRID_TABLE_CLASS, TABLE_CELL_INSET_CLASS, 'text-xs')}>
                <thead className={APP_TABLE_GRID_THEAD_CLASS}>
                  <tr>
                    <th dir="ltr" className={REFERENCE_HEADER_CLASS}>{t('columns.common.key')}</th>
                    <th dir="ltr" className={REFERENCE_HEADER_CLASS}>{t('settings.cultures.nativeColumn')}</th>
                    {cultures.map((culture) => {
                      const columnDir = cultureTranslationColumnDir(culture);
                      return (
                        <th
                          key={culture.id}
                          dir={columnDir}
                          className={cn(
                            APP_TABLE_GRID_HEADER_CELL_CLASS,
                            'min-w-[12rem] !text-start',
                          )}
                        >
                          {resolveCultureDisplayLabel(culture)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className={APP_TABLE_GRID_TBODY_CLASS}>
                  {page.visibleKeys.map((key) => (
                    <tr key={key} className={APP_TABLE_GRID_ROW_CLASS}>
                      <td dir="ltr" className={cn(REFERENCE_COLUMN_CLASS, 'min-w-[12rem]')}>
                        <span className="block break-words py-1.5 font-mono text-xs">{keyWithBreaks(key)}</span>
                      </td>
                      <td dir="ltr" className={cn(REFERENCE_COLUMN_CLASS, 'min-w-[12rem]')}>
                        <span className={cn('block break-words py-1.5 text-xs', TEXT_SECONDARY_CLASS)}>{masterBundle[key] ?? key}</span>
                      </td>
                      {cultures.map((culture) => {
                        const columnDir = cultureTranslationColumnDir(culture);

                        return (
                          <td
                            key={`${culture.id}-${key}`}
                            dir={columnDir}
                            className={cn(CULTURE_COLUMN_CELL_CLASS, 'min-w-[12rem]')}
                          >
                            {renderValueInput(key, culture)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {!page.translationsQuery.isLoading && !loadError && cultures.length > 0 ? (
            <div className="shrink-0">
              <GridPagingFooter
                totalCount={totalKeyCount}
                safePage={page.presentation.safePage}
                pageSize={page.pageSize}
                onPageSizeChange={page.setPageSize}
                sortBy={page.sortBy}
                sortOptions={page.sortOptions}
                onSortByChange={page.setSortBy}
                sortDirection={page.sortDirection}
                onToggleSortDirection={page.toggleSortDirection}
                totalPages={page.presentation.totalPages}
                pageNumbers={page.presentation.pageNumbers}
                onPageChange={page.presentation.setPage}
                listMode={page.listMode}
                onListModeChange={page.setListMode}
                visibleInfiniteCount={page.presentation.visibleInfiniteCount}
                edgeAlignInDialog={false}
              />
            </div>
          ) : null}
        </div>
      </CreateEditModalShell>

      {page.toast ? <AppToast type={page.toast.type} text={page.toast.text} /> : null}
    </>
  );
};
