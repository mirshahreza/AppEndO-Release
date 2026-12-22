import React from 'react';
import { Loader2, Trash2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { AppButton, ConfirmDialogShell, DestructiveConfirmBody } from '../ui/index';

type NavigationDeleteModalProps = {
  targetId: string | null;
  deleteError: string | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  backdropClassName?: string;
  closeOnEscape?: boolean;
  /** When deleting the portal's primary navigation manifest. */
  isPrimaryNavigation?: boolean;
  /** Shell/portal ref after delete when primary; null when none remain. */
  replacementNavigationId?: string | null;
};

export const NavigationDeleteModal: React.FC<NavigationDeleteModalProps> = ({
  targetId,
  deleteError,
  isDeleting,
  onCancel,
  onConfirm,
  backdropClassName,
  closeOnEscape = true,
  isPrimaryNavigation = false,
  replacementNavigationId,
}) => {
  const t = useOptionalCultureT();
  if (!targetId) {
    return null;
  }

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.navigation.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onCancel}
      closeOnEscape={closeOnEscape}
      backdropClassName={backdropClassName}
      isConfirming={isDeleting}
      error={deleteError}
      footer={(
        <div
          className="contents"
          onKeyDownCapture={(event) => {
            if (event.key !== 'Enter') {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <AppButton intent="cancel" size="sm" onClick={onCancel} disabled={isDeleting} autoFocus>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="destructive"
            size="sm"
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => { void onConfirm(); }}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t('actions.deleting')}
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                {t('confirmDelete.navigation.title')}
              </>
            )}
          </AppButton>
        </div>
      )}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.navigation.question')}
        entityName={targetId}
        extra={isPrimaryNavigation ? (
          <p className="text-start text-xs leading-relaxed text-amber-800">
            {replacementNavigationId ? (
              <>
                {t('confirmDelete.navigation.primarySwitches')}{' '}
                <bdi className="font-mono font-semibold">{replacementNavigationId}</bdi>
              </>
            ) : (
              t('confirmDelete.navigation.primaryCleared')
            )}
          </p>
        ) : null}
      />
    </ConfirmDialogShell>
  );
};
