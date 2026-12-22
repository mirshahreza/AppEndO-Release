import * as React from 'react';
import {
  AlertTriangle,
  Check,
  CornerDownLeft,
  ListTree,
  RefreshCw,
} from 'lucide-react';
import type { DesignerApiOperationMethod } from '../../../domain/component-designer/types';
import { useAccessibleApiRoutesQuery } from '../../../shared/api/queries/my-apis';
import type { AccessibleApiRouteItem } from '../../../shared/api/contracts/my-apis/types';
import { AppButton } from '../../../shared/ui/AppButton';
import { AppSearchBox } from '../../../shared/ui/AppSearchBox';
import { UiInput, UiSelect } from '../../../shared/ui';
import { HERO_UI_FIELD_TOUCH_ROW_CLASS } from '../../../shared/ui/heroFieldSize';
import { cn } from '../../../lib/utils';
import {
  API_ENDPOINT_METHODS,
  filterAccessibleApiRoutes,
  findAccessibleApiRouteMatch,
  groupAccessibleApiRoutes,
  normalizeApiEndpointMethod,
  normalizeApiEndpointPath,
} from '../lib/bindingApiEndpointSearch';
import { NativeButton } from '../../../shared/ui/NativeButton';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  NEUTRAL_BADGE_TONE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';
import { TYPE_EYEBROW_CLASS } from '../../../shared/ui/typographyRoles';
import { fillWizardTemplate, useWizardText, WizardCode, WizardLoading, WizardNotice } from './bindingWizardParts';

export { API_ENDPOINT_METHODS };

const INLINE_SUGGESTION_LIMIT = 8;

const METHOD_BADGE_CLASS: Record<string, string> = {
  GET: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  POST: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  PUT: 'bg-amber-50 text-amber-700 border-amber-200',
  PATCH: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  DELETE: 'bg-rose-50 text-rose-700 border-rose-200',
};

const MethodBadge: React.FC<{ method: string }> = ({ method }) => {
  const normalized = method.toUpperCase();
  return (
    <span
      dir="ltr"
      className={cn(
        'inline-flex min-w-[3.1rem] shrink-0 items-center justify-center rounded border px-1 py-0.5 font-mono text-xs font-semibold',
        METHOD_BADGE_CLASS[normalized] ?? NEUTRAL_BADGE_TONE_CLASS,
      )}
    >
      {normalized}
    </span>
  );
};

type ApiRouteListProps = {
  routes: AccessibleApiRouteItem[];
  value: string;
  method: DesignerApiOperationMethod;
  onSelect: (route: AccessibleApiRouteItem) => void;
  grouped?: boolean;
  activeIndex?: number;
  indexOffset?: number;
};

const ApiRouteList: React.FC<ApiRouteListProps> = ({
  routes,
  value,
  method,
  onSelect,
  grouped = true,
  activeIndex = -1,
  indexOffset = 0,
}) => {
  const groups = grouped ? groupAccessibleApiRoutes(routes) : [['', routes] as [string, AccessibleApiRouteItem[]]];
  let runningIndex = indexOffset;

  return (
    <div className="py-1">
      {groups.map(([folder, folderRoutes]) => (
        <div key={folder || 'routes'} className="mb-1 last:mb-0">
          {grouped && folder ? (
            <div className={cn('px-2 py-1', TYPE_EYEBROW_CLASS, TEXT_MUTED_CLASS)}>
              <bdi>{folder}</bdi>
            </div>
          ) : null}
          {folderRoutes.map((route) => {
            const itemIndex = runningIndex;
            runningIndex += 1;
            const isActive = normalizeApiEndpointPath(route.path) === normalizeApiEndpointPath(value)
              && normalizeApiEndpointMethod(route.method) === method;
            const isHighlighted = activeIndex === itemIndex;
            return (
              <NativeButton
                key={`${route.id}:${route.method}:${route.path}`}
                className={cn(
                  'flex w-full items-center gap-2 px-2 py-1.5 text-start transition-colors',
                  isActive || isHighlighted ? 'bg-primary-subtle' : 'hover:bg-primary-subtle',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onSelect(route)}
              >
                <MethodBadge method={route.method} />
                <span className={cn('min-w-0 flex-1 truncate font-mono text-xs', TEXT_DEFAULT_CLASS)}>
                  <bdi dir="ltr">{route.path}</bdi>
                </span>
                <span className={cn('max-w-[40%] shrink-0 truncate text-xs', TEXT_MUTED_CLASS)}>
                  <bdi>{route.name}</bdi>
                </span>
                {isActive ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-primary-600" aria-hidden />
                ) : null}
              </NativeButton>
            );
          })}
        </div>
      ))}
    </div>
  );
};

type BindingApiEndpointPickerProps = {
  value: string;
  method: DesignerApiOperationMethod;
  onChange: (endpoint: string) => void;
  onMethodChange: (method: DesignerApiOperationMethod) => void;
  /** Restrict the route list to specific HTTP methods (e.g. grids list with GET). */
  methodFilter?: readonly DesignerApiOperationMethod[];
  autoFocus?: boolean;
};

export const BindingApiEndpointPicker: React.FC<BindingApiEndpointPickerProps> = ({
  value,
  method,
  onChange,
  onMethodChange,
  methodFilter,
  autoFocus,
}) => {
  const { t, text } = useWizardText();
  const routesQuery = useAccessibleApiRoutesQuery();
  const [browseOpen, setBrowseOpen] = React.useState(false);
  const [browseSearch, setBrowseSearch] = React.useState('');
  const [inputFocused, setInputFocused] = React.useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = React.useState(-1);

  const trimmedValue = value.trim();
  const searchTerm = trimmedValue;

  const routes = React.useMemo(
    () => filterAccessibleApiRoutes(routesQuery.data ?? [], '', methodFilter),
    [methodFilter, routesQuery.data],
  );

  const matchedRoute = React.useMemo(
    () => findAccessibleApiRouteMatch(routes, value, method),
    [method, routes, value],
  );

  const inlineMatches = React.useMemo(() => (
    searchTerm.length > 0
      ? filterAccessibleApiRoutes(routes, searchTerm, methodFilter)
      : routes
  ), [searchTerm, methodFilter, routes]);

  const inlineSuggestions = React.useMemo(
    () => inlineMatches.slice(0, INLINE_SUGGESTION_LIMIT),
    [inlineMatches],
  );

  const browseMatches = React.useMemo(
    () => filterAccessibleApiRoutes(routes, browseSearch, methodFilter),
    [browseSearch, methodFilter, routes],
  );

  const showInlineSuggestions = !browseOpen && inputFocused;

  const showCustomPathOption = trimmedValue.length > 0 && !matchedRoute;

  const suggestionCount = (showCustomPathOption ? 1 : 0) + (
    searchTerm.length > 0 || inlineSuggestions.length > 0 ? inlineSuggestions.length : 0
  );

  const closeInlineSuggestions = React.useCallback(() => {
    setInputFocused(false);
    setActiveSuggestionIndex(-1);
  }, []);

  const handleSelectRoute = React.useCallback((route: AccessibleApiRouteItem) => {
    onChange(route.path);
    onMethodChange(normalizeApiEndpointMethod(route.method));
    setBrowseSearch('');
    setBrowseOpen(false);
    closeInlineSuggestions();
  }, [closeInlineSuggestions, onChange, onMethodChange]);

  const handleUseTypedPath = React.useCallback(() => {
    closeInlineSuggestions();
  }, [closeInlineSuggestions]);

  const openBrowsePanel = React.useCallback(() => {
    setBrowseSearch(trimmedValue);
    setBrowseOpen(true);
    closeInlineSuggestions();
  }, [closeInlineSuggestions, trimmedValue]);

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showInlineSuggestions || suggestionCount === 0) {
      if (event.key === 'ArrowDown' && trimmedValue.length > 0) {
        setInputFocused(true);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveSuggestionIndex((current) => (current + 1) % suggestionCount);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveSuggestionIndex((current) => (
        current <= 0 ? suggestionCount - 1 : current - 1
      ));
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      closeInlineSuggestions();
      return;
    }

    if (event.key === 'Enter' && activeSuggestionIndex >= 0) {
      event.preventDefault();
      if (showCustomPathOption && activeSuggestionIndex === 0) {
        handleUseTypedPath();
        return;
      }
      const routeIndex = showCustomPathOption
        ? activeSuggestionIndex - 1
        : activeSuggestionIndex;
      const route = inlineSuggestions[routeIndex];
      if (route) {
        handleSelectRoute(route);
      }
    }
  };

  React.useEffect(() => {
    setActiveSuggestionIndex(-1);
  }, [searchTerm, showInlineSuggestions]);

  const loading = (
    <div className="flex justify-center px-3 py-4">
      <WizardLoading>{t('designer.binding.connect.routesLoading')}</WizardLoading>
    </div>
  );
  const loadFailed = (
    <WizardNotice
      tone="error"
      className="px-3 py-3"
      action={(
        <AppButton type="button" intent="secondary" size="sm" onClick={() => { void routesQuery.refetch(); }}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          {t('errors.retry')}
        </AppButton>
      )}
    >
      {t('designer.binding.picker.loadFailed')}
    </WizardNotice>
  );
  const emptyLine = (message: string) => (
    <p className={cn('px-3 py-3 text-sm', TEXT_MUTED_CLASS)}>{message}</p>
  );

  const renderInlineSuggestions = () => {
    if (!showInlineSuggestions) {
      return null;
    }

    return (
      <div className={cn('overflow-hidden rounded-lg border', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
        <div className={cn('px-3 pb-1 pt-2 text-xs font-semibold', TEXT_MUTED_CLASS)}>
          {t(searchTerm.length > 0 ? 'designer.binding.picker.matching' : 'designer.binding.picker.pickOrType')}
        </div>

        {routesQuery.isLoading ? loading : routesQuery.isError ? loadFailed : (
          <div className="max-h-56 overflow-y-auto">
            {showCustomPathOption ? (
              <NativeButton
                className={cn(
                  'flex w-full items-center gap-2 px-2.5 py-2 text-start transition-colors',
                  activeSuggestionIndex === 0 ? 'bg-primary-subtle' : 'hover:bg-primary-subtle',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={handleUseTypedPath}
              >
                <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-primary-600 rtl:-scale-x-100" aria-hidden />
                <span className={cn('min-w-0 flex-1 text-xs', TEXT_DEFAULT_CLASS)}>
                  {fillWizardTemplate(t('designer.binding.picker.useTyped'), {
                    path: <WizardCode className="font-semibold">{method} {trimmedValue}</WizardCode>,
                  })}
                </span>
              </NativeButton>
            ) : null}

            {inlineSuggestions.length > 0 ? (
              <ApiRouteList
                routes={inlineSuggestions}
                value={value}
                method={method}
                onSelect={handleSelectRoute}
                grouped={searchTerm.length === 0}
                activeIndex={activeSuggestionIndex}
                indexOffset={showCustomPathOption ? 1 : 0}
              />
            ) : emptyLine(t(searchTerm.length > 0
              ? 'designer.binding.picker.noMatchTyped'
              : 'designer.binding.picker.noRoutes'))}

            {searchTerm.length > 0 && inlineMatches.length > INLINE_SUGGESTION_LIMIT ? (
              <NativeButton
                className="w-full px-2.5 py-2 text-start text-xs font-semibold text-primary-700 hover:bg-primary-subtle"
                onMouseDown={(event) => event.preventDefault()}
                onClick={openBrowsePanel}
              >
                {text('designer.binding.picker.browseAll', { count: inlineMatches.length })}
              </NativeButton>
            ) : null}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="w-[88px] shrink-0">
          <UiSelect
            size="sm"
            className={HERO_UI_FIELD_TOUCH_ROW_CLASS}
            ariaLabel={t('designer.binding.picker.method')}
            value={method}
            onChange={(event) => onMethodChange(normalizeApiEndpointMethod(event.target.value))}
          >
            {API_ENDPOINT_METHODS.map((entry) => (
              <option key={entry} value={entry}>{entry}</option>
            ))}
          </UiSelect>
        </div>

        <div className="min-w-0 flex-1">
          <UiInput
            size="sm"
            className={cn('min-w-0 w-full', HERO_UI_FIELD_TOUCH_ROW_CLASS)}
            placeholder="/api/users"
            ariaLabel={t('designer.binding.picker.path')}
            autoDir={false}
            dir="ltr"
            aria-expanded={showInlineSuggestions}
            aria-autocomplete="list"
            autoFocus={autoFocus}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onFocus={() => setInputFocused(true)}
            onBlur={() => {
              window.setTimeout(() => {
                setInputFocused(false);
                setActiveSuggestionIndex(-1);
              }, 150);
            }}
            onKeyDown={handleInputKeyDown}
          />
        </div>

        <AppButton
          type="button"
          intent={browseOpen ? 'toggle-on' : 'secondary'}
          size="sm"
          className="shrink-0"
          aria-expanded={browseOpen}
          onClick={() => {
            if (browseOpen) {
              setBrowseOpen(false);
              return;
            }
            openBrowsePanel();
          }}
        >
          <ListTree className="h-3.5 w-3.5" aria-hidden />
          {t('designer.binding.picker.browse')}
        </AppButton>
      </div>

      {renderInlineSuggestions()}

      {trimmedValue && !browseOpen && !showInlineSuggestions ? (
        matchedRoute ? (
          <p className="flex items-start gap-1.5 ps-[4px] text-xs text-emerald-700">
            <Check className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0">
              {fillWizardTemplate(t('designer.binding.picker.matches'), {
                name: <bdi className="font-semibold">{matchedRoute.name}</bdi>,
                folder: <bdi>{matchedRoute.folder}</bdi>,
              })}
            </span>
          </p>
        ) : (
          <p className="flex items-start gap-1.5 ps-[4px] text-xs text-amber-800">
            <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0">{t('designer.binding.picker.customPath')}</span>
          </p>
        )
      ) : null}

      {browseOpen ? (
        <div className={cn('overflow-hidden rounded-lg border', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
          <div className={cn('border-b px-1.5 py-1', BORDER_SUBTLE_CLASS)}>
            <AppSearchBox
              value={browseSearch}
              onChange={setBrowseSearch}
              placeholder={t('designer.binding.picker.searchPlaceholder')}
              ariaLabel={t('designer.binding.picker.searchAria')}
              className="!h-8 !border-0 !shadow-none"
            />
          </div>

          <div className="max-h-64 overflow-y-auto">
            {routesQuery.isLoading ? loading : routesQuery.isError ? loadFailed : routes.length === 0 ? (
              emptyLine(t('designer.binding.picker.noRoutes'))
            ) : browseMatches.length === 0 ? (
              emptyLine(text('designer.binding.picker.noMatch', { search: browseSearch.trim() }))
            ) : (
              <ApiRouteList
                routes={browseMatches}
                value={value}
                method={method}
                onSelect={handleSelectRoute}
              />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
