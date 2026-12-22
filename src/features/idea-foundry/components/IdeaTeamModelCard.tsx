import React from 'react';
import { Crown, Layers, X } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { IdeaTeamModel } from '../../../shared/api/contracts/idea-foundry/types';
import { ActionTooltip, AppButton } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS, TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { ideaToneChipClass, resolveIdeaModelProviderChrome } from '../ideaFoundryCatalog';

type IdeaTeamModelCardProps = {
  model: IdeaTeamModel;
  role: 'lead' | 'supporting';
  onChange?: () => void;
  onMakeLead?: () => void;
  onRemove?: () => void;
};

export const IdeaTeamModelCard: React.FC<IdeaTeamModelCardProps> = ({
  model,
  role,
  onChange,
  onMakeLead,
  onRemove,
}) => {
  const t = useOptionalCultureT();
  const chrome = resolveIdeaModelProviderChrome(model);
  const Icon = chrome.icon;
  const version = model.modelId?.trim() || null;
  const isLead = role === 'lead';
  const detail = [chrome.label, version].filter(Boolean).join(' · ');
  return (
    <div className={cn('flex min-h-14 items-center gap-3 rounded-lg border px-3 py-2.5', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS)}>
      <span
        className={cn(
          'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
          ideaToneChipClass(isLead ? 'amber' : chrome.tone),
        )}
        aria-hidden
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <bdi className={cn('truncate text-sm font-semibold', TEXT_STRONG_CLASS)}>{model.name}</bdi>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold',
              ideaToneChipClass(isLead ? 'amber' : 'slate'),
            )}
          >
            {isLead ? <Crown className="h-3 w-3 shrink-0" aria-hidden /> : null}
            {t(isLead ? 'ideaFoundry.rail.leadModel' : 'ideaFoundry.team.supportingModel')}
          </span>
        </div>
        {detail ? (
          <p className={cn('mt-0.5 truncate text-xs', TEXT_MUTED_CLASS)}><bdi dir="ltr">{detail}</bdi></p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        {onChange ? (
          <ActionTooltip content={t('ideaFoundry.team.changeLeadModel')}>
            <AppButton
              intent="utility"
              size="icon-sm"
              aria-label={t('ideaFoundry.team.changeLeadModel')}
              onClick={onChange}
            >
              <Layers className="h-3.5 w-3.5" />
            </AppButton>
          </ActionTooltip>
        ) : null}
        {onMakeLead ? (
          <ActionTooltip content={t('ideaFoundry.team.makeLeadModel')}>
            <AppButton
              intent="utility"
              size="icon-sm"
              aria-label={interpolateOperationsTemplate(t('ideaFoundry.team.makeLeadModelNamed'), { name: model.name })}
              onClick={onMakeLead}
            >
              <Crown className="h-3.5 w-3.5" />
            </AppButton>
          </ActionTooltip>
        ) : null}
        {onRemove ? (
          <ActionTooltip content={t('ideaFoundry.team.removeModel')}>
            <AppButton
              intent="cancel"
              size="icon-sm"
              closeIcon
              aria-label={interpolateOperationsTemplate(t('ideaFoundry.team.removeNamed'), { name: model.name })}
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
