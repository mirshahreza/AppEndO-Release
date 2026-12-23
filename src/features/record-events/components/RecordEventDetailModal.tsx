import React from 'react';
import { History, ScrollText, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { AppButton, CreateEditModalShell } from '../../../shared/ui';
import {
  formatRecordEventValue,
  recordEventActorStackedLabel,
  recordEventReasonStackedLabel,
} from '../../../shared/lib/formatRecordEventValue';
import type { RecordEventsPageModel } from '../hooks/useRecordEventsPage';
import { cn } from '../../../lib/utils';
import { formatLocaleDateTime } from '../../../shared/lib/localeDateTime';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

type RecordEventDetailModalProps = {
  page: RecordEventsPageModel;
};

const OUTCOME_LABEL_KEYS: Record<string, string> = {
  success: 'recordEvents.outcome.success',
  denied: 'recordEvents.outcome.denied',
  failed: 'recordEvents.outcome.failed',
};

const Fact: React.FC<{ label: string; wide?: boolean; children: React.ReactNode }> = ({ label, wide = false, children }) => (
  <div className={cn('min-w-0', wide && 'sm:col-span-2')}>
    <dt className={cn('text-xs', TEXT_MUTED_CLASS)}>{label}</dt>
    <dd className={cn('break-words text-sm', TEXT_DEFAULT_CLASS)}>{children}</dd>
  </div>
);

export const RecordEventDetailModal: React.FC<RecordEventDetailModalProps> = ({ page }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const item = page.selectedEvent;
  if (!item) {
    return null;
  }

  const actor = recordEventActorStackedLabel(item, t);
  const reason = recordEventReasonStackedLabel(item);
  const hasReason = Boolean(item.reasonCode || item.reasonText || item.reasonLabel);
  const outcomeKey = item.outcome ? OUTCOME_LABEL_KEYS[item.outcome] : undefined;

  return (
    <CreateEditModalShell
      size="lg"
      onClose={page.closeDetail}
      onBackdropClick={page.closeDetail}
      ariaLabel={t('recordEvents.detail.title')}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <History className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          {t('recordEvents.detail.title')}
        </span>
      )}
      footer={(
        <>
          {item.requestId ? (
            <AppButton
              size="sm"
              intent="secondary"
              className="me-auto"
              onClick={() => page.viewHttpLog(item.requestId as string)}
            >
              <ScrollText className="h-3.5 w-3.5" />
              {t('recordEvents.list.viewHttpLog')}
            </AppButton>
          ) : null}
          <AppButton intent="cancel" size="sm" onClick={page.closeDetail}>
            <X className="h-3.5 w-3.5" />
            {t('actions.close')}
          </AppButton>
        </>
      )}
    >
      <dl className="grid gap-3 sm:grid-cols-2">
        <Fact label={t('recordEvents.list.kind')}><bdi>{item.eventKind}</bdi></Fact>
        <Fact label={t('columns.common.time')}>{formatLocaleDateTime(item.occurredAt, locale)}</Fact>
        <Fact label={t('recordEvents.list.record')}>
          <bdi>{[item.subjectKind, item.subjectId].filter(Boolean).join(' ')}</bdi>
        </Fact>
        {item.outcome ? (
          <Fact label={t('recordEvents.list.outcome')}>{outcomeKey ? t(outcomeKey) : item.outcome}</Fact>
        ) : null}
        {item.field ? <Fact label={t('recordEvents.list.field')}><bdi>{item.field}</bdi></Fact> : null}
        <Fact label={t('recordEvents.list.change')} wide>
          <bdi>{formatRecordEventValue(item.fromValue)}</bdi>
          <span className="mx-1.5 inline-block rtl:rotate-180" aria-hidden="true">→</span>
          <bdi>{formatRecordEventValue(item.toValue)}</bdi>
        </Fact>
        <Fact label={t('columns.common.actor')}>
          <bdi>{actor.title}</bdi>
          {actor.subtitle ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}><bdi>{actor.subtitle}</bdi></p> : null}
        </Fact>
        {hasReason ? (
          <Fact label={t('recordEvents.list.reason')}>
            <bdi>{reason.title}</bdi>
            {reason.subtitle ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}><bdi>{reason.subtitle}</bdi></p> : null}
          </Fact>
        ) : null}
        {item.clientChannel ? <Fact label={t('recordEvents.detail.channel')}><bdi>{item.clientChannel}</bdi></Fact> : null}
        {item.requestId ? (
          <Fact label={t('recordEvents.detail.requestId')} wide>
            <bdi className="break-all font-mono text-xs">{item.requestId}</bdi>
          </Fact>
        ) : null}
      </dl>
      {page.logMessage ? (
        <p role="alert" className="mt-3 text-xs font-semibold text-amber-700">{page.logMessage}</p>
      ) : null}
    </CreateEditModalShell>
  );
};
