import React, { useEffect, useRef, useState } from 'react';
import type { DataSourceRecord } from '../../../shared/api/contracts/data-sources/types';
import { useDbEnrichmentReviewQuery } from '../../../shared/api/queries/dbEnrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import { QueryErrorPanel, TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SUBTLE_CLASS, UiKbd } from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { DbEnrichmentReviewCard, type DbEnrichmentReviewCardShortcuts } from './DbEnrichmentReviewCard';

const SHORTCUTS: Array<{ keys: string[]; labelKey: string }> = [
  { keys: ['J'], labelKey: 'dbEnrichment.review.shortcut.next' },
  { keys: ['K'], labelKey: 'dbEnrichment.review.shortcut.previous' },
  { keys: ['A'], labelKey: 'dbEnrichment.review.shortcut.answer' },
  { keys: ['C'], labelKey: 'dbEnrichment.review.shortcut.confirm' },
  { keys: ['R'], labelKey: 'dbEnrichment.review.shortcut.retry' },
  { keys: ['D'], labelKey: 'dbEnrichment.review.shortcut.dismiss' },
  { keys: ['Ctrl', 'Enter'], labelKey: 'dbEnrichment.review.shortcut.send' },
];

const isTyping = (target: EventTarget | null): boolean => (
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
);

/**
 * #112 Phase 3 — the Review tab: open questions as cards, the most worth a person's time first,
 * similar ones grouped; worked through with the mouse or the keyboard.
 */
export const DbEnrichmentReviewTab: React.FC<{ dataSource: DataSourceRecord }> = ({ dataSource }) => {
  const t = useCultureT();
  const query = useDbEnrichmentReviewQuery(dataSource.id);
  const groups = query.data?.groups ?? [];
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const shortcutsRef = useRef<DbEnrichmentReviewCardShortcuts | null>(null);

  // Where the focused card stood: when it is settled and leaves the queue, the card that takes its place gets the focus.
  const activeIndexRef = useRef(0);
  useEffect(() => {
    const index = groups.findIndex((group) => group.key === activeKey);
    if (index >= 0) {
      activeIndexRef.current = index;
      return;
    }
    setActiveKey(groups.length === 0 ? null : groups[Math.min(activeIndexRef.current, groups.length - 1)].key);
  }, [groups, activeKey]);

  const move = (step: number) => {
    if (groups.length === 0) return;
    const index = Math.max(0, groups.findIndex((group) => group.key === activeKey));
    const next = groups[Math.min(groups.length - 1, Math.max(0, index + step))];
    setActiveKey(next.key);
    document.querySelector(`[data-testid="db-enrichment-review-card-${CSS.escape(next.key)}"]`)?.scrollIntoView?.({ block: 'nearest' });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const shortcuts = shortcutsRef.current;
    const handlers: Record<string, () => void> = {
      j: () => move(1),
      arrowdown: () => move(1),
      k: () => move(-1),
      arrowup: () => move(-1),
      a: () => shortcuts?.focusAnswer(),
      c: () => shortcuts?.confirm(),
      r: () => shortcuts?.retry(),
      d: () => shortcuts?.dismiss(),
    };
    const handler = handlers[key];
    if (!handler) return;
    event.preventDefault();
    handler();
  };

  if (query.isLoading) {
    return <div className={cn('flex h-40 items-center justify-center text-sm', TEXT_SUBTLE_CLASS)}>{t('dbEnrichment.review.loading')}</div>;
  }
  if (query.error) {
    return (
      <QueryErrorPanel
        message={t('dbEnrichment.review.loadFailed')}
        detail={query.error instanceof Error ? query.error.message : String(query.error)}
        onRetry={() => void query.refetch()}
        isRetrying={query.isFetching}
      />
    );
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3 outline-none"
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label={t('dbEnrichment.review.aria')}
      data-testid="db-enrichment-review"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className={cn('text-sm font-semibold', TEXT_DEFAULT_CLASS)} data-testid="db-enrichment-review-summary">
          {t('dbEnrichment.review.summary')
            .replace('{open}', String(query.data?.openQuestions ?? 0))
            .replace('{groups}', String(groups.length))}
        </p>
        <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs', TEXT_MUTED_CLASS)} aria-label={t('dbEnrichment.review.shortcuts')}>
          {SHORTCUTS.map((shortcut) => (
            <span key={shortcut.labelKey} className="inline-flex items-center gap-1">
              <UiKbd keys={shortcut.keys} />
              {t(shortcut.labelKey)}
            </span>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <div className={cn('flex h-40 items-center justify-center text-sm', TEXT_SUBTLE_CLASS)}>{t('dbEnrichment.review.empty')}</div>
      ) : (
        <div className="flex flex-col gap-3 pb-4">
          {groups.map((group) => (
            <DbEnrichmentReviewCard
              key={group.key}
              dataSourceId={dataSource.id}
              group={group}
              active={group.key === activeKey}
              onActivate={() => setActiveKey(group.key)}
              shortcutsRef={shortcutsRef}
            />
          ))}
        </div>
      )}
    </div>
  );
};
