import { EMPTY_DATE_TEXT } from '../../shared/lib/gridDateFormat';
import {
    ChevronDown,
    Eye,
    Gauge,
    Image,
    MessageSquare,
    Mic,
    Volume2,
    Wrench
} from 'lucide-react';
import React from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { cn } from '../../lib/utils';
import type { AgentPlanActMode } from '../../shared/api/contracts/ai/agentTypes';
import { AI_AUTONOMY_TIERS, type AiAutonomyAccess, type AiAutonomyTier } from '../../shared/api/contracts/ai/autonomyTiers';
import type { AiAutonomyEvalCeiling, EvalCeilingReason } from '../../shared/api/contracts/ai/evalAutonomy';
import {
  SPLIT_BUTTON_DROP_UP_MENU_FIXED_CLASS,
  SPLIT_BUTTON_MENU_ITEM_CLASS,
  useFixedDropUpMenuStyle,
  useSplitButtonMenu,
} from '../../shared/ui/AppSplitButton';
import { AI_CAPABILITY_GROUPS, getAiProviderLabel, isAiModelEmbeddingOnly } from '../../shared/api/contracts/ai/constants';
import type { AiAvailableModel, AiModelCapabilities } from '../../shared/api/contracts/ai/types';
import { AiCapabilityGroupSeparator, renderAiModelEmbeddingOnlyLabel } from '../../shared/lib/aiModelCapabilityDisplay';
import {
    ICON_ACTION_BUTTON_BASE_CLASS,
    ICON_ACTION_CANCEL_CLASS
} from '../../shared/ui/surfaceClasses';


export const PANEL_MIN_WIDTH = 792;

export const PANEL_MAX_WIDTH = 2196;

export const PANEL_MIN_HEIGHT = 682;

export const PANEL_DEFAULT_WIDTH = 1026;

export const PANEL_DEFAULT_HEIGHT = 1202;

export const AI_PANEL_DOCK_SPLITTER_CLASS =
  'absolute top-0 bottom-0 z-10 w-1.5 shrink-0 cursor-col-resize touch-none bg-transparent hover:bg-primary-500/25 active:bg-primary-500/40';

export const PANEL_MAXIMIZE_INSET = 16;

export const AI_PANEL_DOCK_BUTTON_ACTIVE_CLASS =
  'bg-sky-50 text-sky-500 hover:bg-sky-50 hover:text-sky-600';

/** Chat-panel surface palette — white theme aligned with the main app shell. */
export const AI_PANEL_BORDER_CLASS = 'border-slate-200';

export const AI_PANEL_SURFACE_CLASS = 'bg-white';

export const AI_PANEL_HEADER_SURFACE_CLASS = 'bg-white';

export const AI_PANEL_SUBBAR_SURFACE_CLASS = 'bg-white';

/** Top header rows — darkest at top, lighter toward the chat body. */
export const AI_PANEL_HEADER_ROW1_SURFACE_CLASS = 'bg-slate-100';

export const AI_PANEL_HEADER_ROW2_SURFACE_CLASS = 'bg-slate-50';

export const AI_PANEL_HEADER_ROW3_SURFACE_CLASS = 'bg-white';

export const AI_PANEL_BODY_SURFACE_CLASS = 'bg-white';

export const AI_PANEL_FOOTER_SURFACE_CLASS = 'bg-white';

export const AI_PANEL_CARD_SURFACE_CLASS = 'bg-white';

export const AI_PANEL_PROMPT_BOX_CLASS = 'px-2 pt-2 pb-1';

export const AI_PANEL_PROMPT_SURFACE_CLASS = 'bg-white';

export const AI_PANEL_PROMPT_INPUT_SURFACE_CLASS =
  '!bg-transparent hover:!bg-transparent data-[hover=true]:!bg-transparent';

export const AI_PANEL_ASSISTANT_AVATAR_CLASS =
  'border border-cyan-200/80 bg-cyan-50/90 text-primary-600 shadow-lg shadow-slate-400/35 ring-2 ring-white';

export const AI_PANEL_MAIN_HEADER_HEIGHT_CLASS = 'h-8';

export const AI_PANEL_MAIN_HEADER_HEIGHT_DOCKED_CLASS = 'h-8';

export const AI_PANEL_SUBBAR_INSET_CLASS = 'px-2';

export const AI_PANEL_HEADER_ICON_BUTTON_CLASS = 'h-5 w-5';

export const AI_PANEL_HEADER_ACTION_SEPARATOR_CLASS =
  `mx-[2px] h-3 shrink-0 border-l ${AI_PANEL_BORDER_CLASS}`;

export const AI_PANEL_PROMPT_TOOLBAR_SEPARATOR_CLASS =
  `mx-0.5 h-2.5 shrink-0 border-l ${AI_PANEL_BORDER_CLASS}`;

export const AiPanelPromptToolbarSeparator = () => (
  <span className={AI_PANEL_PROMPT_TOOLBAR_SEPARATOR_CLASS} aria-hidden="true" />
);

export const withCultureVars = (text: string, vars: Record<string, string | number>): string => (
  Object.entries(vars).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, String(value)),
    text,
  )
);

export const AGENT_PLAN_ACT_OPTIONS = (t: TranslationFn): { id: AgentPlanActMode; label: string; title: string }[] => [
  { id: 'review', label: t('endo.planMode.review.label'), title: t('endo.planMode.review.title') },
  { id: 'implement', label: t('endo.planMode.implement.label'), title: t('endo.planMode.implement.title') },
];

export const AgentPlanActToggle: React.FC<{
  mode: AgentPlanActMode;
  onChange: (mode: AgentPlanActMode) => void;
  disabled?: boolean;
}> = ({ mode, onChange, disabled }) => {
  const t = useCultureT();

  return (
  <div
    className="flex h-5 items-center rounded border border-slate-200 bg-slate-50/80 p-0.5 text-[10px] leading-none"
    role="group"
    aria-label={t('endo.planMode.ariaLabel')}
  >
    {AGENT_PLAN_ACT_OPTIONS(t).map((option) => {
      const isActive = option.id === mode;
      return (
        <button
          key={option.id}
          type="button"
          disabled={disabled}
          title={option.title}
          aria-pressed={isActive}
          className={cn(
            'rounded px-1.5 py-0.5 font-medium transition-colors',
            isActive ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700',
            disabled && 'cursor-not-allowed opacity-50',
          )}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      );
    })}
  </div>
  );
};

const AUTONOMY_TIER_KEYS: Record<AiAutonomyTier, { label: string; title: string }> = {
  ADVISOR_ONLY: { label: 'endo.autonomy.advisorOnly.label', title: 'endo.autonomy.advisorOnly.title' },
  CO_PILOT: { label: 'endo.autonomy.coPilot.label', title: 'endo.autonomy.coPilot.title' },
  AUTOPILOT: { label: 'endo.autonomy.autopilot.label', title: 'endo.autonomy.autopilot.title' },
};

const AUTONOMY_TIER_ICON_CLASS: Record<AiAutonomyTier, string> = {
  ADVISOR_ONLY: 'text-slate-500',
  CO_PILOT: 'text-indigo-600',
  AUTOPILOT: 'text-amber-600',
};

/** #31 decision 20 — why a tier above the eval ceiling is not offered. */
const EVAL_CEILING_REASON_KEYS: Record<EvalCeilingReason, string | null> = {
  'no-live-number': 'endo.autonomy.evalCeiling.noLiveNumber',
  'below-autopilot-bar': 'endo.autonomy.evalCeiling.belowAutopilotBar',
  'below-co-pilot-bar': 'endo.autonomy.evalCeiling.belowCoPilotBar',
  'meets-autopilot-bar': null,
};

/** True when the eval ceiling of the run's kind of work forbids `tier`. */
export const isTierAboveEvalCeiling = (tier: AiAutonomyTier, ceiling: AiAutonomyEvalCeiling | undefined): boolean => (
  Boolean(ceiling) && AI_AUTONOMY_TIERS.indexOf(tier) > AI_AUTONOMY_TIERS.indexOf(ceiling!.maxTier)
);

/**
 * The tier this chat sends: the chosen one when the roles and the eval ceiling allow it, else the
 * default lowered to the ceiling (the server caps the run the same way).
 */
export const resolveChatAutonomyTier = (
  access: AiAutonomyAccess | undefined,
  ceiling: AiAutonomyEvalCeiling | undefined,
  chosen: AiAutonomyTier | undefined,
): AiAutonomyTier | undefined => {
  if (!access) return undefined;
  if (chosen && access.allowedTiers.includes(chosen) && !isTierAboveEvalCeiling(chosen, ceiling)) return chosen;
  return isTierAboveEvalCeiling(access.defaultTier, ceiling) ? ceiling!.maxTier : access.defaultTier;
};

/**
 * #31 — how much the agent may apply without asking; only the tiers the user's roles allow.
 * A tier above the eval ceiling of this page's kind of work (decision 20) is shown disabled with
 * the reason. The prompt toolbar has no room for a label, so the gauge's color names the tier.
 */
export const AgentAutonomyDropdown: React.FC<{
  tier: AiAutonomyTier;
  allowedTiers: readonly AiAutonomyTier[];
  evalCeiling?: AiAutonomyEvalCeiling;
  onChange: (tier: AiAutonomyTier) => void;
  disabled?: boolean;
}> = ({ tier, allowedTiers, evalCeiling, onChange, disabled }) => {
  const t = useCultureT();
  const [isOpen, setIsOpen] = React.useState(false);
  const menuRef = useSplitButtonMenu(isOpen, setIsOpen);
  const menuStyle = useFixedDropUpMenuStyle(isOpen, menuRef, { minWidth: 224, align: 'end' });
  const activeLabel = t(AUTONOMY_TIER_KEYS[tier].label);

  return (
    <div ref={menuRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        className={cn(
          'flex h-5 items-center gap-0.5 rounded px-1 text-[10px] leading-none text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700',
          disabled && 'cursor-not-allowed opacity-50',
        )}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`${t('endo.autonomy.ariaLabel')}: ${activeLabel}`}
        title={`${activeLabel} — ${t(AUTONOMY_TIER_KEYS[tier].title)}`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setIsOpen((open) => !open)}
      >
        <Gauge className={cn('h-3 w-3 shrink-0', AUTONOMY_TIER_ICON_CLASS[tier])} aria-hidden />
        <ChevronDown className={cn('h-2.5 w-2.5 shrink-0 transition-transform', isOpen && 'rotate-180')} aria-hidden />
      </button>
      {isOpen ? (
        <div
          className={cn(SPLIT_BUTTON_DROP_UP_MENU_FIXED_CLASS, 'min-w-[14rem] py-1')}
          style={menuStyle}
          role="listbox"
          aria-label={t('endo.autonomy.ariaLabel')}
        >
          {allowedTiers.map((id) => {
            const isSelected = id === tier;
            const blockedReasonKey = isTierAboveEvalCeiling(id, evalCeiling)
              ? EVAL_CEILING_REASON_KEYS[evalCeiling!.reason]
              : null;
            const blockedReason = blockedReasonKey ? t(blockedReasonKey) : null;
            return (
              <button
                key={id}
                type="button"
                role="option"
                aria-selected={isSelected}
                aria-disabled={blockedReason ? true : undefined}
                disabled={Boolean(blockedReason)}
                title={blockedReason ?? undefined}
                className={cn(
                  SPLIT_BUTTON_MENU_ITEM_CLASS,
                  'flex-col items-start gap-0.5',
                  isSelected && 'bg-indigo-50 text-indigo-700',
                  blockedReason && 'cursor-not-allowed opacity-60',
                )}
                onClick={() => {
                  if (blockedReason) return;
                  onChange(id);
                  setIsOpen(false);
                }}
              >
                <span className="font-medium">{t(AUTONOMY_TIER_KEYS[id].label)}</span>
                <span className="text-[10px] font-normal text-slate-500">{blockedReason ?? t(AUTONOMY_TIER_KEYS[id].title)}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

export const getAiPanelDockButtonClassName = (isActive: boolean) => cn(
  ICON_ACTION_BUTTON_BASE_CLASS,
  AI_PANEL_HEADER_ICON_BUTTON_CLASS,
  isActive ? AI_PANEL_DOCK_BUTTON_ACTIVE_CLASS : ICON_ACTION_CANCEL_CLASS,
);

export const DEFAULT_CHAT_TITLE_KEY = 'endo.chat.defaultTitle';

export const getCapabilityIcons = (t: TranslationFn): Array<{
  key: keyof AiModelCapabilities;
  icon: React.ReactNode;
  label: string;
}> => [
  { key: 'chat', icon: <MessageSquare className="h-3 w-3" />, label: t('endo.capability.chat') },
  { key: 'vision', icon: <Eye className="h-3 w-3" />, label: t('endo.capability.vision') },
  { key: 'imageGeneration', icon: <Image className="h-3 w-3" />, label: t('endo.capability.image') },
  { key: 'speechToText', icon: <Mic className="h-3 w-3" />, label: t('endo.capability.speechToText') },
  { key: 'textToSpeech', icon: <Volume2 className="h-3 w-3" />, label: t('endo.capability.textToSpeech') },
  { key: 'tools', icon: <Wrench className="h-3 w-3" />, label: t('endo.capability.tools') },
];

export const renderCapabilities = (capabilities: AiModelCapabilities, t: TranslationFn, size: 'sm' | 'xs' = 'sm') => {
  if (isAiModelEmbeddingOnly({ capabilities })) {
    return renderAiModelEmbeddingOnlyLabel();
  }

  const capabilityIcons = getCapabilityIcons(t);
  const groups = AI_CAPABILITY_GROUPS
    .map((group) => (
      group
        .map((key) => capabilityIcons.find((item) => item.key === key))
        .filter((item): item is (typeof capabilityIcons)[number] => (
          Boolean(item && capabilities[item.key])
        ))
    ))
    .filter((group) => group.length > 0);

  return (
    <div className="flex flex-wrap items-center gap-1">
      {groups.map((group, groupIndex) => (
        <React.Fragment key={group.map((item) => item.key).join('-')}>
          {groupIndex > 0 ? <AiCapabilityGroupSeparator className="h-4" /> : null}
          {group.map((item) => (
            <span
              key={item.key}
              className={cn(
                'inline-flex items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-600',
                size === 'sm' ? 'h-5 w-5' : 'h-4 w-4',
              )}
              title={item.label}
              aria-label={item.label}
            >
              {item.icon}
            </span>
          ))}
        </React.Fragment>
      ))}
    </div>
  );
};

export const getDefaultPanelHeight = () => Math.min(PANEL_DEFAULT_HEIGHT, window.innerHeight - 120);

export const getCenteredPanelPos = (width: number, height: number) => ({
  x: Math.max(10, Math.round((window.innerWidth - width) / 2)),
  y: Math.max(10, Math.round((window.innerHeight - height) / 2)),
});

export const createDefaultFloatingPanelGeometry = () => {
  const height = getDefaultPanelHeight();
  const width = PANEL_DEFAULT_WIDTH;
  return {
    size: { width, height },
    pos: getCenteredPanelPos(width, height),
  };
};

export const groupModelsByProvider = (models: AiAvailableModel[]) => {
  const groups = new Map<string, AiAvailableModel[]>();

  for (const model of models) {
    const label = getAiProviderLabel(model.provider, model.providerLabel);
    const existing = groups.get(label) ?? [];
    existing.push(model);
    groups.set(label, existing);
  }

  return Array.from(groups.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([providerLabel, providerModels]) => ({
      providerLabel,
      models: providerModels.sort((left, right) => left.name.localeCompare(right.name)),
    }));
};

export const formatChatDate = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY_DATE_TEXT;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const isChatSessionNotFoundError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return /not found|HTTP 404|\b404\b/i.test(message);
};

export const AI_PANEL_DIALOG_BACKDROP_CLASS = 'z-[110]';

export const getMaximizedPanelBounds = () => ({
  x: PANEL_MAXIMIZE_INSET,
  y: PANEL_MAXIMIZE_INSET,
  width: Math.max(PANEL_MIN_WIDTH, window.innerWidth - PANEL_MAXIMIZE_INSET * 2),
  height: Math.max(PANEL_MIN_HEIGHT, window.innerHeight - PANEL_MAXIMIZE_INSET * 2),
});

export const formatLocalizedQueuedPlaceholder = (queuedCount: number, t: TranslationFn): string => {
  if (queuedCount <= 0) {
    return t('endo.prompt.askPlaceholder');
  }
  if (queuedCount === 1) {
    return t('endo.prompt.queuedOne');
  }
  return withCultureVars(t('endo.prompt.queuedMany'), { count: queuedCount });
};
