import React from 'react';
import { KeyRound, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import { UiTabs } from '../../../shared/ui/UiTabs';
import { useMyMcpClientsQuery } from '../../../shared/api/queries/mcpClients';
import { MyGrantsList } from './MyGrantsList';
import { MyProgramsList } from './MyProgramsList';
import { MyWorkList } from './MyWorkList';
import { WorkflowStepRequests } from './WorkflowStepRequests';

/**
 * #243, #203 — all the signed-in user left to the assistant, opened from the chat panel header:
 * what waits for their answer, the work with its results, and the permissions it runs under,
 * and the outside programs that work in their name (only where the admin opened that). A
 * dialog and not a page, so it is there in every portal.
 */
export const MyGrantsDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const t = useCultureT();
  const programs = useMyMcpClientsQuery({ enabled: open }).data;
  if (!open) return null;

  return (
    <CreateEditModalShell
      size="md"
      ariaLabel={t('endo.grants.title')}
      title={(
        <span className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          {t('endo.grants.title')}
        </span>
      )}
      subtitle={t('endo.grants.hint')}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      <div className="flex w-full min-w-0 flex-col gap-3">
        <WorkflowStepRequests />
        <UiTabs
          ariaLabel={t('endo.grants.title')}
          items={[
            { id: 'work', label: t('endo.work.tab'), content: <MyWorkList /> },
            { id: 'permissions', label: t('endo.work.permissionsTab'), content: <MyGrantsList /> },
            ...(programs && (programs.mayConnect || programs.items.length > 0)
              ? [{ id: 'programs', label: t('endo.programs.tab'), content: <MyProgramsList /> }]
              : []),
          ]}
        />
      </div>
    </CreateEditModalShell>
  );
};
