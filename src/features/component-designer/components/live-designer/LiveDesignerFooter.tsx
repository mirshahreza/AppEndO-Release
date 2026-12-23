import * as React from 'react';
import { useOptionalCultureT } from '../../../../core/culture/CultureContext';
import { AlertTriangle, CircleAlert } from 'lucide-react';
import type { DesignerDiagnostic } from '../../../../domain/component-designer/types';
import { getDesignerDiagnosticCategory } from '../../../../domain/component-designer/a11yDiagnostics';
import { FooterLabelDropdown } from '../../../../shared/ui';
import { ShellResponsivePopover } from '../../../../shared/ui/shell-foundation/ShellResponsivePopover';
import { cn } from '../../../../lib/utils';
import { DesignerDiagnosticsPanel } from '../DesignerDiagnosticsPanel';
import type { LiveDesignerInteractionMode } from './liveDesignerInteractionMode';
import { LIVE_DESIGNER_TOOLBOX_MINIMIZE_ABOVE_ATTR } from './liveDesignerToolboxAnchor';

const INTERACTION_MODE_OPTIONS: ReadonlyArray<{
  value: LiveDesignerInteractionMode;
  labelKey: string;
}> = [
  { value: 'inspect', labelKey: 'designer.live.inspect' },
  { value: 'interact', labelKey: 'designer.live.interact' },
];

type LiveDesignerFooterProps = {
  selectionLabel?: string | null;
  isDirty?: boolean;
  interactionMode?: LiveDesignerInteractionMode;
  onInteractionModeChange?: (mode: LiveDesignerInteractionMode) => void;
  diagnostics?: readonly DesignerDiagnostic[];
  onSelectDiagnosticNode?: (nodeId: string) => void;
};

const resolveDiagnosticsTone = (diagnostics: readonly DesignerDiagnostic[]): {
  labelKey: string;
  buttonClass: string;
  Icon: typeof CircleAlert;
} => {
  const hasError = diagnostics.some((item) => getDesignerDiagnosticCategory(item) === 'errors');
  if (hasError) {
    return {
      labelKey: 'designer.live.diagnostics.errors',
      buttonClass: 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100',
      Icon: CircleAlert,
    };
  }
  const hasWarning = diagnostics.some((item) => getDesignerDiagnosticCategory(item) === 'warnings');
  if (hasWarning) {
    return {
      labelKey: 'designer.live.diagnostics.warnings',
      buttonClass: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100',
      Icon: AlertTriangle,
    };
  }
  return {
    labelKey: 'designer.live.diagnostics.accessibility',
    buttonClass: 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100',
    Icon: AlertTriangle,
  };
};

export const LiveDesignerFooter: React.FC<LiveDesignerFooterProps> = ({
  selectionLabel = null,
  isDirty = false,
  interactionMode = 'inspect',
  onInteractionModeChange,
  diagnostics = [],
  onSelectDiagnosticNode,
}) => {
  const t = useOptionalCultureT();
  const [diagnosticsOpen, setDiagnosticsOpen] = React.useState(false);
  const hasDiagnostics = diagnostics.length > 0;
  const tone = hasDiagnostics ? resolveDiagnosticsTone(diagnostics) : null;

  React.useEffect(() => {
    if (!hasDiagnostics && diagnosticsOpen) {
      setDiagnosticsOpen(false);
    }
  }, [diagnosticsOpen, hasDiagnostics]);

  return (
    <footer
      className="flex min-h-6 shrink-0 items-center gap-2 border-t border-slate-200/80 bg-slate-50/70 px-3 py-0.5 text-xs leading-none text-slate-600 select-none"
      aria-label={t('designer.live.statusAria')}
      data-testid="live-designer-footer"
      {...{ [LIVE_DESIGNER_TOOLBOX_MINIMIZE_ABOVE_ATTR]: true }}
    >
      <div className="shrink-0" data-testid="live-designer-interaction-mode">
        <FooterLabelDropdown
          ariaLabel={t('designer.live.modeAria')}
          value={interactionMode}
          options={INTERACTION_MODE_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
          onChange={(next) => onInteractionModeChange?.(next)}
          triggerClassName="text-cyan-700 hover:text-cyan-800"
        />
      </div>
      <span className="text-slate-300" aria-hidden>|</span>
      <span className="shrink-0 font-semibold uppercase tracking-wide text-slate-600">
        {t('designer.live.selected')}
      </span>
      {selectionLabel ? (
        <span
          className="min-w-0 truncate font-mono text-slate-700"
          title={selectionLabel}
          data-testid="live-designer-selection-label"
        >
          {selectionLabel}
        </span>
      ) : (
        <span className="min-w-0 truncate text-slate-600">
          {interactionMode === 'inspect'
            ? t('designer.live.inspectHint')
            : t('designer.live.interactHint')}
        </span>
      )}
      <div className="ms-auto flex shrink-0 items-center gap-2">
        <span className="font-semibold uppercase tracking-wide" data-testid="live-designer-dirty-flag">
          {isDirty ? (
            <span className="text-amber-700">{t('designer.live.unsaved')}</span>
          ) : (
            <span>{t('designer.live.saved')}</span>
          )}
        </span>
        {hasDiagnostics && tone ? (
          <ShellResponsivePopover
            open={diagnosticsOpen}
            onOpenChange={setDiagnosticsOpen}
            placement="top-end"
            fallbackPlacement="top-start"
            portal
            ariaLabel={t('designer.live.diagnostics.documentAria')}
            className="w-[22rem] p-2"
            trigger={(
              <button
                type="button"
                data-testid="live-designer-diagnostics-button"
                className={cn(
                  'inline-flex h-5 items-center gap-1 rounded border px-1.5 text-[10px] font-semibold uppercase tracking-wide transition-colors',
                  tone.buttonClass,
                )}
                aria-label={t('designer.live.diagnostics.countAria').replace('{count}', String(diagnostics.length))}
                title={`${t(tone.labelKey)}: ${diagnostics.length}`}
              >
                <tone.Icon className="h-3 w-3" strokeWidth={2} aria-hidden />
                <span>{diagnostics.length}</span>
              </button>
            )}
          >
            <div className="mb-1.5 flex items-center justify-between gap-2 px-0.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                {t('designer.live.diagnostics.title')}
              </p>
              <span className="text-[10px] tabular-nums text-slate-400">{diagnostics.length}</span>
            </div>
            <DesignerDiagnosticsPanel
              diagnostics={diagnostics}
              onSelectNode={(nodeId) => {
                onSelectDiagnosticNode?.(nodeId);
                setDiagnosticsOpen(false);
              }}
            />
          </ShellResponsivePopover>
        ) : null}
      </div>
    </footer>
  );
};
