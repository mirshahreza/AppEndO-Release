import React from 'react';
import { Users as UsersFeaturePage } from '../../features/users/UsersPage';
import { DirectMessageComposeDialog } from '../../features/direct-messages/components/DirectMessageComposeDialog';

/**
 * Users page with a direct message from the profile modal. The composer belongs to the
 * direct-messages feature, so it is wired here rather than inside features/users.
 */
export const Users: React.FC = () => (
  <UsersFeaturePage
    renderDirectMessage={({ recipient, onClose }) => (
      <DirectMessageComposeDialog
        open
        fixedRecipient={recipient}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        onSent={onClose}
      />
    )}
  />
);
