import React from 'react';
import { History, Loader2, RotateCcw, X } from 'lucide-react';

import type { RecordEventPublicRow } from '../../api/contracts/record-events';
import { canRestoreRecordEvent, formatRecordEventValue, recordEventActorStackedLabel, recordEventKindLabel, recordEventReasonStackedLabel } from '../../lib/formatRecordEventValue';
import { useCultureT } from '../../../core/culture/CultureContext';
import { AppButton } from '../AppButton';
import { TEXT_DEFAULT_CLASS } from '../neutralTones';
import { CreateEditModalShell } from '../CreateEditModalShell';
import { MountGridDateText } from '../../../app/platform/MountGridDateText';
import { RECORD_SUBJECT_TIMELINE_CULTURE, RECORD_SUBJECT_TIMELINE_FALLBACK_COPY } from './recordSubjectTimelineCulture';
import { recordEventTimelineCardTitle } from './mapRecordEventToTimelineCard';

export type RecordSubjectTimelineEventDetailDialogProps = {
  open: boolean;
  item: RecordEventPublicRow | null;
  onClose: () => void;
  onRestore?: (item: RecordEventPublicRow) => void | Promise<void>;
  isRestoring?: boolean;
  /** Why the last restore failed. */
  error?: string | null;
};

export const RecordSubjectTimelineEventDetailDialog: React.FC<RecordSubjectTimelineEventDetailDialogProps> = ({
  open,
  item,
  onClose,
  onRestore,
  isRestoring = false,
  error = null,
}) => {
  const t = useCultureT();
  if (!open || !item) {
    return null;
  }

  const title = t(
    RECORD_SUBJECT_TIMELINE_CULTURE.eventDetailTitle,
    RECORD_SUBJECT_TIMELINE_FALLBACK_COPY[RECORD_SUBJECT_TIMELINE_CULTURE.eventDetailTitle],
  );
  const actor = recordEventActorStackedLabel(item, t);
  const reason = recordEventReasonStackedLabel(item);
  const restoreLabel = t(
    RECORD_SUBJECT_TIMELINE_CULTURE.restorePreviousValue,
    RECORD_SUBJECT_TIMELINE_FALLBACK_COPY[RECORD_SUBJECT_TIMELINE_CULTURE.restorePreviousValue],
  );
  const canRestore = Boolean(onRestore) && canRestoreRecordEvent(item);

  return (
    <CreateEditModalShell
      size="md"
      title={title}
      icon={<History />}
      subtitle={<bdi>{recordEventTimelineCardTitle(item, t)}</bdi>}
      onClose={onClose}
      closeDisabled={isRestoring}
      footer={(
        <>
          <AppButton type="button" intent="cancel" size="sm" onClick={onClose} disabled={isRestoring}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.close')}
          </AppButton>
          {canRestore ? (
        <AppButton
          type="button"
          intent="primary"
          size="sm"
          disabled={isRestoring}
          onClick={() => void onRestore?.(item)}
        >
          {isRestoring
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            : <RotateCcw className="h-3.5 w-3.5" aria-hidden />}
          {restoreLabel}
        </AppButton>
          ) : null}
        </>
      )}
    >
      <dl className="grid gap-3 text-sm">
        <div>
          <dt className="text-xs text-slate-500">{t('columns.common.time')}</dt>
          <dd className={`mt-0.5 flex items-center gap-2 tabular-nums ${TEXT_DEFAULT_CLASS}`}>
            <MountGridDateText value={item.occurredAt} align="start" className="!w-auto" />
            {item.occurredAt.includes('T') ? <bdi dir="ltr">{item.occurredAt.slice(11, 16)}</bdi> : null}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">{t('recordEvents.list.kind')}</dt>
          <dd className="mt-0.5 text-slate-800">{recordEventKindLabel(item.eventKind, t)}</dd>
        </div>
        {item.field ? (
          <div>
            <dt className="text-xs text-slate-500">{t('recordEvents.list.field')}</dt>
            <dd className="mt-0.5 font-mono text-xs text-slate-700"><bdi>{item.field}</bdi></dd>
          </div>
        ) : null}
        <div>
          <dt className="text-xs text-slate-500">{t('grid.filter.from')}</dt>
          <dd className="mt-0.5 break-words text-slate-800"><bdi>{formatRecordEventValue(item.fromValue)}</bdi></dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">{t('grid.filter.to')}</dt>
          <dd className="mt-0.5 break-words text-slate-800"><bdi>{formatRecordEventValue(item.toValue)}</bdi></dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">{t('columns.common.actor')}</dt>
          <dd className="mt-0.5 text-slate-800">
            <bdi>{[actor.title, actor.subtitle].filter(Boolean).join(' · ')}</bdi>
          </dd>
        </div>
        {reason.title !== '—' ? (
          <div>
            <dt className="text-xs text-slate-500">{t('recordEvents.list.reason')}</dt>
            <dd className="mt-0.5 text-slate-800">
              {[reason.title, reason.subtitle].filter(Boolean).join(' · ')}
            </dd>
          </div>
        ) : null}
      </dl>
      {error ? <p role="alert" className="mt-3 text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
    </CreateEditModalShell>
  );
};
