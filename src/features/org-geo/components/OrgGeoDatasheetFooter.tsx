import React from 'react';
import type { ScopedBaseInfoTreeModel } from '../hooks/useScopedBaseInfoTree';
import { useCultureT } from '../../../core/culture/CultureContext';

type OrgGeoDatasheetFooterProps = {
  page: ScopedBaseInfoTreeModel;
};

const FooterCount: React.FC<{ value: number; label: string }> = ({ value, label }) => (
  <span className="inline-flex items-baseline gap-1">
    <span className="font-semibold tabular-nums text-slate-600">{value}</span>
    {label}
  </span>
);

export const OrgGeoDatasheetFooter: React.FC<OrgGeoDatasheetFooterProps> = ({ page }) => {
  const t = useCultureT();
  return (
    <div className="flex h-9 shrink-0 items-center gap-3 border-t border-slate-200 bg-slate-50 px-5 text-[11px] text-slate-500">
      <FooterCount value={page.rootCount} label={t('orgGeo.datasheet.rootNodes')} />
      <span className="text-slate-300" aria-hidden="true">·</span>
      <FooterCount value={page.filteredTreeRows.length} label={t('orgGeo.datasheet.visible')} />
      {page.search.trim() ? (
        <>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <FooterCount value={page.totalLoaded} label={t('orgGeo.datasheet.loaded')} />
        </>
      ) : null}
    </div>
  );
};
