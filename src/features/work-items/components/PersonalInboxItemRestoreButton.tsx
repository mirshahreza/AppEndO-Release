import React, { useCallback, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { AppButton } from '../../../shared/ui';
import type { PersonalInboxItem } from '../../../shared/api/contracts/personal-inbox/types';
import {
  notifyPersonalInboxChangedWithFallback,
  personalInboxApi,
} from '../../../shared/api/personalInboxApi';
import { showAppFeedbackToast } from '../../../shared/ui/appFeedbackToast';
import { useCultureT } from '../../../core/culture/CultureContext';
import { resolveCultureLabel } from '../../../core/culture/cultureShellKeys';
import { cn } from '../../../lib/utils';
import {
  itemHasInboxSoftDeletedFolderTag,
  itemMatchesPersonalInboxFolderFilter,
  removeInboxSoftDeletedFolderTag,
} from '../../../shared/personal-inbox/personalInboxFolderRefs';

type PersonalInboxItemRestoreButtonProps = {
  item: PersonalInboxItem;
  activeFolderToken: string;
  onItemUpdated: (item: PersonalInboxItem) => void;
  onItemRemovedFromList?: (itemKey: string) => void;
  buttonClassName?: string;
};

export const PersonalInboxItemRestoreButton: React.FC<PersonalInboxItemRestoreButtonProps> = ({
  item,
  activeFolderToken,
  onItemUpdated,
  onItemRemovedFromList,
  buttonClassName,
}) => {
  const t = useCultureT();
  const [busy, setBusy] = useState(false);

  const restoreLabel = resolveCultureLabel(t, 'shell.inbox.restore', 'Restore');
  const restoreToInboxLabel = resolveCultureLabel(
    t,
    'shell.inbox.restore.moveToInbox',
    'Move back to Inbox',
  );
  const saveFailedLabel = resolveCultureLabel(
    t,
    'shell.inbox.restore.failed',
    'Could not restore this item.',
  );

  const softDeleted = itemHasInboxSoftDeletedFolderTag(item.folderRefs ?? []);

  const restore = useCallback(async () => {
    if (!softDeleted || busy) {
      return;
    }
    setBusy(true);
    try {
      const nextRefs = removeInboxSoftDeletedFolderTag(item.folderRefs ?? []);
      const { folderRefs, summary } = await personalInboxApi.setItemFolderRefs(item.id, nextRefs);
      const updated = { ...item, folderRefs };
      onItemUpdated(updated);
      await notifyPersonalInboxChangedWithFallback(summary);
      if (!itemMatchesPersonalInboxFolderFilter(updated.folderRefs ?? [], activeFolderToken)) {
        onItemRemovedFromList?.(item.id);
      }
    } catch (err) {
      showAppFeedbackToast(err instanceof Error ? err.message : saveFailedLabel, { type: 'error' });
    } finally {
      setBusy(false);
    }
  }, [
    activeFolderToken,
    busy,
    item,
    onItemRemovedFromList,
    onItemUpdated,
    saveFailedLabel,
    softDeleted,
  ]);

  if (!softDeleted) {
    return null;
  }

  return (
    <AppButton
      type="button"
      size="sm"
      intent="ghost"
      aria-label={restoreToInboxLabel}
      title={restoreToInboxLabel}
      disabled={busy}
      className={cn(buttonClassName, 'group')}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        void restore();
      }}
    >
      <RotateCcw
        className="h-4 w-4 shrink-0 text-slate-500 transition-colors group-hover:text-emerald-600"
        strokeWidth={1.75}
        aria-hidden
      />
      <span className="sr-only">{restoreLabel}</span>
    </AppButton>
  );
};