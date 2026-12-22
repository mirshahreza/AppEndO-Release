import { useState } from 'react';
import { AlertTriangle, Check, Copy, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import type { ClassifiedConnectionError } from '../../../shared/lib/endo/classifyConnectionError';
import { cn } from '../../../lib/utils';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type ConnectionErrorDetailModalProps = {
  error: ClassifiedConnectionError;
  onClose: () => void;
};

export const ConnectionErrorDetailModal: React.FC<ConnectionErrorDetailModalProps> = ({ error, onClose }) => {
  const t = useOptionalCultureT();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(error.detail);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 1500);
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <CreateEditModalShell
      size="maximized"
      shellClassName={CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
      ariaLabel={t('endo.connectionError.title')}
      title={(
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          {t('endo.connectionError.title')}
        </span>
      )}
      onClose={onClose}
      onBackdropClick={onClose}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
      footer={(
        <>
          <AppButton intent="secondary" size="sm" className="me-auto" onClick={() => { void handleCopy(); }}>
            {copyState === 'copied'
              ? <Check className="h-3.5 w-3.5 text-emerald-600" />
              : <Copy className="h-3.5 w-3.5" />}
            {copyState === 'copied' ? t('endo.connectionError.copied') : t('endo.connectionError.copy')}
          </AppButton>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.close')}
          </AppButton>
        </>
      )}
    >
      <p className={cn('text-sm', TEXT_DEFAULT_CLASS)}>{t(`endo.connectionError.friendly.${error.category}`)}</p>
      <div className="flex min-h-0 flex-1 flex-col gap-1">
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.connectionError.technicalDetail')}</p>
        <pre
          dir="ltr"
          className={cn('min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-slate-50 p-3 font-mono text-xs', BORDER_DEFAULT_CLASS, TEXT_STRONG_CLASS)}
        >
          {error.detail}
        </pre>
      </div>
      {copyState === 'failed' ? (
        <p role="alert" className="text-xs font-semibold text-rose-600">{t('endo.connectionError.copyFailed')}</p>
      ) : null}
    </CreateEditModalShell>
  );
};
