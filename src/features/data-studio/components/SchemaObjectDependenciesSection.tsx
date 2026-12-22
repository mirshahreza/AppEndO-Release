import React from 'react';
import {
  ArrowRight,
  Database,
  Eye,
  FunctionSquare,
  Link2,
  Table2,
  TableProperties,
  Workflow,
} from 'lucide-react';
import type {
  SchemaObjectDependencyItem,
  SchemaObjectDependencyKind,
} from '../../../shared/api/contracts/data-sources/schemaObjectDependencies';
import { useSchemaObjectDependenciesQuery } from '../../../shared/api/queries/data-sources';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { FormSection, QueryErrorPanel, SectionEmptyState } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';
import { MODELER_CAPTION_CLASS } from '../../../shared/data-studio/modelerChipStyles';
import {
  DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS,
  resolveDataStudioExplorerObjectKindFromDependencyKind,
  resolveExplorerSchemaQuery,
} from '../lib/explorerObjectKinds';
import type { DataStudioExplorerObjectKind } from '../types';
import { formatActionError } from '../lib/dialogMessage';

type SchemaObjectDependenciesSectionProps = {
  dataSourceId: string;
  objectName: string;
  objectKind: DataStudioExplorerObjectKind;
  onOpenObject: (item: SchemaObjectDependencyItem) => void;
  resolveObjectHref: (item: SchemaObjectDependencyItem) => string;
  enabled?: boolean;
  chrome?: 'section' | 'none';
  layout?: 'stack' | 'columns';
};

const DEPENDENCY_KIND_ICON: Record<
  SchemaObjectDependencyKind,
  React.ComponentType<{ className?: string }>
> = {
  TABLE: Table2,
  VIEW: Eye,
  STORED_PROCEDURE: Workflow,
  SCALAR_FUNCTION: FunctionSquare,
  TABLE_VALUED_FUNCTION: TableProperties,
  UNKNOWN: Database,
};

/** Identity / technical / relation hues on icons and labels only — no object fills. */
const DEPENDENCY_KIND_COLOR: Record<SchemaObjectDependencyKind, string> = {
  TABLE: 'text-indigo-600',
  VIEW: 'text-cyan-600',
  STORED_PROCEDURE: 'text-violet-600',
  SCALAR_FUNCTION: 'text-emerald-600',
  TABLE_VALUED_FUNCTION: 'text-teal-600',
  UNKNOWN: TEXT_MUTED_CLASS,
};

const COLUMN_TONE = {
  depends: {
    title: 'text-indigo-700',
    badge: 'bg-indigo-100 text-indigo-700',
    accent: 'bg-indigo-500',
  },
  usedBy: {
    title: 'text-emerald-700',
    badge: 'bg-emerald-100 text-emerald-700',
    accent: 'bg-emerald-500',
  },
} as const;

type ColumnToneKey = keyof typeof COLUMN_TONE;

const dependencyKindLabelKey = (item: SchemaObjectDependencyItem): string => {
  const explorerKind = resolveDataStudioExplorerObjectKindFromDependencyKind(item.objectKind);
  return explorerKind ? DATA_STUDIO_EXPLORER_OBJECT_KIND_SINGULAR_LABEL_KEYS[explorerKind] : 'dataStudio.dependencies.object';
};

const detailsToneClass = (details?: string | null): string => {
  const value = details?.trim().toLowerCase() ?? '';
  if (!value) {
    return '';
  }
  if (value.includes('foreign key')) {
    return 'text-amber-700';
  }
  if (value.includes('referenced')) {
    return 'text-cyan-700';
  }
  return TEXT_MUTED_CLASS;
};

const DependencyItemLink: React.FC<{
  item: SchemaObjectDependencyItem;
  onOpenObject: (item: SchemaObjectDependencyItem) => void;
  resolveObjectHref: (item: SchemaObjectDependencyItem) => string;
}> = ({ item, onOpenObject, resolveObjectHref }) => {
  const t = useOptionalCultureT();
  const KindIcon = DEPENDENCY_KIND_ICON[item.objectKind];
  const kindColor = DEPENDENCY_KIND_COLOR[item.objectKind];
  const details = item.details?.trim() ?? '';

  return (
    <a
      href={resolveObjectHref(item)}
      className={cn(
        'group flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2',
        BORDER_DEFAULT_CLASS,
        SURFACE_BG_CLASS,
        'transition hover:border-indigo-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
      )}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }
        event.preventDefault();
        onOpenObject(item);
      }}
    >
      <span className="flex min-w-0 flex-1 items-start gap-2">
        <KindIcon className={cn('mt-0.5 h-3.5 w-3.5 shrink-0', kindColor)} />
        <span className="min-w-0 flex-1">
          <span className={cn('block break-all font-mono text-xs font-semibold', kindColor)}>
            <bdi>{item.objectName}</bdi>
          </span>
          <span className={cn(MODELER_CAPTION_CLASS, 'mt-0.5 block truncate')}>
            <span className={kindColor}>{t(dependencyKindLabelKey(item))}</span>
            {details ? (
              <>
                {' · '}
                <span className={detailsToneClass(details)}><bdi>{details}</bdi></span>
              </>
            ) : null}
          </span>
        </span>
      </span>
      <ArrowRight className={cn('h-3.5 w-3.5 shrink-0 transition group-hover:opacity-80 rtl:rotate-180', kindColor)} />
    </a>
  );
};

const DependencyList: React.FC<{
  title: string;
  tone: ColumnToneKey;
  items: SchemaObjectDependencyItem[];
  onOpenObject: (item: SchemaObjectDependencyItem) => void;
  resolveObjectHref: (item: SchemaObjectDependencyItem) => string;
}> = ({ title, tone, items, onOpenObject, resolveObjectHref }) => {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-2">
      <p className={cn('ps-[4px] text-xs font-semibold uppercase tracking-wider', COLUMN_TONE[tone].title)}>
        {title}
      </p>
      <div className="flex flex-col gap-1.5">
        {items.map((item) => (
          <DependencyItemLink
            key={`${item.objectKind}:${item.objectName}`}
            item={item}
            onOpenObject={onOpenObject}
            resolveObjectHref={resolveObjectHref}
          />
        ))}
      </div>
    </div>
  );
};

const DependencyColumn: React.FC<{
  title: string;
  tone: ColumnToneKey;
  items: SchemaObjectDependencyItem[];
  isLoading: boolean;
  divided?: boolean;
  onOpenObject: (item: SchemaObjectDependencyItem) => void;
  resolveObjectHref: (item: SchemaObjectDependencyItem) => string;
}> = ({ title, tone, items, isLoading, divided = false, onOpenObject, resolveObjectHref }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const colors = COLUMN_TONE[tone];

  return (
    <section
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
        SURFACE_BG_CLASS,
        BORDER_DEFAULT_CLASS,
        divided && 'border-t md:border-t-0 md:border-s',
      )}
    >
      <div className={cn('relative flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2', BORDER_DEFAULT_CLASS)}>
        <span className={cn('pointer-events-none absolute inset-y-0 start-0 w-0.5', colors.accent)} aria-hidden />
        <p className={cn('text-xs font-semibold uppercase tracking-wider', colors.title)}>
          {title}
        </p>
        <span className={cn(
          'inline-flex min-w-[1.125rem] items-center justify-center rounded-full px-1.5 py-px text-xs font-semibold leading-none',
          colors.badge,
        )}>
          {isLoading ? '…' : items.length.toLocaleString(locale)}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {isLoading ? (
          <p className={MODELER_CAPTION_CLASS}>{t('dataStudio.dependencies.loading')}</p>
        ) : items.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            {items.map((item) => (
              <DependencyItemLink
                key={`${item.objectKind}:${item.objectName}`}
                item={item}
                onOpenObject={onOpenObject}
                resolveObjectHref={resolveObjectHref}
              />
            ))}
          </div>
        ) : (
          <SectionEmptyState>{t('dataStudio.dependencies.empty')}</SectionEmptyState>
        )}
      </div>
    </section>
  );
};

export const SchemaObjectDependenciesSection: React.FC<SchemaObjectDependenciesSectionProps> = ({
  dataSourceId,
  objectName,
  objectKind,
  onOpenObject,
  resolveObjectHref,
  enabled = true,
  chrome = 'section',
  layout = 'stack',
}) => {
  const t = useOptionalCultureT();
  const schemaQuery = resolveExplorerSchemaQuery(objectKind);
  const dependenciesQuery = useSchemaObjectDependenciesQuery(
    dataSourceId,
    schemaQuery.objectType,
    objectName,
    schemaQuery.functionKind,
    enabled && Boolean(dataSourceId && objectName),
  );

  const error = dependenciesQuery.error
    ? formatActionError(dependenciesQuery.error, t, 'dataStudio.dependencies.loadFailed')
    : null;
  const dependencies = dependenciesQuery.data?.dependencies ?? [];
  const dependents = dependenciesQuery.data?.dependents ?? [];
  const isColumns = layout === 'columns';
  const isLoading = dependenciesQuery.isLoading;

  const body = (
    <div className={cn(
      'flex min-h-0 flex-col',
      isColumns ? 'h-full flex-1' : 'gap-3',
    )}>
      {!isLoading && error ? (
        <QueryErrorPanel
          message={error}
          onRetry={() => { void dependenciesQuery.refetch(); }}
          isRetrying={dependenciesQuery.isFetching}
        />
      ) : null}

      {isColumns && (isLoading || !error) ? (
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <DependencyColumn
            title={t('dataStudio.dependencies.dependsOn')}
            tone="depends"
            items={dependencies}
            isLoading={isLoading}
            onOpenObject={onOpenObject}
            resolveObjectHref={resolveObjectHref}
          />
          <DependencyColumn
            title={t('dataStudio.dependencies.usedBy')}
            tone="usedBy"
            items={dependents}
            isLoading={isLoading}
            divided
            onOpenObject={onOpenObject}
            resolveObjectHref={resolveObjectHref}
          />
        </div>
      ) : null}

      {!isLoading && !error && !isColumns ? (
        <>
          <DependencyList
            title={t('dataStudio.dependencies.dependsOn')}
            tone="depends"
            items={dependencies}
            onOpenObject={onOpenObject}
            resolveObjectHref={resolveObjectHref}
          />
          <DependencyList
            title={t('dataStudio.dependencies.usedBy')}
            tone="usedBy"
            items={dependents}
            onOpenObject={onOpenObject}
            resolveObjectHref={resolveObjectHref}
          />
        </>
      ) : null}

      {!isLoading && !error && !isColumns
        && dependencies.length === 0
        && dependents.length === 0 ? (
          <SectionEmptyState>{t('dataStudio.dependencies.empty')}</SectionEmptyState>
        ) : null}
    </div>
  );

  if (chrome === 'none') {
    return body;
  }

  return (
    <FormSection
      title={t('dataStudio.modeler.dependencies')}
      headerExtra={<Link2 className={cn('h-3.5 w-3.5', TEXT_SUBTLE_CLASS)} />}
    >
      {body}
    </FormSection>
  );
};
