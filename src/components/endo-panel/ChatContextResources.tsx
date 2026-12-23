import {
    Blocks,
    Code2,
    FileText,
    LayoutDashboard,
    Network,
    NotebookPen,
    Plus,
    ScrollText,
    Settings,
    X
} from 'lucide-react';
import React, { useState } from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import {
    getAvailableChatContextResources,
    getChatContextResourceOption,
    isChatContextResourceAvailable,
    type AiChatContextResourceId,
    type ChatContextResourceEnv
} from '../../shared/api/contracts/ai/chatContextResources';
import type { AiPageContext } from '../../shared/api/contracts/ai/pageContext';
import { AppButton } from '../../shared/ui/AppButton';
import { SPLIT_BUTTON_DROP_UP_MENU_FIXED_CLASS, SPLIT_BUTTON_MENU_ITEM_CLASS, useFixedDropUpMenuStyle, useSplitButtonMenu } from '../../shared/ui/AppSplitButton';
import {
    ICON_ACTION_BUTTON_BASE_CLASS,
    ICON_ACTION_CANCEL_CLASS
} from '../../shared/ui/surfaceClasses';
import { withCultureVars } from './endoPanelChrome';

export const getContextResourceIcon = (id: AiChatContextResourceId) => {
  if (id === 'standards') return ScrollText;
  if (id === 'feature') return Network;
  if (id === 'notes') return NotebookPen;
  if (id === 'designer') return Blocks;
  if (id === 'function') return Code2;
  if (id === 'settings') return Settings;
  if (id === 'entity') return FileText;
  return LayoutDashboard;
};

export const ChatContextResourceBadge: React.FC<{
  id: AiChatContextResourceId;
  pageContext?: AiPageContext;
  /** Translated record title for the `entity` chip (e.g. "Ticket #31"). */
  entityLabel?: string;
  onRemove: () => void;
}> = ({
  id,
  pageContext,
  entityLabel,
  onRemove,
}) => {
  const t = useCultureT();
  const option = getChatContextResourceOption(id);
  const Icon = getContextResourceIcon(id);
  const recordLabel = id === 'entity' ? entityLabel?.trim() : undefined;
  const label = recordLabel || option.badgeLabel(pageContext);

  return (
    <span
      className="inline-flex max-w-full items-center gap-1 rounded-full border border-cyan-200 bg-cyan-50/90 py-0.5 ps-1.5 pe-0.5 text-[10px] font-medium text-cyan-800"
      title={recordLabel || option.badgeTitle(pageContext)}
      data-chat-context-resource={id}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
      <AppButton
        type="button"
        closeIcon
        size="icon-sm"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onRemove}
        className="h-4 w-4 min-h-0 min-w-0 shrink-0"
        aria-label={withCultureVars(t('endo.context.removeAria'), { label: recordLabel || option.label })}
      >
        <X className="h-2.5 w-2.5" />
      </AppButton>
    </span>
  );
};

export const ChatContextResourcePicker: React.FC<{
  pageContext?: AiPageContext;
  resourceEnv?: ChatContextResourceEnv;
  attachedIds: AiChatContextResourceId[];
  entityLabel?: string;
  onAdd: (id: AiChatContextResourceId) => void;
}> = ({
  pageContext,
  resourceEnv,
  attachedIds,
  entityLabel,
  onAdd,
}) => {
  const t = useCultureT();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useSplitButtonMenu(isOpen, setIsOpen);
  const menuStyle = useFixedDropUpMenuStyle(isOpen, menuRef, { minWidth: 224 });
  const attached = new Set(attachedIds);
  const addable = getAvailableChatContextResources(pageContext, resourceEnv)
    .filter((option) => !attached.has(option.id));

  return (
    <div ref={menuRef} className="relative shrink-0" data-chat-context>
      <AppButton
        type="button"
        size="icon-sm"
        aria-label={t('endo.context.addAria')}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={addable.length === 0}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setIsOpen((open) => !open)}
        className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'h-5 w-5 min-h-0 min-w-0 shrink-0 rounded', ICON_ACTION_CANCEL_CLASS)}
        title={addable.length ? t('endo.context.addAria') : t('endo.context.allAttached')}
      >
        <Plus className="h-3 w-3" />
      </AppButton>

      {isOpen && addable.length > 0 ? (
        <div
          className={cn(SPLIT_BUTTON_DROP_UP_MENU_FIXED_CLASS, 'min-w-[14rem] max-w-[18rem] py-1')}
          style={menuStyle}
          role="listbox"
          aria-label={t('endo.context.resourcesAria')}
        >
          {addable.map((option) => {
            const ItemIcon = getContextResourceIcon(option.id);
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                className={cn(SPLIT_BUTTON_MENU_ITEM_CLASS, 'items-start gap-2 py-2')}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => {
                  onAdd(option.id);
                  setIsOpen(false);
                }}
              >
                <ItemIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600" />
                <span className="flex min-w-0 flex-col items-start gap-0.5">
                  <span className="font-medium">
                    {option.id === 'entity' && entityLabel?.trim() ? entityLabel : option.label}
                  </span>
                  <span className="text-[10px] leading-snug text-slate-400">{option.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

export const ChatContextResourceRow: React.FC<{
  pageContext?: AiPageContext;
  resourceEnv?: ChatContextResourceEnv;
  attachedIds: AiChatContextResourceId[];
  /** Translated title of the launched record, shown on the `entity` chip. */
  entityLabel?: string;
  onAdd: (id: AiChatContextResourceId) => void;
  onRemove: (id: AiChatContextResourceId) => void;
}> = ({
  pageContext,
  resourceEnv,
  attachedIds,
  entityLabel,
  onAdd,
  onRemove,
}) => {
  const activeIds = attachedIds.filter((id) => isChatContextResourceAvailable(id, pageContext, resourceEnv));

  return (
    <div className="flex flex-wrap items-center gap-1.5" data-chat-context>
      {activeIds.map((id) => (
        <ChatContextResourceBadge
          key={id}
          id={id}
          pageContext={pageContext}
          entityLabel={entityLabel}
          onRemove={() => onRemove(id)}
        />
      ))}
      <ChatContextResourcePicker
        pageContext={pageContext}
        resourceEnv={resourceEnv}
        attachedIds={attachedIds}
        entityLabel={entityLabel}
        onAdd={onAdd}
      />
    </div>
  );
};
