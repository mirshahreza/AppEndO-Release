import React, { useEffect, useState } from 'react';
import { Check, Lightbulb, Pencil, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { sqlHasValuePlaceholder, type DbEnrichmentQuerySuggestion } from '../../../shared/api/contracts/db-enrichment';
import {
  formatDbEnrichmentError,
  useDbEnrichmentQuerySuggestionsQuery,
  useReviewDbEnrichmentQuerySuggestionMutation,
} from '../../../shared/api/queries/dbEnrichment';
import {
  AppButton,
  BORDER_DEFAULT_CLASS,
  CreateEditModalShell,
  FormField,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  UiTextarea,
  showAppFeedbackToast,
} from '../../../shared/ui';

/**
 * #112 Phase 6c — the approve form: the question and the SQL, both editable. The log keeps no
 * values, so every `?` is replaced by a value before the query is saved as verified.
 */
const SuggestionDialog: React.FC<{
  dataSourceId: string;
  suggestion: DbEnrichmentQuerySuggestion | null;
  onClose: () => void;
}> = ({ dataSourceId, suggestion, onClose }) => {
  const t = useCultureT();
  const mutation = useReviewDbEnrichmentQuerySuggestionMutation(dataSourceId);
  const [question, setQuestion] = useState('');
  const [sql, setSql] = useState('');

  useEffect(() => {
    setQuestion(suggestion?.question ?? '');
    setSql(suggestion?.sql ?? '');
  }, [suggestion]);

  if (!suggestion) return null;
  const placeholder = sqlHasValuePlaceholder(sql);
  const canApprove = Boolean(question.trim() && sql.trim()) && !placeholder && !mutation.isPending;

  const approve = () => {
    mutation.mutate({ action: 'approve', id: suggestion.id, questionText: question.trim(), sql: sql.trim() }, {
      onSuccess: () => {
        showAppFeedbackToast(t('dbEnrichment.suggestions.approved'), { type: 'success' });
        onClose();
      },
      onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
    });
  };

  return (
    <CreateEditModalShell
      size="2xl"
      title={t('dbEnrichment.suggestions.dialogTitle')}
      ariaLabel={t('dbEnrichment.suggestions.dialogTitle')}
      gradient={false}
      onClose={mutation.isPending ? () => undefined : onClose}
      onBackdropClick={mutation.isPending ? () => undefined : onClose}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <AppButton intent="cancel" size="sm" disabled={mutation.isPending} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('dbEnrichment.questions.cancel')}
          </AppButton>
          <AppButton intent="confirm" size="sm" disabled={!canApprove} onClick={approve}>
            <Check className="h-3.5 w-3.5" />
            {t('dbEnrichment.suggestions.approve')}
          </AppButton>
        </div>
      )}
    >
      <div className="flex flex-col gap-4" data-testid="db-enrichment-suggestion-dialog">
        <FormField label={t('dataStudio.verifiedQueries.question')} reserveHintSlot={false}>
          <UiTextarea
            aiAssist={false}
            rows={2}
            value={question}
            maxLength={2000}
            onChange={(event) => setQuestion(event.target.value)}
            ariaLabel={t('dataStudio.verifiedQueries.question')}
          />
        </FormField>
        <FormField label={t('dataStudio.verifiedQueries.kindSql')} hint={t('dbEnrichment.suggestions.sqlHint')} reserveHintSlot={false}>
          <UiTextarea
            aiAssist={false}
            rows={8}
            value={sql}
            maxLength={20000}
            dir="ltr"
            className="font-mono text-xs"
            onChange={(event) => setSql(event.target.value)}
            ariaLabel={t('dataStudio.verifiedQueries.kindSql')}
          />
        </FormField>
        {placeholder ? (
          <p className="text-xs font-semibold text-amber-700" role="status">{t('dbEnrichment.suggestions.placeholderHint')}</p>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};

/**
 * #112 Phase 6c — «Suggested from the log»: questions a model wrote for the most run queries of the
 * database's own query log. Nothing here is an example for the SQL Console until it is approved.
 */
export const DbEnrichmentQuerySuggestions: React.FC<{ dataSourceId: string }> = ({ dataSourceId }) => {
  const t = useCultureT();
  const query = useDbEnrichmentQuerySuggestionsQuery(dataSourceId);
  const mutation = useReviewDbEnrichmentQuerySuggestionMutation(dataSourceId);
  const [editing, setEditing] = useState<DbEnrichmentQuerySuggestion | null>(null);
  const suggestions = query.data ?? [];
  if (suggestions.length === 0) return null;

  const reject = (suggestion: DbEnrichmentQuerySuggestion) => {
    mutation.mutate({ action: 'reject', id: suggestion.id }, {
      onSuccess: () => showAppFeedbackToast(t('dbEnrichment.suggestions.rejected'), { type: 'success' }),
      onError: (error) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' }),
    });
  };

  return (
    <section className="flex shrink-0 flex-col gap-2" data-testid="db-enrichment-query-suggestions">
      <div className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-amber-500" />
        <h3 className={`text-sm font-semibold ${TEXT_STRONG_CLASS}`}>
          {t('dbEnrichment.suggestions.title').replace('{count}', String(suggestions.length))}
        </h3>
      </div>
      <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.suggestions.hint')}</p>
      <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
        {suggestions.map((suggestion) => (
          <li key={suggestion.id} className={`flex flex-wrap items-start gap-2 rounded-lg border p-2 ${BORDER_DEFAULT_CLASS}`}>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${TEXT_STRONG_CLASS}`} dir="auto">{suggestion.question}</p>
              <code className={`line-clamp-2 break-all font-mono text-xs ${TEXT_DEFAULT_CLASS}`} dir="ltr">{suggestion.sql}</code>
              <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
                {t('dbEnrichment.suggestions.runs').replace('{count}', suggestion.executions.toLocaleString())}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <AppButton intent="secondary" size="sm" disabled={mutation.isPending} onClick={() => setEditing(suggestion)}>
                <Pencil className="h-3.5 w-3.5" />
                {t('dbEnrichment.suggestions.review')}
              </AppButton>
              <AppButton
                intent="secondary"
                size="icon-sm"
                disabled={mutation.isPending}
                aria-label={t('dbEnrichment.suggestions.reject')}
                title={t('dbEnrichment.suggestions.reject')}
                onClick={() => reject(suggestion)}
              >
                <X className="h-3.5 w-3.5 text-rose-600" />
              </AppButton>
            </div>
          </li>
        ))}
      </ul>
      <SuggestionDialog dataSourceId={dataSourceId} suggestion={editing} onClose={() => setEditing(null)} />
    </section>
  );
};
