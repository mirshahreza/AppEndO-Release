import React from 'react';
import { Trash2 } from 'lucide-react';
import { resolveCultureLabel } from '../../../../core/culture/cultureShellKeys';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { ConfirmDialogShell, DestructiveConfirmBody } from '../../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../../shared/ui/neutralTones';
import type { PlatformCulturePackSummary } from '../../../../shared/api/contracts/platform/cultures';
import { formatCalendarLabel, resolveCultureDisplayLabel } from './constants';

type Props = {
  target: PlatformCulturePackSummary | null;
  deleteError: string | null;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export const CultureDeleteModal: React.FC<Props> = ({ target, deleteError, isDeleting, onClose, onConfirm }) => {
  const t = useOptionalCultureT();
  if (!target) {
    return null;
  }

  return (
    <ConfirmDialogShell
      size="md"
      title={t('confirmDelete.culture.title')}
      icon={<Trash2 className="h-4 w-4" />}
      onClose={onClose}
      onConfirm={onConfirm}
      confirmLabel={t('confirmDelete.culture.title')}
      confirmingLabel={t('actions.deleting')}
      error={deleteError}
      isConfirming={isDeleting}
    >
      <DestructiveConfirmBody
        question={t('confirmDelete.culture.question')}
        entityName={resolveCultureDisplayLabel(target)}
        extra={(
          <p className={`text-start text-xs ${TEXT_SECONDARY_CLASS}`}>
            {resolveCultureLabel(t, `settings.cultures.calendar.${target.calendar}`, formatCalendarLabel(target.calendar))}
          </p>
        )}
      />
    </ConfirmDialogShell>
  );
};
