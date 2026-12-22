import * as React from 'react';
import { Loader2, Trash2, Unplug, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../../shared/operations/operationsI18n';
import {
  AppButton,
  DevelopmentCatalogCard,
  DevelopmentCatalogCardFooter,
  DevelopmentCatalogCardGrid,
  DevelopmentCatalogCardHeader,
  DevelopmentCatalogCardBadge,
  DevelopmentCatalogIconAction,
  QueryErrorPanel,
} from '../../../../shared/ui';
import { NEUTRAL_BADGE_TONE_CLASS, SURFACE_BG_CLASS, TEXT_MUTED_CLASS } from '../../../../shared/ui/neutralTones';
import { useUnusedDesignerComponentsQuery } from '../../../../shared/api/queries/component-designer';
import { DesignerDialog, DESIGNER_DIALOG_BODY_CLASS } from './DesignerDialog';

/** Height follows the list; a long list scrolls in the body, so the footer stays in view. */
const SURFACE_CLASS = 'flex max-w-5xl flex-col overflow-hidden';

const formatLastHitAt = (value: string | null): string | null => {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString().slice(0, 10);
};

export type DesignerUnusedComponentsDialogProps = {
  open: boolean;
  onClose: () => void;
  onDeleteComponent: (draftId: string) => void;
  isDeleteBusy?: boolean;
};

export const DesignerUnusedComponentsDialog: React.FC<DesignerUnusedComponentsDialogProps> = ({
  open,
  onClose,
  onDeleteComponent,
  isDeleteBusy = false,
}) => {
  const t = useOptionalCultureT();
  const unusedQuery = useUnusedDesignerComponentsQuery({ enabled: open });
  const components = unusedQuery.data ?? [];

  return (
    <DesignerDialog
      title={t('designer.unused.title')}
      titleIcon={<Unplug className="h-4 w-4 text-amber-600" />}
      open={open}
      onClose={onClose}
      surfaceClassName={SURFACE_CLASS}
      bodyClassName={`${DESIGNER_DIALOG_BODY_CLASS} min-h-0 overflow-y-auto`}
      footer={(
        <div className="flex justify-end">
          <AppButton size="sm" intent="cancel" onClick={onClose}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.close')}
          </AppButton>
        </div>
      )}
    >
      <div className={`p-[15px] ${SURFACE_BG_CLASS}`}>
        {unusedQuery.isLoading ? (
          <p role="status" className={`flex items-center gap-2 text-sm ${TEXT_MUTED_CLASS}`}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t('designer.catalog.loading')}
          </p>
        ) : unusedQuery.isError ? (
          <QueryErrorPanel
            message={t('designer.unused.loadFailed')}
            onRetry={() => { void unusedQuery.refetch(); }}
            isRetrying={unusedQuery.isFetching}
          />
        ) : components.length === 0 ? (
          <p className={`text-sm ${TEXT_MUTED_CLASS}`}>{t('designer.unused.empty')}</p>
        ) : (
          <div>
            <DevelopmentCatalogCardGrid>
              {components.map((entry) => {
                const lastUsed = formatLastHitAt(entry.lastHitAt);
                return (
                <DevelopmentCatalogCard
                  key={entry.draftId}
                  data-testid={`unused-component-${entry.draftId}`}
                >
                  <DevelopmentCatalogCardHeader
                    title={entry.name}
                    titleTone="identifier"
                    titleAction={(
                      <DevelopmentCatalogIconAction
                        intent="delete"
                        aria-label={interpolateOperationsTemplate(t('designer.catalog.action.deleteNamed'), { name: entry.name })}
                        title={t('actions.delete')}
                        disabled={isDeleteBusy}
                        onClick={(event) => {
                          event.stopPropagation();
                          onDeleteComponent(entry.draftId);
                        }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </DevelopmentCatalogIconAction>
                    )}
                  />
                  <div className="mt-auto">
                    <DevelopmentCatalogCardFooter
                      date={lastUsed
                        ? interpolateOperationsTemplate(t('designer.catalog.lastUsed'), { date: `\u2066${lastUsed}\u2069` })
                        : t('designer.catalog.neverUsed')}
                      badge={(
                        <DevelopmentCatalogCardBadge className={NEUTRAL_BADGE_TONE_CLASS}>
                          {t('designer.unused.badge')}
                        </DevelopmentCatalogCardBadge>
                      )}
                    />
                  </div>
                </DevelopmentCatalogCard>
                );
              })}
            </DevelopmentCatalogCardGrid>
          </div>
        )}
      </div>
    </DesignerDialog>
  );
};
