import {
    Check,
    ScrollText,
    Trash2,
    X
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import { ConfirmDialogShell, CreateEditModalShell, DestructiveConfirmBody, UiOptionCardGroup } from '../../shared/ui';
import { AppButton } from '../../shared/ui/AppButton';
import { AI_PANEL_DIALOG_BACKDROP_CLASS, withCultureVars } from './endoPanelChrome';
import { DEFAULT_CHAT_HANDOFF_MODE, getChatHandoffModeOption, getChatHandoffModes } from './endoPanelHandoff';
import type { ChatEditConfirmAction, ChatHandoffMode } from './endoPanelTypes';

export const ChatHandoffConfirmModal: React.FC<{
  isOpen: boolean;
  messageCount: number;
  onCancel: () => void;
  onConfirm: (mode: ChatHandoffMode) => void;
}> = ({
  isOpen,
  messageCount,
  onCancel,
  onConfirm,
}) => {
  const t = useCultureT();
  const [selectedMode, setSelectedMode] = useState<ChatHandoffMode>(DEFAULT_CHAT_HANDOFF_MODE);

  useEffect(() => {
    if (isOpen) {
      setSelectedMode(DEFAULT_CHAT_HANDOFF_MODE);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handoffModes = getChatHandoffModes(t);
  const selectedOption = getChatHandoffModeOption(selectedMode, t);

  return (
    <CreateEditModalShell
      size="md"
      backdropClassName={AI_PANEL_DIALOG_BACKDROP_CLASS}
      title={(
        <span className="inline-flex items-center gap-2 text-cyan-600">
          <ScrollText className="h-4 w-4" />
          <span className="text-slate-800">{t('endo.handoff.summarizeTitle')}</span>
        </span>
      )}
      onClose={onCancel}
      onBackdropClick={onCancel}
      footer={(
        <>
          <AppButton intent="cancel" onClick={onCancel}>
            <X className="h-3.5 w-3.5" />
            {t('actions.cancel')}
          </AppButton>
          <AppButton intent="confirm" onClick={() => onConfirm(selectedMode)}>
            <Check className="h-3.5 w-3.5" />
            {t('endo.handoff.createSummary')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-slate-600">
          {messageCount === 1
            ? t('endo.handoff.replaceOneMessage')
            : withCultureVars(t('endo.handoff.replaceManyMessages'), { count: messageCount })}
        </p>

        <UiOptionCardGroup
          value={selectedMode}
          onChange={(value) => setSelectedMode(value as ChatHandoffMode)}
          label={t('endo.handoff.summaryStyle')}
          ariaLabel={t('endo.handoff.summaryStyleAria')}
          columns={1}
          density="compact"
          accentClassName="border-cyan-300 bg-cyan-50/60"
          accentIconClassName="text-cyan-700"
          options={handoffModes.map((option) => ({
            value: option.id,
            title: option.label,
            description: option.description,
          }))}
        />

        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          {t('endo.handoff.output')} <span className="font-medium text-slate-700">{selectedOption.resultTitle}</span>
        </p>
      </div>
    </CreateEditModalShell>
  );
};

export const ChatEditConfirmModal: React.FC<{
  action: ChatEditConfirmAction | null;
  messageCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  action,
  messageCount,
  onCancel,
  onConfirm,
}) => {
  const t = useCultureT();
  if (!action) return null;

  let title = t('endo.edit.title');
  let description = t('endo.edit.description');

  if (action.type === 'deleteSingle') {
    title = t('endo.edit.deleteMessage');
    description = t('endo.edit.removeSingleMessage');
  } else if (action.type === 'truncateAfter') {
    const removedCount = messageCount - action.messageIndex - 1;
    title = t('endo.edit.rewindTitle');
    description = removedCount === 1
      ? t('endo.edit.removeOneAfter')
      : withCultureVars(t('endo.edit.removeManyAfter'), { count: removedCount });
  } else if (action.type === 'truncateFrom') {
    const removedCount = messageCount - action.messageIndex;
    title = t('endo.edit.deleteFromTitle');
    description = removedCount === 1
      ? t('endo.edit.deleteThisMessage')
      : removedCount - 1 === 1
        ? withCultureVars(t('endo.edit.deleteThisAndAfter'), { count: removedCount - 1 })
        : withCultureVars(t('endo.edit.deleteThisAndAfterPlural'), { count: removedCount - 1 });
  }

  const isDestructive = action.type === 'deleteSingle' || action.type === 'truncateFrom';

  return (
    <ConfirmDialogShell
      size="md"
      title={title}
      icon={<Trash2 className="h-4 w-4" />}
      tone={isDestructive ? 'danger' : 'default'}
      iconToneClassName={isDestructive ? 'text-rose-600' : 'text-amber-600'}
      confirmIntent={isDestructive ? 'destructive' : 'primary'}
      backdropClassName={AI_PANEL_DIALOG_BACKDROP_CLASS}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={isDestructive ? t('actions.delete') : t('actions.confirm')}
    >
      <DestructiveConfirmBody
        question={description}
        warning={isDestructive ? undefined : null}
      />
    </ConfirmDialogShell>
  );
};
