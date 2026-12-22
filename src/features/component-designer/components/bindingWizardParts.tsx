import * as React from 'react';
import { AlertCircle, AlertTriangle, Info, Loader2, type LucideIcon } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import type { StepWizardStepDef } from '../../../shared/ui/StepWizardShell';

/** Shared text and message pieces of the binding wizards and the create-component wizard. */

export type WizardText = {
  t: (key: string) => string;
  /** Translate, then fill `{name}` slots. Numbers use the digits of the active culture. */
  text: (key: string, params: Record<string, string | number>) => string;
  count: (value: number) => string;
};

export const useWizardText = (): WizardText => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  return React.useMemo(() => {
    const count = (value: number) => value.toLocaleString(locale);
    return {
      t,
      count,
      text: (key, params) => interpolateOperationsTemplate(
        t(key),
        Object.fromEntries(Object.entries(params).map(([name, value]) => (
          [name, typeof value === 'number' ? count(value) : value]
        ))),
      ),
    };
  }, [locale, t]);
};

/** Builds the step list from `<prefix>.step.<id>.title` / `.description`. */
export const buildWizardSteps = (
  t: (key: string) => string,
  prefix: string,
  steps: ReadonlyArray<readonly [id: string, icon: LucideIcon]>,
): StepWizardStepDef[] => steps.map(([id, icon]) => ({
  title: t(`${prefix}.step.${id}.title`),
  description: t(`${prefix}.step.${id}.description`),
  icon,
}));

/** A technical name (path, field, id) that keeps its own direction inside right-to-left text. */
export const WizardCode: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <bdi dir="ltr" className={cn('font-mono text-xs break-words', className)}>{children}</bdi>
);

/** Fills `{name}` slots of a translated sentence with elements, e.g. a `WizardCode`. */
export const fillWizardTemplate = (
  template: string,
  slots: Record<string, React.ReactNode>,
): React.ReactNode[] => template.split(/(\{\w+\})/).map((part, index) => {
  const name = part.match(/^\{(\w+)\}$/)?.[1];
  return <React.Fragment key={index}>{name && name in slots ? slots[name] : part}</React.Fragment>;
});

const NOTICE_TONE = {
  error: { icon: AlertCircle, className: 'text-rose-700' },
  warning: { icon: AlertTriangle, className: 'text-amber-800' },
  info: { icon: Info, className: TEXT_SECONDARY_CLASS },
} as const;

/** One flat message line with an optional next-step button. */
export const WizardNotice: React.FC<{
  tone: keyof typeof NOTICE_TONE;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}> = ({ tone, children, action, className }) => {
  const { icon: Icon, className: toneClassName } = NOTICE_TONE[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : tone === 'warning' ? 'status' : undefined}
      className={cn('flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 text-sm', toneClassName, className)}
    >
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div className="min-w-0">{children}</div>
      </div>
      {action}
    </div>
  );
};

export const WizardLoading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="status" className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)}>
    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
    {children}
  </p>
);

/** The active step's validation message, above the step content. */
export const WizardStepError: React.FC<{ message: string | null }> = ({ message }) => (
  message ? <WizardNotice tone="error" className="mb-3">{message}</WizardNotice> : null
);

/** Shown when a later step is opened before a resource is chosen. */
export const WizardNoResource: React.FC = () => {
  const { t } = useWizardText();
  return <WizardNotice tone="info">{t('designer.binding.wizard.noResourceYet')}</WizardNotice>;
};

/**
 * True once per opening (and per node). Connect changes the bindings and the node while the wizard is open;
 * the wizard must not start over then.
 */
export const useWizardOpening = (open: boolean, nodeId: string): (() => boolean) => {
  const openedForRef = React.useRef<string | null>(null);
  return React.useCallback(() => {
    if (!open) {
      openedForRef.current = null;
      return false;
    }
    if (openedForRef.current === nodeId) {
      return false;
    }
    openedForRef.current = nodeId;
    return true;
  }, [nodeId, open]);
};

export type WizardFact = { label: string; value: React.ReactNode };

/** Read-only label / value pairs without a box. */
export const WizardFacts: React.FC<{ facts: readonly WizardFact[] }> = ({ facts }) => (
  <dl className="grid gap-x-6 gap-y-2 ps-[4px] text-sm sm:grid-cols-[minmax(8rem,auto)_minmax(0,1fr)]">
    {facts.map((fact) => (
      <div key={fact.label} className="contents">
        <dt className={TEXT_MUTED_CLASS}>{fact.label}</dt>
        <dd className={cn('min-w-0 break-words max-sm:-mt-1.5', TEXT_DEFAULT_CLASS)}>{fact.value}</dd>
      </div>
    ))}
  </dl>
);

/** Where a form is sent. An automatic method shows both requests, because each has its own address. */
export const SubmitTarget: React.FC<{ method?: string | null; endpoint: string; createEndpoint?: string }> = ({
  method,
  endpoint,
  createEndpoint,
}) => {
  const { t } = useWizardText();
  const label = submitMethodText(t, method);
  return createEndpoint ? (
    <>
      <bdi>{label}</bdi>
      <span className="mt-0.5 flex flex-col items-start gap-0.5">
        <WizardCode>PUT {endpoint}</WizardCode>
        <WizardCode>POST {createEndpoint}</WizardCode>
      </span>
    </>
  ) : (
    <>{label ? <bdi>{label}{' '}</bdi> : null}<WizardCode>{endpoint}</WizardCode></>
  );
};

/** The binding engine names the automatic submit method in English. */
const AUTO_SUBMIT_METHODS = ['PUT / POST (auto)', 'PUT (when id present) / POST (when missing)'];

export const submitMethodText = (t: (key: string) => string, method: string | null | undefined): string => (
  method && AUTO_SUBMIT_METHODS.includes(method) ? t('designer.binding.health.submitAuto') : method ?? ''
);
