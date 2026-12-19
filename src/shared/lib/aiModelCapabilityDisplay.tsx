import React from 'react';
import {
  Eye,
  Image,
  MessageSquare,
  Mic,
  Volume2,
  Wrench,
} from 'lucide-react';
import {
  AI_CAPABILITY_GROUPS,
  AI_CAPABILITY_SEPARATOR_CLASS,
  AI_MODEL_EMBEDDING_ONLY_DISPLAY_LABEL,
  isAiModelEmbeddingOnly,
} from '../api/contracts/ai/constants';
import type { AiModelCapabilities } from '../api/contracts/ai/types';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { lookupEmbeddedEnglish } from '../../core/culture/embeddedTranslationBundles';
import { cn } from '../../lib/utils';

const CAPABILITY_ICON_CLASS = 'h-3.5 w-3.5';
const CAPABILITY_FORM_BADGE_ICON_CLASS = 'h-3 w-3 shrink-0';

const AI_MODEL_EMBEDDING_ONLY_LABEL_CLASS =
  'inline-flex h-6 items-center rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-600';

type DisplayCapabilityKey = (typeof AI_CAPABILITY_GROUPS)[number][number];

const capabilityIcon = (key: DisplayCapabilityKey, className: string) => {
  const props = { className };
  switch (key) {
    case 'chat':
      return <MessageSquare {...props} />;
    case 'vision':
      return <Eye {...props} />;
    case 'imageGeneration':
      return <Image {...props} />;
    case 'speechToText':
      return <Mic {...props} />;
    case 'textToSpeech':
      return <Volume2 {...props} />;
    case 'tools':
      return <Wrench {...props} />;
    default: {
      const _exhaustive: never = key;
      return _exhaustive;
    }
  }
};

const AI_CAPABILITY_ICONS: Record<DisplayCapabilityKey, React.ReactNode> = {
  chat: capabilityIcon('chat', CAPABILITY_ICON_CLASS),
  vision: capabilityIcon('vision', CAPABILITY_ICON_CLASS),
  imageGeneration: capabilityIcon('imageGeneration', CAPABILITY_ICON_CLASS),
  speechToText: capabilityIcon('speechToText', CAPABILITY_ICON_CLASS),
  textToSpeech: capabilityIcon('textToSpeech', CAPABILITY_ICON_CLASS),
  tools: capabilityIcon('tools', CAPABILITY_ICON_CLASS),
};

const resolveCapabilityLabel = (key: DisplayCapabilityKey, t?: TranslationFn) => {
  const translationKey = `settings.ai.capability.${key}`;
  return t ? t(translationKey) : lookupEmbeddedEnglish(translationKey);
};

const AI_MODEL_FORM_CAPABILITY_BADGE_ACTIVE_CLASS =
  'border-emerald-200 bg-emerald-50 text-emerald-700';
const AI_MODEL_FORM_CAPABILITY_BADGE_INACTIVE_CLASS =
  'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-500';

type AiModelCapabilityToggleBadgesProps = {
  capabilities: AiModelCapabilities;
  disabled?: boolean;
  onToggle: (key: DisplayCapabilityKey, enabled: boolean) => void;
  t?: TranslationFn;
};

/** Compact toggle badges for the AI model create/edit form (below Model ID). */
export const AiModelCapabilityToggleBadges: React.FC<AiModelCapabilityToggleBadgesProps> = ({
  capabilities,
  disabled = false,
  onToggle,
  t,
}) => {
  if (isAiModelEmbeddingOnly({ capabilities })) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {renderAiModelEmbeddingOnlyLabel()}
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      {AI_CAPABILITY_GROUPS.map((group, groupIndex) => (
        <React.Fragment key={group.join('-')}>
          {groupIndex > 0 ? <AiCapabilityGroupSeparator className="mx-0.5" /> : null}
          {group.map((key) => {
            const enabled = capabilities[key];
            const label = resolveCapabilityLabel(key, t);

            return (
              <button
                key={key}
                type="button"
                disabled={disabled}
                aria-pressed={enabled}
                title={label}
                onClick={() => onToggle(key, !enabled)}
                className={cn(
                  'inline-flex h-5 items-center gap-0.5 rounded-md border px-1.5 text-[10px] font-semibold transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-100',
                  'disabled:pointer-events-none disabled:opacity-60',
                  enabled
                    ? AI_MODEL_FORM_CAPABILITY_BADGE_ACTIVE_CLASS
                    : AI_MODEL_FORM_CAPABILITY_BADGE_INACTIVE_CLASS,
                )}
              >
                {capabilityIcon(key, CAPABILITY_FORM_BADGE_ICON_CLASS)}
                <span className="max-w-[7rem] truncate">{label}</span>
              </button>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
};

export const AiCapabilityGroupSeparator = ({
  className,
}: {
  className?: string;
}) => (
  <span className={cn(AI_CAPABILITY_SEPARATOR_CLASS, className)} aria-hidden />
);

export const renderAiModelEmbeddingOnlyLabel = () => (
  <span className={AI_MODEL_EMBEDDING_ONLY_LABEL_CLASS}>
    {AI_MODEL_EMBEDDING_ONLY_DISPLAY_LABEL}
  </span>
);

/** Grid cell: semantic icon per capability; embedding-only models show a text label instead. */
export const renderAiModelCapabilitiesCell = (
  capabilities: AiModelCapabilities,
  t?: TranslationFn,
) => {
  if (isAiModelEmbeddingOnly({ capabilities })) {
    return renderAiModelEmbeddingOnlyLabel();
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {AI_CAPABILITY_GROUPS.map((group, groupIndex) => (
        <React.Fragment key={group.join('-')}>
          {groupIndex > 0 ? <AiCapabilityGroupSeparator /> : null}
          {group.map((key) => {
            const enabled = capabilities[key];
            const label = resolveCapabilityLabel(key, t);
            const notSupported = t
              ? t('settings.ai.capability.notSupported').replace('{label}', label)
              : `${label} (not supported)`;
            const notSupportedAria = t
              ? t('settings.ai.capability.notSupportedAria').replace('{label}', label)
              : `${label} not supported`;

            return (
              <span
                key={key}
                className={cn(
                  'inline-flex h-6 w-6 items-center justify-center',
                  enabled ? 'text-emerald-600' : 'text-slate-300',
                )}
                title={enabled ? label : notSupported}
                aria-label={enabled ? label : notSupportedAria}
              >
                {AI_CAPABILITY_ICONS[key]}
              </span>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
};
