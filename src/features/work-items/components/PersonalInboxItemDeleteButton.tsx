import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  AppButton,
  ConfirmDialogShell,
  DestructiveConfirmBody,
} from '../../../shared/ui';
import type { PersonalInboxItem } from '../../../shared/api/contracts/personal-inbox/types';
import {
  notifyPersonalInboxChangedWithFallback,
  personalInboxApi,
} from '../../../shared/api/personalInboxApi';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { showAppFeedbackToast } from '../../../shared/ui/appFeedbackToast';
import { useCultureT } from '../../../core/culture/CultureContext';
import { resolveCultureLabel } from '../../../core/culture/cultureShellKeys';
import { cn } from '../../../lib/utils';
import { TEXT_MUTED_CLASS, TEXT_SUBTLE_CLASS } from '../../../shared/ui/neutralTones';
import {
  itemHasInboxSoftDeletedFolderTag,
  itemMatchesPersonalInboxFolderFilter,
  PERSONAL_INBOX_SYSTEM_FOLDER_DELETED,
} from '../../../shared/personal-inbox/personalInboxFolderRefs';

type PersonalInboxItemDeleteButtonProps = {
  item: PersonalInboxItem;
  activeFolderToken: string;
  onItemUpdated: (item: PersonalInboxItem) => void;
  onItemRemovedFromList?: (itemKey: string) => void;
  buttonClassName?: string;
  /** Card compact actions — run delete flow once on mount. */
  autoActivate?: boolean;
  onAutoActivateDone?: () => void;
};

export const PersonalInboxItemDeleteButton: React.FC<PersonalInboxItemDeleteButtonProps> = ({
  item,
  activeFolderToken,
  onItemUpdated,
  onItemRemovedFromList,
  buttonClassName,
  autoActivate = false,
  onAutoActivateDone,
}) => {
  const t = useCultureT();
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const moveToDeletedLabel = resolveCultureLabel(
    t,
    'shell.inbox.delete.moveToDeleted',
    'Move to Deleted',
  );
  const permanentDeleteLabel = resolveCultureLabel(
    t,
    'shell.inbox.delete.permanent',
    'Delete permanently',
  );
  const workItemPermanentBlockedLabel = resolveCultureLabel(
    t,
    'shell.inbox.delete.workItemPermanentBlocked',
    'Work items cannot be permanently deleted.',
  );
  const softDeleted = itemHasInboxSoftDeletedFolderTag(item.folderRefs ?? []);
  const isWorkItem = item.kind === 'work_item';
  const permanentAllowed = softDeleted && !isWorkItem;

  const removeFromListIfNeeded = useCallback((updated: PersonalInboxItem) => {
    if (!itemMatchesPersonalInboxFolderFilter(updated.folderRefs ?? [], activeFolderToken)) {
      onItemRemovedFromList?.(item.id);
    }
  }, [activeFolderToken, item.id, onItemRemovedFromList]);

  const softDelete = useCallback(async () => {
    if (softDeleted || busy) {
      return;
    }
    setBusy(true);
    try {
      const nextRefs = [...new Set([...(item.folderRefs ?? []), PERSONAL_INBOX_SYSTEM_FOLDER_DELETED])];
      const { folderRefs, summary } = await personalInboxApi.setItemFolderRefs(item.id, nextRefs);
      const updated = { ...item, folderRefs };
      onItemUpdated(updated);
      await notifyPersonalInboxChangedWithFallback(summary);
      removeFromListIfNeeded(updated);
    } catch (err) {
      showAppFeedbackToast(formatDeleteErrorMessage(err, t, 'shell.inbox.folder.saveFailed'), { type: 'error' });
    } finally {
      setBusy(false);
    }
  }, [busy, item, onItemUpdated, removeFromListIfNeeded, softDeleted, t]);

  const submitPermanentDelete = useCallback(async () => {
    if (!permanentAllowed || busy) {
      return;
    }
    setBusy(true);
    setDeleteError(null);
    try {
      const { summary } = await personalInboxApi.permanentDeleteItem(item.id);
      setConfirmOpen(false);
      onItemRemovedFromList?.(item.id);
      await notifyPersonalInboxChangedWithFallback(summary);
      onAutoActivateDone?.();
    } catch (err) {
      setDeleteError(formatDeleteErrorMessage(err, t, 'shell.inbox.delete.permanentFailed'));
    } finally {
      setBusy(false);
    }
  }, [busy, item.id, onAutoActivateDone, onItemRemovedFromList, permanentAllowed, t]);

  const handleClick = useCallback(() => {
    if (busy) {
      return;
    }
    if (softDeleted) {
      if (isWorkItem) {
        return;
      }
      setDeleteError(null);
      setConfirmOpen(true);
      return;
    }
    void softDelete();
  }, [busy, isWorkItem, softDelete, softDeleted]);

  const autoActivatedRef = useRef(false);
  useEffect(() => {
    if (!autoActivate || autoActivatedRef.current) {
      return;
    }
    autoActivatedRef.current = true;
    if (softDeleted) {
      if (!isWorkItem) {
        setConfirmOpen(true);
      } else {
        onAutoActivateDone?.();
      }
      return;
    }
    void softDelete().finally(() => onAutoActivateDone?.());
  }, [autoActivate, isWorkItem, onAutoActivateDone, softDelete, softDeleted]);

  const ariaLabel = softDeleted
    ? (isWorkItem ? workItemPermanentBlockedLabel : permanentDeleteLabel)
    : moveToDeletedLabel;

  const iconClass = softDeleted
    ? (isWorkItem ? TEXT_SUBTLE_CLASS : 'text-rose-600')
    : `${TEXT_MUTED_CLASS} group-hover:text-rose-600`;

  return (
    <>
      <AppButton
        type="button"
        size="sm"
        intent="ghost"
        aria-label={ariaLabel}
        title={ariaLabel}
        disabled={busy || (softDeleted && isWorkItem)}
        className={cn(
          buttonClassName,
          'personal-inbox-grid-delete-btn group',
          softDeleted && !isWorkItem && 'personal-inbox-grid-delete-btn--permanent',
        )}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          handleClick();
        }}
      >
        <Trash2
          className={cn(
            'h-4 w-4 shrink-0 transition-colors',
            iconClass,
            softDeleted && !isWorkItem && 'fill-rose-100 stroke-rose-700',
          )}
          strokeWidth={softDeleted && !isWorkItem ? 2.25 : 1.75}
          aria-hidden
        />
      </AppButton>
      {confirmOpen ? (
        <ConfirmDialogShell
          size="md"
          title={permanentDeleteLabel}
          icon={<Trash2 className="h-4 w-4" />}
          onClose={() => {
            setConfirmOpen(false);
            onAutoActivateDone?.();
          }}
          confirmLabel={permanentDeleteLabel}
          confirmingLabel={t('actions.deleting')}
          onConfirm={() => void submitPermanentDelete()}
          isConfirming={busy}
          error={deleteError}
        >
          <DestructiveConfirmBody
            question={t('shell.inbox.delete.permanentConfirmQuestion')}
            entityName={item.title}
          />
        </ConfirmDialogShell>
      ) : null}
    </>
  );
};
