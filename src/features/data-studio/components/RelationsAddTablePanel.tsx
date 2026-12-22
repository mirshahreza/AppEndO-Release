import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Table2 } from 'lucide-react';
import type { EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  AppSearchBox,
  FloatingPanelShell,
  QueryErrorPanel,
  TOOLBOX_PANEL_SEARCH_HOST_CLASS,
} from '../../../shared/ui';
import {
  BORDER_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';
import {
  MODELER_FLOATING_PANEL_HEADER_CLASS,
  MODELER_FLOATING_PANEL_TITLE_CLASS,
  MODELER_PANEL_BORDER_RELATION_CLASS,
} from '../../../shared/data-studio/modelerChipStyles';
import { cn } from '../../../lib/utils';

type PeerModel = Pick<
  EdgeModelDefinition,
  'id' | 'objectName' | 'labels' | 'objectType' | 'columns'
>;

type RelationsAddTablePanelProps = {
  open: boolean;
  onClose: () => void;
  peerModels: ReadonlyArray<PeerModel>;
  /** Object names already present on the diagram. */
  presentObjectNames: ReadonlySet<string>;
  /** Set when the models did not load, so an empty list is not read as "nothing left". */
  loadError?: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
  isLoading?: boolean;
  zIndex?: number;
  onAdd: (objectNames: string[]) => void;
};

const PANEL_BOUNDS = {
  minWidth: 280,
  maxWidth: 480,
  minHeight: 320,
  maximizeInset: 24,
};

const dedupePeersByObjectName = (peers: ReadonlyArray<PeerModel>): PeerModel[] => {
  const byName = new Map<string, PeerModel>();
  for (const model of peers) {
    const key = model.objectName.trim().toLowerCase();
    if (!key || byName.has(key)) {
      continue;
    }
    byName.set(key, model);
  }
  return [...byName.values()].sort((left, right) => (
    (left.labels.title || left.objectName).localeCompare(right.labels.title || right.objectName)
  ));
};

export const RelationsAddTablePanel: React.FC<RelationsAddTablePanelProps> = ({
  open,
  onClose,
  peerModels,
  presentObjectNames,
  loadError = null,
  onRetry,
  isRetrying = false,
  isLoading = false,
  zIndex,
  onAdd,
}) => {
  const t = useOptionalCultureT();
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) {
      setSearch('');
    }
  }, [open]);

  const candidates = useMemo(
    () => dedupePeersByObjectName(peerModels).filter(
      (model) => !presentObjectNames.has(model.objectName),
    ),
    [peerModels, presentObjectNames],
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) {
      return candidates;
    }
    return candidates.filter((model) => {
      const title = (model.labels.title || '').toLowerCase();
      const objectName = model.objectName.toLowerCase();
      return title.includes(needle) || objectName.includes(needle);
    });
  }, [candidates, search]);

  return (
    <FloatingPanelShell
      open={open}
      onClose={onClose}
      title={t('dataStudio.relation.addTable')}
      titleIcon={<Table2 className="h-3.5 w-3.5 text-violet-600" />}
      bounds={PANEL_BOUNDS}
      defaultWidth={340}
      defaultHeight={440}
      initialPosition="center"
      dragFromHeaderOnly
      enableDrag
      enableResize
      enableMaximize
      enterScale={false}
      stackLayer={1}
      zIndex={zIndex}
      borderClassName={MODELER_PANEL_BORDER_RELATION_CLASS}
      headerClassName={MODELER_FLOATING_PANEL_HEADER_CLASS}
      titleClassName={MODELER_FLOATING_PANEL_TITLE_CLASS}
      headerBand={(
        <div className={TOOLBOX_PANEL_SEARCH_HOST_CLASS}>
          <AppSearchBox
            value={search}
            onChange={setSearch}
            placeholder={t('dataStudio.relation.addTable.searchPlaceholder')}
            ariaLabel={t('dataStudio.relation.addTable.search')}
            className="!min-h-0 gap-1.5 px-2 py-1 [&>svg:first-child]:h-3 [&>svg:first-child]:w-3"
          />
        </div>
      )}
    >
      <div className={cn('flex h-full min-h-0 flex-col', SURFACE_BG_CLASS)}>
        <div className="min-h-0 flex-1 overflow-auto">
          {loadError ? (
            <QueryErrorPanel message={loadError} onRetry={onRetry} isRetrying={isRetrying} />
          ) : isLoading ? (
            <p role="status" className={cn('px-3 py-8 text-center text-xs', TEXT_MUTED_CLASS)}>
              {t('dataStudio.relation.addTable.loading')}
            </p>
          ) : filtered.length === 0 ? (
            <div className={cn('px-3 py-8 text-center text-xs', TEXT_MUTED_CLASS)}>
              {candidates.length === 0
                ? t('dataStudio.relation.addTable.empty')
                : interpolateOperationsTemplate(
                  t('dataStudio.relation.addTable.noMatch'),
                  { query: `\u2068${search.trim()}\u2069` },
                )}
            </div>
          ) : (
            <ul className="flex flex-col">
              {filtered.map((model) => {
                const title = model.labels.title?.trim() || model.objectName;
                const showObjectName = title.toLowerCase() !== model.objectName.toLowerCase();
                return (
                  <li key={model.objectName}>
                    <button
                      type="button"
                      onClick={() => onAdd([model.objectName])}
                      className={cn(
                        'flex w-full items-center gap-2 border-b px-2.5 py-2 text-start transition-colors',
                        BORDER_SUBTLE_CLASS,
                        'hover:bg-violet-50/80 last:border-b-0',
                      )}
                    >
                      <Table2 className={cn('h-3.5 w-3.5 shrink-0', TEXT_SUBTLE_CLASS)} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className={cn('block truncate text-xs font-semibold', TEXT_STRONG_CLASS)}>
                          <bdi>{title}</bdi>
                        </span>
                        {showObjectName ? (
                          <span className={cn('block truncate font-mono text-xs', TEXT_MUTED_CLASS)}>
                            <bdi>{model.objectName}</bdi>
                          </span>
                        ) : null}
                      </span>
                      <Plus className="h-3.5 w-3.5 shrink-0 text-violet-500" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {candidates.length > 0 ? (
          <p className={cn('shrink-0 border-t px-2.5 py-1.5 text-xs rtl:pr-5', BORDER_SUBTLE_CLASS, TEXT_MUTED_CLASS)}>
            {t('dataStudio.relation.addTable.hint')}
          </p>
        ) : null}
      </div>
    </FloatingPanelShell>
  );
};
