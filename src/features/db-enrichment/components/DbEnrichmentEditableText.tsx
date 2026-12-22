import React, { useState } from 'react';
import { Check, Pencil } from 'lucide-react';
import type { DbEnrichmentEvidenceEntry, DbEnrichmentItemStatus } from '../../../shared/api/contracts/db-enrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import { AppButton, TEXT_MUTED_CLASS, TEXT_SUBTLE_CLASS, TYPE_CAPTION_CLASS, UiTextarea } from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { evidenceLabelKey } from '../utils/dbEnrichmentLabels';

/** #112 Phase 2 — what one piece of knowledge rests on, as one quiet line. */
export const DbEnrichmentEvidenceLine: React.FC<{ evidence?: DbEnrichmentEvidenceEntry[] }> = ({ evidence }) => {
  const t = useCultureT();
  if (!evidence || evidence.length === 0) return null;
  return (
    <p className={`mt-0.5 ${TYPE_CAPTION_CLASS} ${TEXT_SUBTLE_CLASS}`} data-testid="db-enrichment-evidence">
      <span className={`font-semibold ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.evidence.title')}: </span>
      {evidence.map((entry) => {
        const key = evidenceLabelKey(entry.basis);
        const label = key ? t(key) : entry.basis;
        return entry.note ? `${label} (${entry.note})` : label;
      }).join(' · ')}
    </p>
  );
};

type DbEnrichmentEditableTextProps = {
  text: string;
  status: DbEnrichmentItemStatus | undefined;
  evidence?: DbEnrichmentEvidenceEntry[];
  /** Shown when there is no text yet. */
  emptyLabel: string;
  /** Names the item for the textarea and buttons (e.g. the column name). */
  itemLabel: string;
  textClassName?: string;
  isSaving: boolean;
  onSave: (text: string) => Promise<unknown>;
  onVerify: () => Promise<unknown>;
  testId?: string;
};

const VERIFIABLE: ReadonlySet<DbEnrichmentItemStatus> = new Set(['inferred', 'needs-review']);

/**
 * #112 Phase 2 — a description a person can rewrite or confirm in place. Saving makes it the
 * person's text; confirming keeps the engine's text. Runs keep both.
 */
export const DbEnrichmentEditableText: React.FC<DbEnrichmentEditableTextProps> = ({
  text,
  status,
  evidence,
  emptyLabel,
  itemLabel,
  textClassName,
  isSaving,
  onSave,
  onVerify,
  testId,
}) => {
  const t = useCultureT();
  const [draft, setDraft] = useState<string | null>(null);
  const editable = status !== 'out-of-scope';
  const verifiable = Boolean(text.trim()) && status !== undefined && VERIFIABLE.has(status);

  const save = async () => {
    if (draft === null || !draft.trim()) return;
    try {
      await onSave(draft.trim());
      setDraft(null);
    } catch {
      // The caller reports the error; the draft stays for another try.
    }
  };

  if (draft !== null) {
    return (
      <div className="flex flex-col gap-1.5" data-testid={testId ? `${testId}-editor` : undefined}>
        <UiTextarea
          aiAssist={false}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          ariaLabel={t('dbEnrichment.explorer.editAria').replace('{name}', itemLabel)}
          rows={3}
          disabled={isSaving}
        />
        <div className="flex justify-end gap-1.5">
          <AppButton intent="cancel" size="sm" disabled={isSaving} onClick={() => setDraft(null)}>
            {t('dbEnrichment.explorer.cancelEdit')}
          </AppButton>
          <AppButton intent="primary" size="sm" disabled={isSaving || !draft.trim()} onClick={() => { void save(); }}>
            {t('dbEnrichment.explorer.saveEdit')}
          </AppButton>
        </div>
      </div>
    );
  }

  return (
    <div className="group flex min-w-0 items-start gap-1.5" data-testid={testId}>
      <div className="min-w-0 flex-1">
        <p className={cn('text-xs text-slate-700', textClassName)}>
          {text || <span className="text-slate-400">{emptyLabel}</span>}
        </p>
        <DbEnrichmentEvidenceLine evidence={evidence} />
      </div>
      {editable ? (
        <div className="flex shrink-0 gap-1 opacity-70 transition-opacity group-hover:opacity-100">
          {verifiable ? (
            <AppButton
              intent="confirm"
              size="icon-sm"
              disabled={isSaving}
              aria-label={t('dbEnrichment.explorer.verifyAria').replace('{name}', itemLabel)}
              title={t('dbEnrichment.explorer.verify')}
              onClick={() => { void onVerify().catch(() => undefined); }}
            >
              <Check className="h-3.5 w-3.5" />
            </AppButton>
          ) : null}
          <AppButton
            intent="utility"
            size="icon-sm"
            disabled={isSaving}
            aria-label={t('dbEnrichment.explorer.editAria').replace('{name}', itemLabel)}
            title={t('dbEnrichment.explorer.edit')}
            onClick={() => setDraft(text)}
          >
            <Pencil className="h-3.5 w-3.5" />
          </AppButton>
        </div>
      ) : null}
    </div>
  );
};
