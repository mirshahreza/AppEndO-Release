import React, { useEffect, useState } from 'react';
import { Check, Plus, Save, Trash2, X } from 'lucide-react';
import type { DbEnrichmentTerm } from '../../../shared/api/contracts/db-enrichment';
import { formatDbEnrichmentError, useEditDbEnrichmentTermMutation } from '../../../shared/api/queries/dbEnrichment';
import {
  AppButton,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormField,
  TEXT_MUTED_CLASS,
  UiInput,
  UiTextarea,
  showAppFeedbackToast,
} from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';

type DbEnrichmentTermDialogProps = {
  dataSourceId: string;
  open: boolean;
  /** Null adds a new term. */
  term: DbEnrichmentTerm | null;
  /** Domain names by key, to say where the term lives. */
  domainNames: ReadonlyMap<string, string>;
  onClose: () => void;
};

/** One other word per line; blanks and repeats (any case) dropped. Exported for tests. */
export const parseSynonyms = (text: string): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split('\n')) {
    const word = raw.trim();
    const key = word.toLowerCase();
    if (!word || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
  }
  return out;
};

/**
 * #112 Phase 4c — add a glossary term, or rewrite, confirm or remove one. A rewritten term becomes
 * the person's; a removed one is not brought back by later runs.
 */
export const DbEnrichmentTermDialog: React.FC<DbEnrichmentTermDialogProps> = ({ dataSourceId, open, term, domainNames, onClose }) => {
  const t = useCultureT();
  const mutation = useEditDbEnrichmentTermMutation(dataSourceId);
  const [word, setWord] = useState('');
  const [definition, setDefinition] = useState('');
  const [synonymsText, setSynonymsText] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (!open) return;
    setWord(term?.term ?? '');
    setDefinition(term?.definition ?? '');
    setSynonymsText((term?.synonyms ?? []).join('\n'));
    setConfirmRemove(false);
  }, [open, term]);

  if (!open) return null;

  const synonyms = parseSynonyms(synonymsText);
  const dirty = !term
    || word.trim() !== term.term
    || definition.trim() !== term.definition
    || JSON.stringify(synonyms) !== JSON.stringify(term.synonyms);
  const valid = Boolean(word.trim() && definition.trim());
  const confirmable = Boolean(term) && !dirty && term?.status === 'inferred';
  const fail = (error: unknown) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' });

  const handleSave = () => {
    if (!valid) return;
    const input = !term
      ? { term: word.trim(), definition: definition.trim(), synonyms }
      : dirty
        ? { id: term.id, term: word.trim(), definition: definition.trim(), synonyms }
        : { id: term.id, status: 'verified' as const };
    mutation.mutate(input, {
      onSuccess: () => {
        const key = !term ? 'dbEnrichment.organize.term.added' : dirty ? 'dbEnrichment.organize.term.saved' : 'dbEnrichment.organize.term.confirmed';
        showAppFeedbackToast(t(key), { type: 'success' });
        onClose();
      },
      onError: fail,
    });
  };

  const handleRemove = () => {
    if (!term) return;
    mutation.mutate({ id: term.id, status: 'dismissed' }, {
      onSuccess: () => {
        showAppFeedbackToast(t('dbEnrichment.organize.term.removed'), { type: 'success' });
        onClose();
      },
      onError: fail,
    });
  };

  if (confirmRemove && term) {
    return (
      <ConfirmDialogShell
        title={t('dbEnrichment.organize.term.removeTitle')}
        icon={<Trash2 className="h-4 w-4" />}
        confirmIntent="destructive"
        confirmLabel={t('dbEnrichment.organize.term.remove')}
        confirmIcon={<Trash2 className="h-3.5 w-3.5" />}
        cancelLabel={t('dbEnrichment.questions.cancel')}
        isConfirming={mutation.isPending}
        onConfirm={handleRemove}
        onClose={() => setConfirmRemove(false)}
      >
        <DestructiveConfirmBody
          dir="auto"
          question={t('dbEnrichment.organize.term.removeQuestion')}
          warning={t('dbEnrichment.organize.term.removeWarning')}
          entityName={term.term}
        />
      </ConfirmDialogShell>
    );
  }

  const title = term ? term.term : t('dbEnrichment.organize.term.addTitle');
  const places = (term?.domainKeys ?? []).map((key) => domainNames.get(key) ?? key);

  return (
    <CreateEditModalShell
      size="xl"
      title={<span className="truncate">{title}</span>}
      ariaLabel={term ? t('dbEnrichment.organize.term.dialogAria').replace('{name}', term.term) : title}
      gradient={false}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <div className="flex w-full flex-wrap items-center gap-2">
          {term ? (
            <AppButton intent="destructive-soft" size="sm" disabled={mutation.isPending} onClick={() => setConfirmRemove(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              {t('dbEnrichment.organize.term.remove')}
            </AppButton>
          ) : null}
          <span className="flex-1" />
          <AppButton intent="cancel" size="sm" disabled={mutation.isPending} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('dbEnrichment.questions.cancel')}
          </AppButton>
          {confirmable ? (
            <AppButton intent="confirm" size="sm" disabled={mutation.isPending} onClick={handleSave}>
              <Check className="h-3.5 w-3.5" />
              {t('dbEnrichment.organize.term.confirm')}
            </AppButton>
          ) : (
            <AppButton intent={term ? 'primary' : 'create'} size="sm" disabled={mutation.isPending || !dirty || !valid} onClick={handleSave}>
              {term ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {term ? t('dbEnrichment.settings.save') : t('dbEnrichment.organize.term.add')}
            </AppButton>
          )}
        </div>
      )}
    >
      <div className="flex flex-col gap-4" data-testid="db-enrichment-term-dialog">
        <FormField label={t('dbEnrichment.export.termHeader')} reserveHintSlot={false}>
          <UiInput
            size="sm"
            aiAssist={false}
            value={word}
            maxLength={200}
            onChange={(event) => setWord(event.target.value)}
            ariaLabel={t('dbEnrichment.export.termHeader')}
          />
        </FormField>
        <FormField label={t('dbEnrichment.organize.term.meaning')} reserveHintSlot={false}>
          <UiTextarea
            aiAssist={false}
            rows={3}
            value={definition}
            maxLength={4000}
            onChange={(event) => setDefinition(event.target.value)}
            ariaLabel={t('dbEnrichment.organize.term.meaning')}
          />
        </FormField>
        <FormField label={t('dbEnrichment.export.synonymsHeader')} hint={t('dbEnrichment.organize.term.synonymsHint')} reserveHintSlot={false}>
          <UiTextarea
            aiAssist={false}
            rows={3}
            value={synonymsText}
            onChange={(event) => setSynonymsText(event.target.value)}
            ariaLabel={t('dbEnrichment.export.synonymsHeader')}
          />
        </FormField>
        {places.length > 0 ? (
          <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
            {t('dbEnrichment.export.domainsHeader')}: {places.join(' · ')}
          </p>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
