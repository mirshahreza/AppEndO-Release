import React from 'react';
import { Crown, UserRound, Users, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { IdeaTeamPerson } from '../../../shared/api/contracts/idea-foundry/types';
import { ActionTooltip, AppButton, UiAvatar } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { ideaToneChipClass } from '../ideaFoundryCatalog';

type IdeaTeamPersonCardProps = {
  person: IdeaTeamPerson;
  role: 'decision-maker' | 'collaborator';
  onChange?: () => void;
  onMakeDecisionMaker?: () => void;
  onRemove?: () => void;
};

const initial = (person: IdeaTeamPerson): string => (
  (person.displayName.trim() || person.username || '?').slice(0, 1).toUpperCase()
);

export const IdeaTeamPersonCard: React.FC<IdeaTeamPersonCardProps> = ({
  person,
  role,
  onChange,
  onMakeDecisionMaker,
  onRemove,
}) => {
  const t = useOptionalCultureT();
  const isDecisionMaker = role === 'decision-maker';
  return (
    <div className={cn('flex min-h-14 items-center gap-3 rounded-lg border px-3 py-2.5', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
      <UiAvatar
        size="md"
        src={person.avatarUrl ?? undefined}
        alt=""
        fallback={initial(person)}
        color={isDecisionMaker ? 'warning' : 'default'}
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <bdi className={cn('truncate text-sm font-semibold', TEXT_STRONG_CLASS)}>{person.displayName}</bdi>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold',
              ideaToneChipClass(isDecisionMaker ? 'amber' : 'slate'),
            )}
          >
            {isDecisionMaker ? <Crown className="h-3 w-3 shrink-0" aria-hidden /> : null}
            {t(isDecisionMaker ? 'ideaFoundry.rail.decisionMaker' : 'ideaFoundry.team.collaborator')}
          </span>
        </div>
        <p className={cn('mt-0.5 truncate text-xs', TEXT_MUTED_CLASS)}><bdi dir="ltr">@{person.username}</bdi></p>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {onChange ? (
          <ActionTooltip content={t('ideaFoundry.team.changeDecisionMaker')}>
            <AppButton
              intent="utility"
              size="icon-sm"
              aria-label={t('ideaFoundry.team.changeDecisionMaker')}
              onClick={onChange}
            >
              <Users className="h-3.5 w-3.5" />
            </AppButton>
          </ActionTooltip>
        ) : null}
        {onMakeDecisionMaker ? (
          <ActionTooltip content={t('ideaFoundry.team.makeDecisionMaker')}>
            <AppButton
              intent="utility"
              size="icon-sm"
              aria-label={interpolateOperationsTemplate(t('ideaFoundry.team.makeDecisionMakerNamed'), { name: person.displayName })}
              onClick={onMakeDecisionMaker}
            >
              <Crown className="h-3.5 w-3.5" />
            </AppButton>
          </ActionTooltip>
        ) : null}
        {onRemove ? (
          <ActionTooltip content={t('ideaFoundry.team.removeCollaborator')}>
            <AppButton
              intent="cancel"
              size="icon-sm"
              closeIcon
              aria-label={interpolateOperationsTemplate(t('ideaFoundry.team.removeNamed'), { name: person.displayName })}
              onClick={onRemove}
            >
              <X className="h-3.5 w-3.5" />
            </AppButton>
          </ActionTooltip>
        ) : null}
      </div>
    </div>
  );
};

type IdeaTeamAddCardProps = {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
};

export const IdeaTeamAddCard: React.FC<IdeaTeamAddCardProps> = ({
  label,
  onClick,
  icon,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      'flex min-h-14 w-full items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-sm font-semibold',
      'transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700',
      BORDER_DEFAULT_CLASS,
      TEXT_SECONDARY_CLASS,
    )}
  >
    {icon ?? <UserRound className="h-3.5 w-3.5" aria-hidden />}
    {label}
  </button>
);
