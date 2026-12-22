import React from 'react';
import { Trash2 } from 'lucide-react';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../../shared/ui';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import type { MessagingChannelsSectionModel } from './useMessagingChannelsSection';

/** Confirms deleting a channel and its stored secrets. */
export const ChannelDeleteModal: React.FC<{ page: MessagingChannelsSectionModel }> = ({ page }) => {
  const t = useSettingsFormT();
  if (!page.deleteTarget) return null;
  return (
    <ConfirmDialogShell
      size="md"
      title={t('settings.forms.messaging.channel.deleteTitle')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={() => page.setDeleteTarget(null)}
      onConfirm={() => { void page.confirmDelete(); }}
      confirmLabel={t('settings.forms.messaging.channel.deleteTitle')}
      confirmingLabel={t('actions.deleting')}
      isConfirming={page.isDeletingChannel}
      error={page.deleteError}
    >
      <DestructiveConfirmBody
        question={t('settings.forms.messaging.channel.deleteQuestion')}
        entityName={page.deleteTarget.name}
      />
    </ConfirmDialogShell>
  );
};
