import * as React from 'react';
import { Copy, Loader2, Pencil, Save, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { DesignerDialog, DESIGNER_DIALOG_BODY_CLASS } from './DesignerDialog';
import { AppButton, UiInput } from '../../../../shared/ui';
import { SURFACE_BG_CLASS } from '../../../../shared/ui/neutralTones';
import type { DesignerDialogMode } from '../../dialogs/types';
import { sanitizeDesignerComponentNameInput } from '../../utils/componentName';
import { DesignerRenameRoutesWarning } from '../DesignerComponentPortalRoutes';
import { DesignerFieldRow } from '../DesignerFieldRow';

export type DesignerDraftDialogProps = {
  mode: DesignerDialogMode;
  busy: boolean;
  error: string | null;
  activeDraftId: string | null;
  activeComponentName: string;
  /** Public pageKey for the active draft — used to show route registration warning on rename. */
  activePageKey?: string | null;
  draftNameInput: string;
  onDraftNameInputChange: (value: string) => void;
  onClose: () => void;
  onCancel: () => void;
  onSave: () => void;
};

export const DesignerDraftDialog: React.FC<DesignerDraftDialogProps> = ({
  mode,
  busy,
  error,
  activeDraftId,
  activeComponentName,
  activePageKey,
  draftNameInput,
  onDraftNameInputChange,
  onClose,
  onCancel,
  onSave,
}) => {
  const t = useOptionalCultureT();
  const isSaveMode = mode === 'save';
  const isDuplicateMode = mode === 'duplicate';
  const isEditMode = mode === 'edit';
  const isOpen = isSaveMode || isDuplicateMode || isEditMode;

  const dialogTitle = isEditMode
    ? t('designer.draft.renameTitle')
    : isDuplicateMode
      ? t('designer.draft.duplicateTitle')
      : t('designer.draft.saveTitle');

  const dialogTitleIcon = isEditMode
    ? <Pencil className="h-4 w-4 text-indigo-600" />
    : isDuplicateMode
      ? <Copy className="h-4 w-4 text-indigo-600" />
      : <Save className="h-4 w-4 text-indigo-600" />;

  const primaryActionLabel = busy
    ? t(isDuplicateMode ? 'designer.draft.duplicating' : 'actions.saving')
    : t(isDuplicateMode ? 'designer.draft.duplicateTitle' : 'actions.save');

  const canEditSaveName = isDuplicateMode || isEditMode || activeDraftId === null;
  const preventImplicitClose = isSaveMode || isDuplicateMode;

  const isNameInvalid = canEditSaveName && draftNameInput.trim() === '';
  const isSaveDisabled = busy || isNameInvalid;

  return (
    <DesignerDialog
      title={dialogTitle}
      titleIcon={dialogTitleIcon}
      open={isOpen}
      busy={busy}
      onClose={onClose}
      closeOnBackdrop={!preventImplicitClose}
      closeOnEscape={!preventImplicitClose}
      bodyClassName={DESIGNER_DIALOG_BODY_CLASS}
      footer={(
        <div className="flex items-center justify-end gap-2">
          <AppButton type="button" intent="cancel" size="sm" onClick={onCancel} disabled={busy}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton type="button" intent="primary" size="sm" onClick={onSave} disabled={isSaveDisabled}>
            {busy
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
              : isDuplicateMode ? <Copy className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            {primaryActionLabel}
          </AppButton>
        </div>
      )}
    >
      {isOpen ? (
        <div className={`space-y-3 p-[15px] ${SURFACE_BG_CLASS}`} data-dialog-initial-focus="">
          <DesignerFieldRow label={t('designer.draft.nameLabel')} layout="stack">
            <UiInput
              size="sm"
              autoDir={false}
              dir="ltr"
              value={canEditSaveName ? draftNameInput : activeComponentName}
              onChange={(event) => onDraftNameInputChange(sanitizeDesignerComponentNameInput(event.target.value))}
              ariaLabel={t('designer.draft.nameLabel')}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || isSaveDisabled) return;
                event.preventDefault();
                onSave();
              }}
              isDisabled={!canEditSaveName}
              isInvalid={isNameInvalid}
              errorMessage={isNameInvalid ? t('designer.draft.nameRequired') : undefined}
            />
          </DesignerFieldRow>
          {isEditMode && activePageKey ? (
            <DesignerRenameRoutesWarning pageKey={activePageKey} className="mt-1" />
          ) : null}
          {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        </div>
      ) : null}
    </DesignerDialog>
  );
};
