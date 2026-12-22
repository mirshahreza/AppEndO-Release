import React from 'react';
import { Sparkles } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { formatUnifiedDiffPreview } from '../../lib/changeSetPreview';
import { getChatTextDirection } from '../../lib/chatTextDirection';
import { ConfirmDialogShell } from '../ConfirmDialogShell';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../neutralTones';
import { TYPE_EYEBROW_CLASS } from '../typographyRoles';

export type AiEditPreviewDialogProps = {
  open: boolean;
  title: string;
  beforeText: string;
  afterText: string;
  isApplying?: boolean;
  error?: string;
  onClose: () => void;
  onApply: () => void;
};

const LABEL_CLASS = cn('ps-[4px] text-start', TYPE_EYEBROW_CLASS, TEXT_MUTED_CLASS);
const TEXT_BOX_CLASS = cn(
  'max-h-48 overflow-auto rounded-md border p-3 text-start font-sans text-sm break-words whitespace-pre-wrap',
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
);

const renderDiffLine = (line: string, index: number) => {
  const toneClass = line.startsWith('+')
    ? 'text-emerald-700 bg-emerald-50'
    : line.startsWith('-')
      ? 'text-rose-700 bg-rose-50'
      : TEXT_SECONDARY_CLASS;

  return (
    <div key={`${index}-${line}`} className={cn('px-2 py-0.5 font-mono text-xs leading-relaxed', toneClass)}>
      {line}
    </div>
  );
};

export const AiEditPreviewDialog: React.FC<AiEditPreviewDialogProps> = ({
  open,
  title,
  beforeText,
  afterText,
  isApplying = false,
  error,
  onClose,
  onApply,
}) => {
  const t = useOptionalCultureT();
  const beforeDir = React.useMemo(() => getChatTextDirection(beforeText), [beforeText]);
  const afterDir = React.useMemo(() => getChatTextDirection(afterText), [afterText]);
  const diffPreview = React.useMemo(
    () => (beforeText === afterText ? '' : formatUnifiedDiffPreview(beforeText, afterText)),
    [afterText, beforeText],
  );
  const diffDir = React.useMemo(() => getChatTextDirection(diffPreview), [diffPreview]);
  const canApply = Boolean(afterText.trim()) && beforeText !== afterText && !error;

  return (
    <ConfirmDialogShell
      open={open}
      title={title}
      icon={<Sparkles className="h-4 w-4" />}
      iconToneClassName="text-indigo-600"
      size="lg"
      onClose={onClose}
      onConfirm={onApply}
      confirmIntent="confirm"
      confirmLabel={t('actions.apply')}
      isConfirming={isApplying}
      confirmingLabel={t('actions.applying')}
      confirmDisabled={!canApply}
      error={error}
      bodyClassName="flex flex-col gap-3"
    >
      {diffPreview ? (
        <div className="flex flex-col gap-[2px]">
          <span className={LABEL_CLASS}>{t('aiAssist.preview.changes')}</span>
          <pre
            dir={diffDir}
            className={cn('max-h-40 overflow-auto rounded-md border p-1 text-start', BORDER_DEFAULT_CLASS)}
          >
            {diffPreview.split('\n').map(renderDiffLine)}
          </pre>
        </div>
      ) : null}
      {!error && beforeText === afterText ? (
        <p role="status" className={cn('text-start text-xs', TEXT_SECONDARY_CLASS)}>{t('aiAssist.preview.noChange')}</p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="flex flex-col gap-[2px]">
          <span className={LABEL_CLASS}>{t('aiAssist.preview.before')}</span>
          <pre
            dir={beforeDir}
            className={TEXT_BOX_CLASS}
          >
            {beforeText || '—'}
          </pre>
        </div>
        <div className="flex flex-col gap-[2px]">
          <span className={LABEL_CLASS}>{t('aiAssist.preview.after')}</span>
          <pre
            dir={afterDir}
            className={TEXT_BOX_CLASS}
          >
            {afterText || '—'}
          </pre>
        </div>
      </div>
    </ConfirmDialogShell>
  );
};
