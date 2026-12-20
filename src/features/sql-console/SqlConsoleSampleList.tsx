import React from 'react';
import { ShieldCheck, Table2, Users } from 'lucide-react';
import { useCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import { pageGuideLocalProps } from '../../shared/ui/shell/pageGuide/pageGuideChrome';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../shared/ui/neutralTones';
import type { SqlConsoleSampleQuery } from './sqlConsoleSampleQueries';

const SAMPLE_ICONS: Record<string, { Icon: typeof Table2; className: string }> = {
  'list-tables': { Icon: Table2, className: 'text-cyan-600' },
  'platform-users': { Icon: Users, className: 'text-indigo-600' },
  'users-and-roles': { Icon: ShieldCheck, className: 'text-emerald-600' },
};

type SqlConsoleSampleListProps = {
  samples: SqlConsoleSampleQuery[];
  onPick: (sql: string) => void;
};

export const SqlConsoleSampleList: React.FC<SqlConsoleSampleListProps> = ({
  samples,
  onPick,
}) => {
  const t = useCultureT();
  if (samples.length === 0) {
    return null;
  }

  return (
    <div
      className="flex h-full flex-col gap-3 overflow-y-auto p-6"
      {...pageGuideLocalProps(
        t('sqlConsole.samples.heading'),
        t('sqlConsole.samples.guideHint'),
        30,
      )}
    >
      <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('sqlConsole.samples.emptyHint')}</p>
      <p className={`text-sm font-semibold ${TEXT_SECONDARY_CLASS}`}>{t('sqlConsole.samples.heading')}</p>
      <ul className="flex max-w-xl flex-col gap-2">
        {samples.map((sample) => {
          const icon = SAMPLE_ICONS[sample.id] ?? { Icon: Table2, className: 'text-slate-500' };
          const title = t(sample.titleKey);
          return (
            <li key={sample.id}>
              <button
                type="button"
                onClick={() => onPick(sample.sql)}
                aria-label={t('sqlConsole.samples.loadAriaLabel').replace('{title}', title)}
                className="flex w-full items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-start transition-colors hover:bg-slate-50"
              >
                <icon.Icon aria-hidden className={cn('mt-0.5 h-4 w-4 shrink-0', icon.className)} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800">{title}</span>
                  <span className="block text-xs text-slate-500">{t(sample.hintKey)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
