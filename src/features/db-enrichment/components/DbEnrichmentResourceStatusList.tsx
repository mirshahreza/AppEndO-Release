import React from 'react';
import type { DbEnrichmentResourceStatus } from '../../../shared/api/contracts/db-enrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import { ActionTooltip } from '../../../shared/ui/ActionTooltip';
import {
  BADGE_BASE_CLASS,
  RESOURCE_LABEL_KEY,
  RESOURCE_REASON_LABEL_KEY,
  RESOURCE_STATE_BADGE_CLASS,
  RESOURCE_STATE_LABEL_KEY,
} from '../utils/dbEnrichmentLabels';

type DbEnrichmentResourceStatusListProps = {
  items: DbEnrichmentResourceStatus[];
};

/** #112 — which optional source a run could read, and why not: a skipped source is never silent. */
export const DbEnrichmentResourceStatusList: React.FC<DbEnrichmentResourceStatusListProps> = ({ items }) => {
  const t = useCultureT();
  if (items.length === 0) {
    return <p className="text-xs text-slate-400">{t('dbEnrichment.resource.none')}</p>;
  }
  return (
    <ul className="divide-y divide-slate-100" data-testid="db-enrichment-resource-status">
      {items.map((item) => (
        <li key={item.resource} className="flex min-h-9 items-center gap-2 py-1.5 text-xs">
          <span className="min-w-0 flex-1 truncate font-semibold text-slate-700">{t(RESOURCE_LABEL_KEY[item.resource])}</span>
          {item.count !== undefined ? (
            <span className="shrink-0 tabular-nums text-slate-400">{item.count}</span>
          ) : null}
          {item.reason ? (
            <ActionTooltip content={item.detail || t(RESOURCE_REASON_LABEL_KEY[item.reason])}>
              <span className="max-w-[16rem] shrink truncate text-slate-500">{t(RESOURCE_REASON_LABEL_KEY[item.reason])}</span>
            </ActionTooltip>
          ) : null}
          <span className={`${BADGE_BASE_CLASS} ${RESOURCE_STATE_BADGE_CLASS[item.state]}`}>
            {t(RESOURCE_STATE_LABEL_KEY[item.state])}
          </span>
        </li>
      ))}
    </ul>
  );
};
