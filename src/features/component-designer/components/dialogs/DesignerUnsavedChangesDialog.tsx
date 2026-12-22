import * as React from 'react';
import { AlertTriangle, Loader2, Save, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { AppButton } from '../../../../shared/ui';
import { SURFACE_BG_CLASS, TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import { DesignerDialog, DESIGNER_DIALOG_BODY_CLASS } from './DesignerDialog';

export type DesignerUnsavedChangesDialogProps = {
  open: boolean;
  busy: boolean;
  /** Why the last save failed; the dialog stays open so the changes are not lost. */
  error?: string | null;
  onCancel: () => void;
  onDiscard: () => void;
  onSave: () => void;
};

export const DesignerUnsavedChangesDialog: React.FC<DesignerUnsavedChangesDialogProps> = ({
  open,
  busy,
  error = null,
  onCancel,
  onDiscard,
  onSave,
}) => {
  const t = useOptionalCultureT();

  return (
    <DesignerDialog
      title={t('designer.unsavedChanges.title')}
      titleIcon={<AlertTriangle className="h-4 w-4 text-amber-600" />}
      open={open}
      busy={busy}
      onClose={onCancel}
      surfaceClassName="max-w-md"
      bodyClassName={DESIGNER_DIALOG_BODY_CLASS}
      footer={(
        <div className="flex flex-wrap items-center justify-end gap-2">
          <AppButton
            type="button"
            intent="destructive-soft"
            size="sm"
            className="me-auto"
            onClick={onDiscard}
            disabled={busy}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t('designer.unsavedChanges.dontSave')}
          </AppButton>
          <span className="contents" data-dialog-initial-focus="">
            <AppButton type="button" intent="cancel" size="sm" onClick={onCancel} disabled={busy}>
              <X className="h-3.5 w-3.5" />
              {t('actions.cancel')}
            </AppButton>
          </span>
          <AppButton type="button" intent="primary" size="sm" onClick={onSave} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {busy ? t('actions.saving') : t('actions.save')}
          </AppButton>
        </div>
      )}
    >
      <div className={`flex flex-col gap-2 p-[15px] ${SURFACE_BG_CLASS}`}>
        <p className={`text-start text-xs ${TEXT_SECONDARY_CLASS}`}>{t('designer.unsavedChanges.message')}</p>
        {error ? (
          <p role="alert" className="text-start text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p>
        ) : null}
      </div>
    </DesignerDialog>
  );
};
