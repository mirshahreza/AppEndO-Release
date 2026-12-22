import React, { useCallback, useEffect } from 'react';
import { ListTree, Loader2, X } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../shared/operations/operationsI18n';
import {
  AppButton,
  CreateEditModalShell,
  DIALOG_NESTED_BACKDROP_Z_CLASS,
  QueryErrorPanel,
} from '../../shared/ui/index';
import { cn } from '../../lib/utils';
import type { ExperienceManifestPortal } from '../../shared/api/contracts/platform/experienceManifest';
import { NavigationDeleteModal } from '../../shared/platform-navigations/NavigationDeleteModal';
import {
  NavigationManifestEditorContent,
  NavigationManifestEditorFooterActions,
} from '../../features/platform-navigations/components/NavigationManifestEditorContent';
import { usePortalNavigations } from './usePortalNavigations';
import {
  usePortalNavigationActions,
  PortalNavigationIdentityControl,
} from './PortalNavigationIdentityBar';
import { TEXT_MUTED_CLASS } from '../../shared/ui/neutralTones';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../shared/ui/surfaceClasses';

type PortalNavigationsModalProps = {
  portal: ExperienceManifestPortal;
  onClose: () => void;
  onPortalUpdated?: () => void;
};

const PORTAL_NAVIGATIONS_MODAL_CLASS = 'portal-navigations-modal';

function isEnterFromModalField(event: KeyboardEvent, modalRoot: Element): boolean {
  if (event.key !== 'Enter') {
    return false;
  }

  const target = event.target;
  if (!(target instanceof HTMLElement) || !modalRoot.contains(target)) {
    return false;
  }

  if (target.tagName === 'TEXTAREA') {
    return false;
  }

  if (target.tagName === 'BUTTON' || target.closest('button')) {
    return false;
  }

  return true;
}

export const PortalNavigationsModal: React.FC<PortalNavigationsModalProps> = ({
  portal,
  onClose,
  onPortalUpdated,
}) => {
  const t = useOptionalCultureT();
  const model = usePortalNavigations(portal, onPortalUpdated);
  const loadError = model.listQuery.isError ? model.listQuery.error : null;
  // Without a list there is nothing safe to edit, so the editor and its footer stay hidden.
  const listUnavailable = Boolean(loadError) && !model.listQuery.data;
  const menuActions = usePortalNavigationActions(model);
  const title = interpolateOperationsTemplate(t('portalNavigations.title'), { portal: portal.name });

  useEffect(() => {
    const guardEnterKeyDown = (event: KeyboardEvent) => {
      const modalRoot = document.querySelector(`.${PORTAL_NAVIGATIONS_MODAL_CLASS}`);
      if (!modalRoot || !isEnterFromModalField(event, modalRoot)) {
        return;
      }

      // Block implicit dialog default-button activation; field handlers still run.
      event.preventDefault();
    };

    const guardEnterKeyUp = (event: KeyboardEvent) => {
      const modalRoot = document.querySelector(`.${PORTAL_NAVIGATIONS_MODAL_CLASS}`);
      if (!modalRoot || !isEnterFromModalField(event, modalRoot)) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('keydown', guardEnterKeyDown, true);
    window.addEventListener('keyup', guardEnterKeyUp, true);
    return () => {
      window.removeEventListener('keydown', guardEnterKeyDown, true);
      window.removeEventListener('keyup', guardEnterKeyUp, true);
    };
  }, []);

  const handleRequestClose = useCallback(() => {
    if (model.isModalCloseBlocked()) {
      return;
    }
    onClose();
  }, [model, onClose]);

  const swallowFooterEnter = useCallback((event: React.KeyboardEvent) => {
    if (event.key !== 'Enter') {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handleSaveClose = useCallback(async () => {
    if (model.deleteTargetId || model.isSaving || model.isModalCloseBlocked()) {
      return;
    }
    if (model.canSavePortalNavigation) {
      try {
        await model.savePortalNavigation();
      } catch {
        return;
      }
    }
    handleRequestClose();
  }, [handleRequestClose, model]);

  // Leaving the form of a new menu goes back to the first menu when there is one.
  const cancelsCreate = model.isCreateMode && model.items.length > 0;
  const handleCancel = () => {
    if (!cancelsCreate) {
      handleRequestClose();
      return;
    }
    model.setFormError(null);
    model.selectNavigation(model.items[0]!.id);
  };

  const footerContent = !listUnavailable && (model.isCreateMode || model.editorId) ? (
    <div className="contents" onKeyDownCapture={swallowFooterEnter}>
      <NavigationManifestEditorFooterActions
        editor={model.editor}
        hideReset
        onCancel={handleCancel}
        cancelLabel={cancelsCreate ? undefined : t('actions.close')}
        onSaveClose={handleSaveClose}
        onSave={model.savePortalNavigation}
        canSave={model.canSavePortalNavigation}
        isSaving={model.isSaving || model.editor.isSaving}
      />
    </div>
  ) : (
    <AppButton intent="cancel" size="sm" onClick={handleRequestClose}>
      <X className="h-3.5 w-3.5" aria-hidden />
      {t('actions.close')}
    </AppButton>
  );

  return (
    <>
      <CreateEditModalShell
        ariaLabel={title}
        title={(
          <span className="inline-flex min-w-0 items-center gap-2">
            <ListTree className="h-4 w-4 shrink-0" aria-hidden />
            <span className="truncate">{title}</span>
          </span>
        )}
        size="maximized"
        shellClassName={cn(
          PORTAL_NAVIGATIONS_MODAL_CLASS,
          // The JSON editor fills the dialog; everything else decides the height itself.
          model.editor.editorMode === 'json' ? undefined : CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS,
          model.deleteTargetId ? 'pointer-events-none' : undefined,
        )}
        bodyOuterClassName="flex min-h-0 flex-1 flex-col"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden"
        onClose={handleRequestClose}
        closeOnEscape={false}
        footer={footerContent}
      >
        <div
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          {loadError ? (
            <div className="mb-3 shrink-0">
              <QueryErrorPanel
                message={formatDeleteErrorMessage(loadError, t, 'portalNavigations.loadFailed')}
                isRetrying={model.listQuery.isFetching}
                onRetry={() => { void model.listQuery.refetch(); }}
              />
            </div>
          ) : null}

          {model.formError && !model.deleteTargetId ? (
            <p role="alert" className="mb-3 shrink-0 text-xs font-semibold text-rose-600">
              <bdi>{model.formError}</bdi>
            </p>
          ) : null}

          {listUnavailable ? null : model.listQuery.isLoading ? (
            <div className={`flex flex-1 items-center justify-center gap-2 text-sm ${TEXT_MUTED_CLASS}`} role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              {t('portalNavigations.loading')}
            </div>
          ) : model.isCreateMode || model.editorId ? (
            <NavigationManifestEditorContent
              editor={model.editor}
              navigationIdentity={(
                <PortalNavigationIdentityControl model={model} portalSegment={portal.segment} />
              )}
              toolbarActions={menuActions}
            />
          ) : (
            <div className={`flex flex-1 items-center justify-center text-sm ${TEXT_MUTED_CLASS}`}>
              {t('portalNavigations.selectOne')}
            </div>
          )}
        </div>
      </CreateEditModalShell>

      <NavigationDeleteModal
        targetId={model.deleteTargetId}
        deleteError={model.deleteTargetId ? model.formError : null}
        isDeleting={model.isSaving}
        backdropClassName={`!${DIALOG_NESTED_BACKDROP_Z_CLASS}`}
        closeOnEscape={false}
        isPrimaryNavigation={Boolean(
          model.deleteTargetId && model.deleteTargetId === model.primaryNavigationRef,
        )}
        replacementNavigationId={
          model.deleteTargetId
            ? model.items.find((item) => item.id !== model.deleteTargetId)?.id ?? null
            : null
        }
        onCancel={() => {
          model.setDeleteTargetId(null);
          model.setFormError(null);
        }}
        onConfirm={() => {
          model.beginModalCloseProtection();
          // The hook already shows the failure in the dialog.
          void model.removeManifest(model.deleteTargetId!).catch(() => undefined);
        }}
      />
    </>
  );
};
