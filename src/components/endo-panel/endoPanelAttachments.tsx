import {
    FileText,
    X
} from 'lucide-react';
import React from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import { AppButton } from '../../shared/ui/AppButton';
import { withCultureVars } from './endoPanelChrome';
import { CHAT_FILE_TYPES, chatFileUrl, resolveChatFileMimeType } from '../../shared/api/contracts/ai/chatFiles';
import { uploadAiChatFile } from '../../shared/lib/aiChatFileUpload';
import type { ChatAttachment } from './endoPanelTypes';

export const collectClipboardFiles = (clipboardData: DataTransfer): File[] => {
  const directFiles = Array.from(clipboardData.files);
  if (directFiles.length) return directFiles;

  return Array.from(clipboardData.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
};

export const normalizePastedFile = (file: File): File => {
  if (file.name.trim()) return file;
  const extension = file.type.startsWith('image/')
    ? (file.type.split('/')[1] || 'png')
    : 'bin';
  return new File([file], `pasted-${Date.now()}.${extension}`, { type: file.type || 'application/octet-stream' });
};

/** Uploads each file to the File Store; a file of a type or size the chat cannot take is skipped. */
export const filesToAttachments = async (files: File[]): Promise<ChatAttachment[]> => {
  const nextAttachments: ChatAttachment[] = [];
  for (const rawFile of files) {
    const file = normalizePastedFile(rawFile);
    const mimeType = resolveChatFileMimeType(file.name, file.type);
    const type = mimeType ? CHAT_FILE_TYPES[mimeType] : undefined;
    if (!type || file.size > type.maxBytes) continue;
    try {
      nextAttachments.push(await uploadAiChatFile(file));
    } catch {
      // Skip files the File Store refused.
    }
  }
  return nextAttachments;
};

export const formatAttachmentShortName = (name: string): string => {
  if (name.length <= 9) return name;
  return `${name.slice(0, 3)}...${name.slice(-3)}`;
};

export const PendingImageAttachmentChip: React.FC<{
  attachment: ChatAttachment;
  onRemove?: () => void;
  compact?: boolean;
}> = ({
  attachment,
  onRemove,
  compact = false,
}) => {
  const t = useCultureT();

  return (
  <div
    className="group relative"
    title={attachment.name}
  >
    <img
      src={chatFileUrl(attachment.fileId)}
      alt={attachment.name}
      className={cn('rounded object-cover', compact ? 'h-12 w-12' : 'h-14 w-14')}
    />
    {onRemove ? (
      <AppButton
        type="button"
        closeIcon
        size="icon-sm"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onRemove}
        className="absolute -right-1 -top-1 h-5 w-5 min-h-0 min-w-0 shrink-0 bg-white shadow-sm"
        aria-label={withCultureVars(t('endo.panel.removeAttachment'), { name: attachment.name })}
      >
        <X className="h-3 w-3" />
      </AppButton>
    ) : null}
  </div>
  );
};

export const PendingFileAttachmentChip: React.FC<{
  attachment: ChatAttachment;
  onRemove?: () => void;
}> = ({
  attachment,
  onRemove,
}) => (
  <div
    className="group relative inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] text-slate-700"
    title={attachment.name}
  >
    <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
    <span className="truncate max-w-[10rem] font-medium">
      {formatAttachmentShortName(attachment.name)}
    </span>
    {onRemove ? (
      <AppButton
        type="button"
        closeIcon
        size="icon-sm"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onRemove}
        className="ms-0.5 h-4 w-4 min-h-0 min-w-0 shrink-0"
        aria-label={`Remove ${attachment.name}`}
      >
        <X className="h-2.5 w-2.5" />
      </AppButton>
    ) : null}
  </div>
);
