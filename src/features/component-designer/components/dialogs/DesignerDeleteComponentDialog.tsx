import * as React from 'react';
import { AlertTriangle, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../../shared/operations/operationsI18n';
import { AppButton, DestructiveConfirmBody } from '../../../../shared/ui';
import {
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../../../../shared/ui/neutralTones';
import { useDesignerComponentUsageQuery } from '../../../../shared/api/queries/component-designer';
import type { DesignerComponentUsageReport } from '../../../../shared/api/contracts/component-designer/usage';
import { DesignerDialog, DESIGNER_DIALOG_BODY_CLASS } from './DesignerDialog';

export type DesignerDeleteComponentDialogProps = {
  open: boolean;
  busy: boolean;
  error: string | null;
  componentName: string;
  draftId: string | null;
  hasUnsavedChanges: boolean;
  onClose: () => void;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Pages the component is registered on. Known usage never blocks the delete; an unfinished check does. */
const DesignerDeleteUsageWarning: React.FC<{ usage: DesignerComponentUsageReport | undefined }> = ({ usage }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const pages = usage?.pages ?? [];

  if (pages.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 text-start">
      <p className={`flex items-start gap-1.5 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
        {interpolateOperationsTemplate(t('designer.delete.usedOn'), { count: pages.length.toLocaleString(locale) })}
      </p>
      <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto ps-5">
        {pages.map((page) => (
          <li key={page.pageKey} className={`text-xs ${TEXT_SECONDARY_CLASS}`}>
            <bdi className="font-mono">{page.pageKey}</bdi>
            {page.mounts.length > 0 ? <bdi>{` · ${page.mounts.join(', ')}`}</bdi> : null}
            {page.loaderKindInvariantWarning ? (
              <span className="ms-1.5 font-semibold text-amber-700">{t('designer.delete.loaderMismatch')}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
};

export const DesignerDeleteComponentDialog: React.FC<DesignerDeleteComponentDialogProps> = ({
  open,
  busy,
  error,
  componentName,
  draftId,
  hasUnsavedChanges,
  onClose,
  onCancel,
  onConfirm,
}) => {
  const culture = useOptionalCulture();
  const t = useOptionalCultureT();
  const usageQuery = useDesignerComponentUsageQuery(draftId, { enabled: open });
  const usageUnknown = usageQuery.isLoading || usageQuery.isError;

  return (
    <DesignerDialog
      title={t('designer.delete.title')}
      titleIcon={<Trash2 className="h-4 w-4 text-rose-600" />}
      open={open}
      busy={busy}
      onClose={onClose}
      tone="danger"
      surfaceClassName="max-w-md"
      bodyClassName={DESIGNER_DIALOG_BODY_CLASS}
      footer={(
        <div className="flex items-center justify-end gap-2">
          <span className="contents" data-dialog-initial-focus="">
            <AppButton type="button" intent="cancel" size="sm" onClick={onCancel} disabled={busy}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
          </span>
          <AppButton type="button" intent="destructive" size="sm" onClick={onConfirm} disabled={busy || usageUnknown}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            {busy ? t('actions.processing') : t('designer.delete.title')}
          </AppButton>
        </div>
      )}
    >
      <div className={`p-[15px] ${SURFACE_BG_CLASS}`}>
        <DestructiveConfirmBody
          dir={culture?.direction ?? 'ltr'}
          question={t('designer.delete.question')}
          entityName={componentName}
          extra={hasUnsavedChanges ? (
            <p className={`text-start text-xs ${TEXT_SECONDARY_CLASS}`}>{t('designer.delete.unsavedLost')}</p>
          ) : null}
        />
        {usageQuery.isLoading ? (
          <p role="status" className={`mt-3 flex items-center gap-2 text-xs ${TEXT_MUTED_CLASS}`}>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            {t('designer.delete.usageLoading')}
          </p>
        ) : usageQuery.isError ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <p role="alert" className="text-start text-xs font-semibold text-rose-600">{t('designer.delete.usageFailed')}</p>
            <AppButton
              type="button"
              intent="utility"
              size="sm"
              onClick={() => { void usageQuery.refetch(); }}
              disabled={usageQuery.isFetching}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${usageQuery.isFetching ? 'animate-spin' : ''}`} aria-hidden />
              {usageQuery.isFetching ? t('errors.retrying') : t('errors.retry')}
            </AppButton>
          </div>
        ) : (
          <DesignerDeleteUsageWarning usage={usageQuery.data as DesignerComponentUsageReport | undefined} />
        )}
        {error ? (
          <p role="alert" className="mt-2 text-start text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p>
        ) : null}
      </div>
    </DesignerDialog>
  );
};
