import React from 'react';
import { Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { RecordPolicyDocument } from '../../../shared/api/contracts/record-policy';
import { AppButton, NativeButton } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../../../shared/ui/neutralTones';
import {
  ICON_ACTION_BUTTON_SM_CLASS,
  ICON_ACTION_DELETE_CLASS,
} from '../../../shared/ui/surfaceClasses';

type RecordPolicyPolicyBandProps = {
  policyIds: readonly string[];
  policies: readonly RecordPolicyDocument[];
  activePolicyId: string | null;
  isActivating?: boolean;
  /** Add and delete stay off until the saved policies are known. */
  isLoaded: boolean;
  isDeleting?: boolean;
  onSelectPolicy: (policyId: string) => void;
  onActivatePolicy: (policyId: string) => void;
  onAddPolicy: () => void;
  onDeleteActivePolicy: () => void;
};

export const RecordPolicyPolicyBand: React.FC<RecordPolicyPolicyBandProps> = ({
  policyIds,
  policies,
  activePolicyId,
  isActivating = false,
  isLoaded,
  isDeleting = false,
  onSelectPolicy,
  onActivatePolicy,
  onAddPolicy,
  onDeleteActivePolicy,
}) => {
  const t = useOptionalCultureT();
  const activePolicy = policies.find((policy) => policy.id === activePolicyId) ?? null;

  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {policyIds.map((policyId) => {
            const policy = policies.find((item) => item.id === policyId);
            const selected = policyId === activePolicyId;
            const isRuntimeActive = Boolean(policy?.enabled);
            return (
              <NativeButton
                key={policyId}
                type="button"
                className={cn(
                  'inline-flex max-w-[14rem] items-center gap-1.5 truncate rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors',
                  selected
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : cn('hover:border-indigo-200', BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS, TEXT_SECONDARY_CLASS),
                )}
                title={policy?.name ?? t('recordPolicy.unnamed')}
                aria-pressed={selected}
                onClick={() => onSelectPolicy(policyId)}
              >
                <bdi className="truncate">{policy?.name ?? t('recordPolicy.unnamed')}</bdi>
                {isRuntimeActive ? (
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-normal text-emerald-700">
                    <Check className="h-3 w-3" aria-hidden />
                    {t('recordPolicy.active')}
                  </span>
                ) : null}
              </NativeButton>
            );
          })}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {activePolicyId && !activePolicy?.enabled ? (
            <AppButton
              intent="secondary"
              size="sm"
              disabled={isActivating}
              onClick={() => onActivatePolicy(activePolicyId)}
            >
              {t('recordPolicy.setActive')}
            </AppButton>
          ) : null}
          <AppButton intent="secondary" size="sm" disabled={!isLoaded} onClick={onAddPolicy}>
            <Plus className="h-3.5 w-3.5" />
            {t('recordPolicy.add')}
          </AppButton>
          <NativeButton
            type="button"
            className={cn(ICON_ACTION_BUTTON_SM_CLASS, ICON_ACTION_DELETE_CLASS)}
            aria-label={t('recordPolicy.delete')}
            title={t('recordPolicy.delete')}
            disabled={!activePolicyId || !isLoaded || isDeleting}
            onClick={onDeleteActivePolicy}
          >
            {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          </NativeButton>
        </div>
    </div>
  );
};
