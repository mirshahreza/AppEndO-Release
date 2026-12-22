import type { RecordEventPublicRow } from '../../api/contracts/record-events';
import {
  formatRecordEventValue,
  recordEventActorStackedLabel,
  recordEventKindLabel,
  recordEventReasonStackedLabel,
} from '../../lib/formatRecordEventValue';

export type RecordSubjectTimelineCardBody = {
  title: string;
  lead: string;
  facts: Array<{ label: string; value: string }>;
};

type LabelLookup = (key: string) => string;

/** Pass `t` for culture labels; without it the stored codes and English labels are used. */
export function recordEventTimelineCardTitle(item: RecordEventPublicRow, t?: LabelLookup): string {
  if (item.projection === 'auth') {
    return t ? t('recordEvents.list.signIn') : 'Sign-in';
  }
  if (item.field) {
    return item.field;
  }
  return t ? recordEventKindLabel(item.eventKind, t) : item.eventKind;
}

export function mapRecordEventToTimelineCard(item: RecordEventPublicRow, t?: LabelLookup): RecordSubjectTimelineCardBody {
  const label = (key: string, fallback: string) => (t ? t(key) : fallback);
  const title = recordEventTimelineCardTitle(item, t);
  const fromText = formatRecordEventValue(item.fromValue);
  const toText = formatRecordEventValue(item.toValue);
  const lead =
    item.eventKind === 'field.changed' && (item.fromValue != null || item.toValue != null)
      ? `${fromText} → ${toText}`
      : '';
  const actor = recordEventActorStackedLabel(item, t);
  const reason = recordEventReasonStackedLabel(item);
  const facts: Array<{ label: string; value: string }> = [
    { label: label('recordEvents.list.kind', 'Kind'), value: t ? recordEventKindLabel(item.eventKind, t) : item.eventKind },
  ];
  if (item.field) {
    facts.push({ label: label('recordEvents.list.field', 'Field'), value: item.field });
  }
  if (actor.title !== '—') {
    facts.push({
      label: label('columns.common.actor', 'Actor'),
      value: [actor.title, actor.subtitle].filter(Boolean).join(' · '),
    });
  }
  if (reason.title !== '—') {
    facts.push({
      label: label('recordEvents.list.reason', 'Reason'),
      value: [reason.title, reason.subtitle].filter(Boolean).join(' · '),
    });
  }
  if (item.outcome && item.outcome !== 'success') {
    facts.push({ label: label('recordEvents.list.outcome', 'Outcome'), value: item.outcome });
  }
  return { title, lead, facts };
}
