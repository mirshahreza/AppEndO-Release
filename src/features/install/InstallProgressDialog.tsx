import React from 'react';
import { AlertTriangle, CheckCircle2, Circle, House, Loader2, X, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { AppButton, CreateEditModalShell } from '../../shared/ui';
import { useCultureT } from '../../core/culture/CultureContext';
import { installKey } from '../../core/culture/translations/cultureKeyHelpers';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../shared/ui/neutralTones';

export type InstallProgressStepStatus = 'pending' | 'running' | 'done' | 'warning' | 'error';

export type InstallProgressStep = {
  id: string;
  label: string;
  status: InstallProgressStepStatus;
};

export type InstallProgressState = {
  open: boolean;
  steps: InstallProgressStep[];
  finished: boolean;
  error?: string;
  warnings?: string[];
};

type InstallProgressDialogProps = {
  progress: InstallProgressState | null;
  onClose: () => void;
  /** Left out for a node nobody signs in to. */
  onGoHome?: () => void;
  /** Shown when the install has finished. */
  readyText: string;
};

export const InstallProgressDialog: React.FC<InstallProgressDialogProps> = ({
  progress,
  onClose,
  onGoHome,
  readyText,
}) => {
  const t = useCultureT();

  if (!progress?.open) {
    return null;
  }

  const isRunning = progress.steps.some((step) => step.status === 'running');
  const canDismiss = Boolean(progress.error) && !isRunning;

  const title = t(installKey(
    progress.finished
      ? 'progress.completeTitle'
      : progress.error ? 'progress.failedTitle' : 'progress.installingTitle',
  ));

  const footer = progress.finished && onGoHome ? (
    <AppButton intent="primary" autoFocus onClick={onGoHome}>
      <House className="h-3.5 w-3.5" aria-hidden />
      {t(installKey('progress.goHome'))}
    </AppButton>
  ) : canDismiss ? (
    <AppButton intent="cancel" onClick={onClose}>
      <X className="h-3.5 w-3.5" aria-hidden />
      {t(installKey('progress.close'))}
    </AppButton>
  ) : undefined;

  return (
    <CreateEditModalShell
      title={title}
      backdrop="adminLight"
      size="md"
      showCloseButton={false}
      closeOnEscape={canDismiss}
      onClose={canDismiss ? onClose : () => undefined}
      onBackdropClick={canDismiss ? onClose : () => undefined}
      backdropClassName="install-wizard-progress-backdrop-enter"
      shellClassName="install-wizard-progress-enter"
      footer={footer}
    >
      <div className="flex flex-col items-center gap-4">
        {!progress.finished && !progress.error ? (
          <Loader2 className="h-8 w-8 animate-spin text-indigo-500" aria-hidden />
        ) : progress.finished ? (
          <CheckCircle2 className="h-10 w-10 text-emerald-500" aria-hidden />
        ) : (
          <XCircle className="h-10 w-10 text-rose-500" aria-hidden />
        )}

        {progress.finished ? (
          <div className="space-y-3 text-center" role="status">
            <p className={`text-sm leading-relaxed ${TEXT_SECONDARY_CLASS}`}>
              {readyText}
            </p>
            {progress.warnings?.length ? (
              <p className="text-sm text-amber-700 leading-relaxed">
                <bdi>{progress.warnings.join(' ')}</bdi>
              </p>
            ) : null}
          </div>
        ) : progress.error ? (
          <div className="space-y-2 text-center" role="alert">
            <p className="text-sm text-rose-700 leading-relaxed"><bdi>{progress.error}</bdi></p>
            <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>{t(installKey('progress.failedHint'))}</p>
          </div>
        ) : (
          <p className={`text-center text-sm leading-relaxed ${TEXT_MUTED_CLASS}`} role="status">
            {t(installKey('progress.applying'))}
          </p>
        )}

        <ul className="w-full space-y-2">
          {progress.steps.map((step) => (
            <li key={step.id} className="flex items-center gap-2.5 text-xs leading-snug">
              <StepStatusIcon status={step.status} />
              <span
                className={cn(
                  step.status === 'done' && TEXT_DEFAULT_CLASS,
                  step.status === 'running' && 'font-semibold text-indigo-700',
                  step.status === 'warning' && 'text-amber-700',
                  step.status === 'error' && 'text-rose-700',
                  step.status === 'pending' && TEXT_MUTED_CLASS,
                )}
              >
                {step.label}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </CreateEditModalShell>
  );
};

const StepStatusIcon: React.FC<{ status: InstallProgressStepStatus }> = ({ status }) => {
  if (status === 'done') {
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden />;
  }
  if (status === 'warning') {
    return <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden />;
  }
  if (status === 'running') {
    return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-500" aria-hidden />;
  }
  if (status === 'error') {
    return <XCircle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden />;
  }
  return <Circle className="h-4 w-4 shrink-0 text-slate-300" aria-hidden />;
};
