import React from 'react';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';

export type DestructiveConfirmBodyProps = {
  question: React.ReactNode;
  /** Defaults to the translated "cannot be undone" line; `null` hides it. */
  warning?: React.ReactNode;
  entityName?: React.ReactNode;
  entityDetail?: React.ReactNode;
  extra?: React.ReactNode;
  /** Defaults to the direction of the active culture. Set only for copy that is not translated. */
  dir?: 'ltr' | 'rtl' | 'auto';
  className?: string;
};

export const DestructiveConfirmBody: React.FC<DestructiveConfirmBodyProps> = ({
  question,
  warning,
  entityName,
  entityDetail,
  extra,
  dir,
  className,
}) => {
  const t = useOptionalCultureT();
  const direction = useOptionalCulture()?.direction ?? 'ltr';
  const warningText = warning === undefined ? t('confirmDelete.cannotUndo') : warning;

  return (
    <div className={cn('flex flex-col gap-2 text-sm text-slate-700', className)} dir={dir ?? direction}>
      <p className="text-start font-semibold text-slate-800">{question}</p>
      {warningText ? (
        <p className="text-start text-xs text-slate-600">{warningText}</p>
      ) : null}
      {entityName ? (
        <p className="text-start font-mono text-xs font-semibold break-words text-slate-700"><bdi>{entityName}</bdi></p>
      ) : null}
      {entityDetail ? (
        <p className="text-start font-mono text-xs break-words text-slate-500"><bdi>{entityDetail}</bdi></p>
      ) : null}
      {extra}
    </div>
  );
};
