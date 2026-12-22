import React from 'react';
import { ImageIcon, Save, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { NavigationIcon } from '../../../shared/lib/navigationIcons/NavigationIcon';
import { formatNavigationIconRefLabel } from '../../../shared/lib/navigationIcons/navigationIconRef';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { AppButton, FormField } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

/** The floating window fills the screen on a phone; its own size applies from `sm` up. */
export const PROPERTIES_PANEL_SHELL_CLASS =
  'max-sm:!inset-0 max-sm:!h-full max-sm:!w-full';

export const PROPERTIES_FIELD_GRID_CLASS =
  'grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2';

export const PropertiesPanelFooter: React.FC<{
  onCancel: () => void;
  onSave: () => void;
}> = ({ onCancel, onSave }) => {
  const t = useOptionalCultureT();
  return (
    <div className="flex w-full items-center justify-end gap-2 px-3 py-2">
      <AppButton type="button" intent="cancel" size="sm" onClick={onCancel}>
        <X className="h-3.5 w-3.5" />
        {t('actions.cancel')}
      </AppButton>
      <AppButton type="button" intent="primary" size="sm" onClick={onSave}>
        <Save className="h-3.5 w-3.5" />
        {t('actions.save')}
      </AppButton>
    </div>
  );
};

/** Form at the start, read-only facts at the end; stacked on a phone. */
export const PropertiesPanelBody: React.FC<{
  children: React.ReactNode;
  summary: React.ReactNode;
}> = ({ children, summary }) => {
  const t = useOptionalCultureT();
  return (
    <div
      className={cn(
        'flex h-full min-h-0 flex-col overflow-y-auto sm:flex-row sm:overflow-hidden',
        SURFACE_BG_CLASS,
      )}
    >
      <div
        className="flex min-w-0 shrink-0 flex-col gap-3 overflow-x-hidden px-4 py-3 sm:min-h-0 sm:flex-1 sm:overflow-y-auto"
        data-floating-panel-drag-exclude
      >
        {children}
      </div>
      <aside
        className={cn(
          'flex min-w-0 shrink-0 flex-col gap-3 border-t px-4 py-3 sm:w-1/4 sm:overflow-y-auto sm:border-s sm:border-t-0',
          BORDER_DEFAULT_CLASS,
        )}
      >
        <h3 className={cn('text-xs font-semibold', TEXT_STRONG_CLASS)}>{t('dataStudio.props.summary')}</h3>
        <dl className="flex flex-col gap-3">{summary}</dl>
      </aside>
    </div>
  );
};

/** One fact. `code` marks technical text: it stays left to right in every language. */
export const PropertiesSummaryItem: React.FC<{
  label: string;
  value: string | ReadonlyArray<string>;
  code?: boolean;
}> = ({ label, value, code = false }) => {
  const lines = (typeof value === 'string' ? [value] : value).filter(Boolean);
  return (
    <div className="flex min-w-0 flex-col gap-0.5 text-xs">
      <dt className={TEXT_MUTED_CLASS}>{label}</dt>
      <dd className={cn('min-w-0 break-words font-semibold', TEXT_STRONG_CLASS)}>
        {lines.length === 0 ? '—' : lines.map((line) => (
          <div key={line}>
            <bdi dir={code ? 'ltr' : undefined} className={code ? 'font-mono' : undefined}>{line}</bdi>
          </div>
        ))}
      </dd>
    </div>
  );
};

export const PropertiesIconField: React.FC<{
  icon: string;
  hint: string;
  iconClassName: string;
  onChoose: () => void;
  onClear: () => void;
}> = ({ icon, hint, iconClassName, onChoose, onClear }) => {
  const t = useOptionalCultureT();
  const iconRef = icon.trim();
  return (
    <FormField label={t('dataStudio.modeler.general.icon')} hint={hint} className="w-auto shrink-0">
      <div className="flex items-center gap-1.5">
        <AppButton
          type="button"
          size="sm"
          intent="secondary"
          className="h-8 w-8 shrink-0 !px-0"
          aria-label={iconRef
            ? interpolateOperationsTemplate(t('dataStudio.props.iconFor'), {
              name: formatNavigationIconRefLabel(iconRef),
            })
            : t('dataStudio.generalEdit.chooseIcon')}
          onClick={onChoose}
        >
          {iconRef
            ? <NavigationIcon iconRef={iconRef} className={cn('h-4 w-4', iconClassName)} />
            : <ImageIcon className={cn('h-3.5 w-3.5', iconClassName)} aria-hidden="true" />}
        </AppButton>
        {iconRef ? (
          <AppButton
            type="button"
            size="sm"
            intent="secondary"
            className="h-8 w-8 shrink-0 !px-0"
            aria-label={t('dataStudio.generalEdit.clearIcon')}
            onClick={onClear}
          >
            <X className="h-3.5 w-3.5" />
          </AppButton>
        ) : null}
      </div>
    </FormField>
  );
};
