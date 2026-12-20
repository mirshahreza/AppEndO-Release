import React from 'react';
import { AppButton, QueryErrorPanel } from '../../../shared/ui';
import {
  IDEA_MATURITY_VALUES,
  type ProductIdeaListItem,
} from '../../../shared/api/contracts/idea-foundry/types';
import { useCultureT } from '../../../core/culture/CultureContext';
import { IDEA_MATURITY_CHROME, IDEA_MATURITY_LABEL_KEYS } from '../ideaFoundryCatalog';
import { IdeaFoundryCard } from './IdeaFoundryCard';

type IdeaFoundryBoardProps = {
  items: ProductIdeaListItem[];
  isLoading: boolean;
  loadError: string | null;
  onRetry: () => void;
  isRetrying: boolean;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onScroll?: React.UIEventHandler<HTMLDivElement>;
};

export const IdeaFoundryBoard: React.FC<IdeaFoundryBoardProps> = ({
  items,
  isLoading,
  loadError,
  onRetry,
  isRetrying,
  onCreate,
  onOpen,
  onScroll,
}) => {
  const t = useCultureT();
  return (
  <div className="min-h-0 flex-1 overflow-auto" data-testid="idea-foundry-board" onScroll={onScroll}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 pb-1 pt-2">
      <p className="text-xs font-normal text-slate-500">
        {t('ideaFoundry.board.legend')}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {IDEA_MATURITY_VALUES.map((maturity) => (
          <span key={maturity} className="inline-flex items-center gap-1 text-xs font-normal text-slate-600">
            <span className={`h-2 w-2 rounded-sm ${IDEA_MATURITY_CHROME[maturity].barClass}`} aria-hidden />
            {t(IDEA_MATURITY_LABEL_KEYS[maturity])}
          </span>
        ))}
      </div>
    </div>

    {isLoading ? (
      <div className="flex h-40 items-center justify-center text-sm font-normal text-slate-500">
        {t('ideaFoundry.board.loading')}
      </div>
    ) : loadError ? (
      <QueryErrorPanel
        message={t('ideaFoundry.board.loadFailed')}
        detail={loadError}
        onRetry={onRetry}
        isRetrying={isRetrying}
      />
    ) : items.length === 0 ? (
      <div className="flex h-56 flex-col items-center justify-center gap-2 px-5 text-center">
        <p className="text-sm font-semibold text-slate-700">{t('ideaFoundry.board.emptyTitle')}</p>
        <p className="max-w-md text-xs font-normal text-slate-500">
          {t('ideaFoundry.board.emptyHint')}
        </p>
        <AppButton intent="create" size="sm" className="mt-1" onClick={onCreate}>
          {t('ideaFoundry.board.emptyAction')}
        </AppButton>
      </div>
    ) : (
      <div className="grid grid-cols-1 grid-flow-dense items-stretch gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => (
          <IdeaFoundryCard key={item.id} item={item} onOpen={onOpen} />
        ))}
      </div>
    )}
  </div>
  );
};
