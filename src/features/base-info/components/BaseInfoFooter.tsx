import React from 'react';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { BaseInfoPageModel } from '../hooks/useBaseInfoPage';

type BaseInfoFooterProps = {
  page: BaseInfoPageModel;
};

const FooterCount: React.FC<{ value: number; label: string }> = ({ value, label }) => (
  <span className="inline-flex items-baseline gap-1">
    <span className="font-semibold tabular-nums text-slate-600">{value}</span>
    {label}
  </span>
);

export const BaseInfoFooter: React.FC<BaseInfoFooterProps> = ({ page }) => {
  const t = useCultureT();

  return (
    <div className="flex h-9 shrink-0 items-center gap-3 border-t border-slate-200 bg-slate-50 px-5 text-[11px] text-slate-500">
      <FooterCount value={page.rootCount} label={t(page.rootCount === 1 ? 'baseInfo.footer.rootNode' : 'baseInfo.footer.rootNodes')} />
      <span className="text-slate-300" aria-hidden="true">·</span>
      <FooterCount value={page.filteredTreeRows.length} label={t('baseInfo.footer.visible')} />
      {page.search.trim() ? (
        <>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <FooterCount value={page.totalLoaded} label={t('baseInfo.footer.loaded')} />
        </>
      ) : null}
    </div>
  );
};
