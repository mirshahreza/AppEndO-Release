import * as React from 'react';
import { cn } from '../../lib/utils';
import {
  APP_TABLE_GRID_CARD_ACTIONS_CLASS,
  APP_TABLE_GRID_CARD_CLASS,
  DEVELOPMENT_CATALOG_CARD_GRID_INFORMATIONAL_TRACK_CLASS,
  DEVELOPMENT_CATALOG_CARD_GRID_TRACK_CLASS,
  LIST_PAGE_CARD_GRID_GUTTER_CLASS,
  GRID_ACTION_ACCESS_CLASS,
  ICON_ACTION_BUTTON_SM_CLASS,
  ICON_ACTION_DELETE_CLASS,
  ICON_ACTION_DUPLICATE_CLASS,
  ICON_ACTION_EDIT_CLASS,
  type ResponsiveCardGridDensity,
} from './surfaceClasses';
import { TYPE_CAPTION_CLASS, TYPE_IDENTIFIER_CLASS, TYPE_SECTION_TITLE_CLASS } from './typographyRoles';

/** Default catalog track host — `auto-fill` + 16rem floor (dense slugs / schema objects). */
export const DEVELOPMENT_CATALOG_CARD_GRID_CLASS = DEVELOPMENT_CATALOG_CARD_GRID_TRACK_CLASS;

const developmentCatalogCardGridTrackClass = (density: ResponsiveCardGridDensity): string => (
  density === 'informational'
    ? DEVELOPMENT_CATALOG_CARD_GRID_INFORMATIONAL_TRACK_CLASS
    : DEVELOPMENT_CATALOG_CARD_GRID_TRACK_CLASS
);

export type DevelopmentCatalogCardGridProps = {
  children: React.ReactNode;
  className?: string;
  /** `simple` for sparse identifier tiles; `informational` for metadata-heavy cards (e.g. data sources). */
  density?: ResponsiveCardGridDensity;
};

export const DevelopmentCatalogCardGrid: React.FC<DevelopmentCatalogCardGridProps> = ({
  children,
  className,
  density = 'simple',
}) => (
  <div
    className={cn(
      developmentCatalogCardGridTrackClass(density),
      LIST_PAGE_CARD_GRID_GUTTER_CLASS,
      className,
    )}
  >
    {children}
  </div>
);

export type DevelopmentCatalogCardProps = {
  children: React.ReactNode;
  className?: string;
  isActive?: boolean;
  isLoading?: boolean;
} & Omit<React.ComponentPropsWithoutRef<'article'>, 'children' | 'className'>;

export const DevelopmentCatalogCard: React.FC<DevelopmentCatalogCardProps> = ({
  children,
  className,
  isActive = false,
  isLoading = false,
  ...articleProps
}) => (
  <article
    {...articleProps}
    className={cn(
      APP_TABLE_GRID_CARD_CLASS,
      'group flex h-full min-w-0 flex-col',
      isActive && 'border-primary-500/35 bg-primary-subtle/25 shadow-md shadow-primary-500/20',
      isLoading && 'opacity-70',
      className,
    )}
  >
    {children}
  </article>
);

export type DevelopmentCatalogCardTitleTone = 'label' | 'identifier';

export type DevelopmentCatalogCardHeaderProps = {
  title: string;
  /** `identifier` for table/function/slug names; `label` for human titles. */
  titleTone?: DevelopmentCatalogCardTitleTone;
  onTitleClick?: () => void;
  titleAction?: React.ReactNode;
  /** Optional always-visible markers on the title row end. Type badges belong in the footer. */
  trailing?: React.ReactNode;
};

const catalogCardTitleClass = (titleTone: DevelopmentCatalogCardTitleTone) =>
  cn(
    'min-w-0 flex-1 truncate text-start leading-snug text-slate-900',
    titleTone === 'identifier' ? TYPE_IDENTIFIER_CLASS : TYPE_SECTION_TITLE_CLASS,
  );

export const DevelopmentCatalogCardHeader: React.FC<DevelopmentCatalogCardHeaderProps> = ({
  title,
  titleTone = 'label',
  onTitleClick,
  titleAction,
  trailing,
}) => (
  <div className="flex min-w-0 items-center justify-between gap-1">
    {onTitleClick ? (
      <button
        type="button"
        className={cn(catalogCardTitleClass(titleTone), 'hover:text-primary-700')}
        title={title}
        onClick={onTitleClick}
      >
        {titleTone === 'identifier' ? <span dir="ltr">{title}</span> : title}
      </button>
    ) : (
      <span className={catalogCardTitleClass(titleTone)} title={title}>
        {titleTone === 'identifier' ? <span dir="ltr">{title}</span> : title}
      </span>
    )}
    {titleAction || trailing ? (
      <div className="flex shrink-0 items-center gap-1">
        {titleAction ? (
          <div className="pointer-events-none flex shrink-0 items-center opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
            {titleAction}
          </div>
        ) : null}
        {trailing}
      </div>
    ) : null}
  </div>
);

export type DevelopmentCatalogCardBadgeProps = {
  children: React.ReactNode;
  className?: string;
} & Omit<React.ComponentPropsWithoutRef<'span'>, 'children' | 'className'>;

export const DevelopmentCatalogCardBadge: React.FC<DevelopmentCatalogCardBadgeProps> = ({
  children,
  className,
  ...spanProps
}) => (
  <span
    {...spanProps}
    className={cn(
      'inline-flex h-5 shrink-0 items-center justify-center rounded px-1.5 text-[10px] font-bold uppercase tracking-wide border leading-none',
      className,
    )}
  >
    {children}
  </span>
);

export type DevelopmentCatalogCardPathProps = {
  children: React.ReactNode;
};

export const DevelopmentCatalogCardPath: React.FC<DevelopmentCatalogCardPathProps> = ({ children }) => (
  <p className="mt-0.5 truncate font-mono text-xs leading-snug text-slate-600" title={typeof children === 'string' ? children : undefined}>
    <bdi dir="ltr">{children}</bdi>
  </p>
);

export type DevelopmentCatalogCardFooterProps = {
  date: string;
  badge?: React.ReactNode;
  children?: React.ReactNode;
};

export const DevelopmentCatalogCardFooter: React.FC<DevelopmentCatalogCardFooterProps> = ({
  date,
  badge,
  children,
}) => (
  <div className={cn(APP_TABLE_GRID_CARD_ACTIONS_CLASS, 'justify-between')}>
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <span className={cn('min-w-0 truncate leading-none text-slate-600', TYPE_CAPTION_CLASS)} title={date}>
        {date}
      </span>
      {badge ? (
        <span className="inline-flex h-5 min-w-[4.5rem] shrink-0 items-center justify-start">
          {badge}
        </span>
      ) : null}
    </div>
    {children ? (
      <div className="pointer-events-none flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100">
        {children}
      </div>
    ) : null}
  </div>
);

export type DevelopmentCatalogIconActionProps = {
  'aria-label': string;
  title?: string;
  disabled?: boolean;
  intent: 'duplicate' | 'delete' | 'access' | 'settings';
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
};

export const DevelopmentCatalogIconAction: React.FC<DevelopmentCatalogIconActionProps> = ({
  'aria-label': ariaLabel,
  title,
  disabled = false,
  intent,
  onClick,
  children,
}) => (
  <button
    type="button"
    className={cn(
      ICON_ACTION_BUTTON_SM_CLASS,
      // Touch tiers show the actions at rest, so each one gets a full-size target.
      '[@media(hover:none)]:h-8 [@media(hover:none)]:w-8',
      intent === 'delete'
        ? ICON_ACTION_DELETE_CLASS
        : intent === 'access'
          ? GRID_ACTION_ACCESS_CLASS
          : intent === 'settings'
            ? ICON_ACTION_EDIT_CLASS
            : ICON_ACTION_DUPLICATE_CLASS,
    )}
    aria-label={ariaLabel}
    title={title ?? ariaLabel}
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </button>
);
