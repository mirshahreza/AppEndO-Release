import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS } from '../../../shared/ui';
import { tierUsesCardLayout } from '../../../shared/lib/appTableGridPresentation';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';

/** Dialog header: icon, title and, when the dialog is about one object, its technical name. */
export const DialogHeaderTitle: React.FC<{
  icon: LucideIcon;
  iconClassName?: string;
  title: string;
  name?: string | null;
}> = ({ icon: Icon, iconClassName = 'text-indigo-600', title, name }) => (
  // On a phone the name wraps to its own line. When space is short the name gives way, not the title.
  <span className="flex min-w-0 flex-wrap items-center gap-x-2 sm:flex-nowrap">
    <span className="flex min-w-0 max-w-full items-center gap-2 sm:shrink-0">
      <Icon className={cn('h-4 w-4 shrink-0', iconClassName)} aria-hidden="true" />
      <span className="min-w-0 truncate">{title}</span>
    </span>
    {name ? (
      <>
        <span className={cn(DIALOG_PRIMARY_HEADER_SEPARATOR_CLASS, 'hidden shrink-0 sm:block')} aria-hidden="true" />
        <bdi dir="ltr" title={name} className="min-w-0 max-w-full truncate font-mono font-semibold text-indigo-600">{name}</bdi>
      </>
    ) : null}
  </span>
);

const CARD_LIST_CHROME = { margin: 0, borderWidth: 0, cardListHostClassName: 'flex flex-col gap-2' } as const;

/** Small editable tables: as cards on a phone, the cards are enough and the outer grid frame goes away. */
export const useDialogTableChrome = (): Partial<typeof CARD_LIST_CHROME> => (
  tierUsesCardLayout(useViewportTier(), 'tablet') ? CARD_LIST_CHROME : {}
);

/** Failed load or save, read out when it appears. */
export const DialogErrorText: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => (
  <p role="alert" className={cn('text-xs text-rose-700', className)}>{children}</p>
);

export const ignoreClose = (): void => undefined;

/** `table.column → table.column`; always read left to right, also in right-to-left languages. */
export const ColumnMappingText: React.FC<{
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
}> = ({ fromTable, fromColumn, toTable, toColumn }) => (
  <bdi dir="ltr" className="break-all font-mono">
    {`${fromTable}.${fromColumn} → ${toTable}.${toColumn}`}
  </bdi>
);

/** Label / value rows of a read-only summary. */
export const DialogFactList: React.FC<{
  items: ReadonlyArray<{ label: string; value: React.ReactNode }>;
}> = ({ items }) => (
  <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-y-2">
    {items.map((item) => (
      <React.Fragment key={item.label}>
        <dt className={TEXT_MUTED_CLASS}>{item.label}</dt>
        <dd className={cn('min-w-0 font-semibold', TEXT_STRONG_CLASS)}>{item.value}</dd>
      </React.Fragment>
    ))}
  </dl>
);
