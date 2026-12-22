import React, { useEffect, useMemo, useState } from 'react';
import { Check, KeyRound, User } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import type { FunctionAccessEntityKind } from '../../../shared/api/contracts/server-functions/entityAccess';
import {
  useAccessAssistantContextQuery,
  useSaveAccessAssistantContextMutation,
} from '../../../shared/api/queries/access-assistant';
import { QueryErrorPanel, StepWizardShell } from '../../../shared/ui';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { StepWizardStepDef } from '../../../shared/ui/StepWizardShell';
import { AccessAssistantAccessStep } from './AccessAssistantAccessStep';
import { AccessAssistantSubjectStep } from './AccessAssistantSubjectStep';
import { cn } from '../../../lib/utils';

/** Developer-facing texts of the shared API helper; the wizard shows its own sentence instead. */
const NO_SERVER_REASON = new Set([
  'Failed to load access assistant context.',
  'Failed to save access.',
]);

const accessErrorMessage = (error: unknown, t: (key: string) => string, fallbackKey: string): string => (
  error instanceof Error && NO_SERVER_REASON.has(error.message)
    ? t(fallbackKey)
    : formatDeleteErrorMessage(error, t, fallbackKey)
);

type AccessAssistantWizardProps = {
  open: boolean;
  pageKey: string;
  pageTitle: string;
  onClose: () => void;
};

export const AccessAssistantWizard: React.FC<AccessAssistantWizardProps> = ({
  open,
  pageKey,
  pageTitle,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const [step, setStep] = useState(0);
  const [entityKind, setEntityKind] = useState<FunctionAccessEntityKind | null>(null);
  const [entityKey, setEntityKey] = useState<string | null>(null);
  const [allowedMap, setAllowedMap] = useState<Record<string, boolean>>({});
  const [saveError, setSaveError] = useState<string | null>(null);

  const contextQuery = useAccessAssistantContextQuery(
    pageKey,
    entityKind,
    entityKey,
    open && Boolean(entityKind && entityKey),
  );
  const saveMutation = useSaveAccessAssistantContextMutation();

  useEffect(() => {
    if (!open) {
      setStep(0);
      setEntityKind(null);
      setEntityKey(null);
      setAllowedMap({});
      setSaveError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!contextQuery.data?.surfaces) {
      return;
    }
    const next: Record<string, boolean> = {};
    for (const surface of contextQuery.data.surfaces) {
      for (const fn of surface.functions) {
        next[fn.id] = fn.allowed;
      }
    }
    setAllowedMap(next);
  }, [contextQuery.data]);

  const steps = useMemo<readonly StepWizardStepDef[]>(() => [
    {
      title: t('accessAssistant.step.subject'),
      icon: User,
      description: t('accessAssistant.step.subject.description'),
    },
    {
      title: t('accessAssistant.step.access'),
      icon: KeyRound,
      description: t('accessAssistant.step.access.description'),
    },
  ], [t]);

  const surfaces = contextQuery.data?.surfaces ?? [];
  // The map must match what the server sent for this subject, or a save would clear its access.
  const canSave = contextQuery.isSuccess
    && !contextQuery.data.adminBypass
    && surfaces.some((surface) => surface.functions.length > 0);

  const toggleAllowed = (functionId: string, checked: boolean) => {
    setAllowedMap((current) => ({ ...current, [functionId]: checked }));
  };

  const handleSave = async () => {
    if (!entityKind || !entityKey || !canSave || saveMutation.isPending) {
      return false;
    }
    setSaveError(null);
    try {
      await saveMutation.mutateAsync({
        pageKey,
        payload: {
          entityKind,
          entityKey,
          allowedByFunctionId: allowedMap,
        },
      });
      onClose();
      return true;
    } catch (error) {
      setSaveError(accessErrorMessage(error, t, 'accessAssistant.save.failed'));
      return false;
    }
  };

  const canAdvanceFromStep0 = Boolean(entityKind && entityKey);

  const handleNext = () => {
    if (step === 0 && !canAdvanceFromStep0) {
      return false;
    }
    return true;
  };

  if (!open) {
    return null;
  }

  return (
    <>
      <StepWizardShell
        size="5xl"
        title={interpolateOperationsTemplate(t('accessAssistant.title'), { page: pageTitle })}
        titleIcon={KeyRound}
        steps={steps}
        step={step}
        onStepChange={(nextStep) => {
          if (nextStep > 0 && !canAdvanceFromStep0) {
            return;
          }
          setSaveError(null);
          setStep(nextStep);
        }}
        onClose={onClose}
        isBusy={saveMutation.isPending}
        onNext={handleNext}
        canMoveNext={step === 0 ? canAdvanceFromStep0 : true}
        canActivateStep={(index) => index === 0 || canAdvanceFromStep0}
        finalStepAction={{
          label: t('accessAssistant.save'),
          icon: <Check className="h-3.5 w-3.5" />,
          disabled: !canSave || saveMutation.isPending,
          onClick: () => void handleSave(),
        }}
        bodyInnerClassName={cn(
          'flex min-h-0 flex-1 flex-col',
          '!overflow-hidden',
        )}
      >
        {saveError ? (
          <div role="alert" className="mb-3 shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <bdi>{saveError}</bdi>
          </div>
        ) : null}

        {step === 0 ? (
          <AccessAssistantSubjectStep
            wizardOpen={open}
            entityKind={entityKind}
            onEntityKindChange={(kind) => {
              if (kind === entityKind) return;
              setEntityKind(kind);
              setEntityKey(null);
              setAllowedMap({});
            }}
            entityKey={entityKey}
            onEntitySelect={(key) => {
              if (key === entityKey) return;
              setEntityKey(key);
              setAllowedMap({});
            }}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {contextQuery.isLoading ? (
              <p role="status" className={cn('text-sm', TEXT_MUTED_CLASS)}>{t('accessAssistant.access.loading')}</p>
            ) : contextQuery.isError ? (
              <QueryErrorPanel
                message={accessErrorMessage(contextQuery.error, t, 'accessAssistant.access.loadFailed')}
                onRetry={() => void contextQuery.refetch()}
                isRetrying={contextQuery.isFetching}
              />
            ) : contextQuery.data?.adminBypass ? (
              <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t('accessAssistant.access.bypass')}</p>
            ) : surfaces.length === 0 ? (
              <p className={cn('text-sm', TEXT_SECONDARY_CLASS)}>{t('accessAssistant.access.empty')}</p>
            ) : (
              <AccessAssistantAccessStep
                surfaces={surfaces}
                allowedMap={allowedMap}
                onToggleAllowed={toggleAllowed}
                disabled={saveMutation.isPending}
              />
            )}
          </div>
        )}
      </StepWizardShell>
    </>
  );
};
