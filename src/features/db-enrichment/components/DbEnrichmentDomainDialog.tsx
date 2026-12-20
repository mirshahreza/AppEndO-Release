import React, { useEffect, useState } from 'react';
import { Check, Save, Trash2, X } from 'lucide-react';
import type { DbEnrichmentDomain, DbEnrichmentDomainMember } from '../../../shared/api/contracts/db-enrichment';
import {
  formatDbEnrichmentError,
  useEditDbEnrichmentDomainMutation,
  useMoveDbEnrichmentObjectMutation,
} from '../../../shared/api/queries/dbEnrichment';
import {
  AppButton,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormField,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  UiInput,
  UiSelect,
  UiTextarea,
  showAppFeedbackToast,
} from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { OBJECT_TYPE_LABEL_KEY } from '../utils/dbEnrichmentLabels';

type DbEnrichmentDomainDialogProps = {
  dataSourceId: string;
  domain: DbEnrichmentDomain | null;
  /** Every domain still in use, to move an object into. */
  domains: ReadonlyArray<DbEnrichmentDomain>;
  onClose: () => void;
};

const memberKey = (member: DbEnrichmentDomainMember): string => `${member.objectType}:${member.objectName}`;

/**
 * #112 Phase 4c — one business domain: rename or describe it (it becomes the person's), confirm the
 * engine's grouping, move an object into another domain (it stays there), or remove the domain.
 */
export const DbEnrichmentDomainDialog: React.FC<DbEnrichmentDomainDialogProps> = ({ dataSourceId, domain, domains, onClose }) => {
  const t = useCultureT();
  const editMutation = useEditDbEnrichmentDomainMutation(dataSourceId);
  const moveMutation = useMoveDbEnrichmentObjectMutation(dataSourceId);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setName(domain?.name ?? '');
    setDescription(domain?.description ?? '');
    setConfirmRemove(false);
  }, [domain]);

  if (!domain) return null;

  const dirty = name.trim() !== domain.name || description.trim() !== (domain.description ?? '');
  const confirmable = !dirty && domain.status === 'inferred';
  const busy = editMutation.isPending || moveMutation.isPending;
  const targets = domains.filter((entry) => entry.id !== domain.id && entry.status !== 'dismissed');

  const fail = (error: unknown) => showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' });

  const handleSave = () => {
    if (!name.trim()) return;
    const input = dirty
      ? { id: domain.id, name: name.trim(), description: description.trim() }
      : { id: domain.id, status: 'verified' as const };
    editMutation.mutate(input, {
      onSuccess: () => {
        showAppFeedbackToast(t(dirty ? 'dbEnrichment.organize.domain.saved' : 'dbEnrichment.organize.domain.confirmed'), { type: 'success' });
        onClose();
      },
      onError: fail,
    });
  };

  const handleRemove = () => {
    editMutation.mutate({ id: domain.id, status: 'dismissed' }, {
      onSuccess: () => {
        showAppFeedbackToast(t('dbEnrichment.organize.domain.removed'), { type: 'success' });
        setConfirmRemove(false);
        onClose();
      },
      onError: fail,
    });
  };

  const handleMove = (member: DbEnrichmentDomainMember, domainKey: string) => {
    if (!domainKey) return;
    moveMutation.mutate({ objectType: member.objectType, objectName: member.objectName, domainKey }, {
      onSuccess: () => {
        const target = domains.find((entry) => entry.key === domainKey);
        showAppFeedbackToast(
          t('dbEnrichment.organize.domain.moved').replace('{name}', member.objectName).replace('{domain}', target?.name ?? domainKey),
          { type: 'success' },
        );
      },
      onError: fail,
    });
  };

  if (confirmRemove) {
    return (
      <ConfirmDialogShell
        title={t('dbEnrichment.organize.domain.removeTitle')}
        icon={<Trash2 className="h-4 w-4" />}
        confirmIntent="destructive"
        confirmLabel={t('dbEnrichment.organize.domain.remove')}
        confirmIcon={<Trash2 className="h-3.5 w-3.5" />}
        cancelLabel={t('dbEnrichment.questions.cancel')}
        isConfirming={editMutation.isPending}
        onConfirm={handleRemove}
        onClose={() => setConfirmRemove(false)}
      >
        <DestructiveConfirmBody
          dir="auto"
          question={t('dbEnrichment.organize.domain.removeQuestion')}
          warning={t('dbEnrichment.organize.domain.removeWarning')}
          entityName={domain.name}
        />
      </ConfirmDialogShell>
    );
  }

  return (
    <CreateEditModalShell
      size="2xl"
      title={<span className="truncate">{domain.name}</span>}
      ariaLabel={t('dbEnrichment.organize.domain.dialogAria').replace('{name}', domain.name)}
      gradient={false}
      onClose={onClose}
      onBackdropClick={onClose}
      footer={(
        <div className="flex w-full flex-wrap items-center gap-2">
          <AppButton intent="destructive-soft" size="sm" disabled={busy} onClick={() => setConfirmRemove(true)}>
            <Trash2 className="h-3.5 w-3.5" />
            {t('dbEnrichment.organize.domain.remove')}
          </AppButton>
          <span className="flex-1" />
          <AppButton intent="cancel" size="sm" disabled={busy} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('dbEnrichment.questions.cancel')}
          </AppButton>
          {confirmable ? (
            <AppButton intent="confirm" size="sm" disabled={busy} onClick={handleSave}>
              <Check className="h-3.5 w-3.5" />
              {t('dbEnrichment.organize.domain.confirm')}
            </AppButton>
          ) : (
            <AppButton intent="primary" size="sm" disabled={busy || !dirty || !name.trim()} onClick={handleSave}>
              <Save className="h-3.5 w-3.5" />
              {t('dbEnrichment.settings.save')}
            </AppButton>
          )}
        </div>
      )}
    >
      <div className="flex flex-col gap-4" data-testid="db-enrichment-domain-dialog">
        <FormField label={t('dbEnrichment.organize.domain.name')} reserveHintSlot={false}>
          <UiInput
            size="sm"
            aiAssist={false}
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
            ariaLabel={t('dbEnrichment.organize.domain.name')}
          />
        </FormField>
        <FormField label={t('dbEnrichment.organize.domain.description')} reserveHintSlot={false}>
          <UiTextarea
            aiAssist={false}
            rows={3}
            value={description}
            maxLength={4000}
            onChange={(event) => setDescription(event.target.value)}
            ariaLabel={t('dbEnrichment.organize.domain.description')}
          />
        </FormField>
        <div>
          <p className={`text-sm font-semibold ${TEXT_STRONG_CLASS}`}>
            {t('dbEnrichment.organize.domain.objects').replace('{count}', String(domain.members.length))}
          </p>
          <p className={`mb-2 text-xs ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.organize.domain.moveHint')}</p>
          <ul className="flex flex-col gap-1.5">
            {domain.members.map((member) => (
              <li key={memberKey(member)} className="flex flex-wrap items-center gap-2">
                <span className={`min-w-0 flex-1 truncate font-mono text-xs ${TEXT_STRONG_CLASS}`} dir="ltr">{member.objectName}</span>
                <span className={`text-xs ${TEXT_MUTED_CLASS}`}>{t(OBJECT_TYPE_LABEL_KEY[member.objectType])}</span>
                <div className="w-48">
                  <UiSelect
                    size="sm"
                    value=""
                    placeholder={t('dbEnrichment.organize.domain.moveTo')}
                    disabled={busy || targets.length === 0}
                    onChange={(event) => handleMove(member, event.target.value)}
                    ariaLabel={t('dbEnrichment.organize.domain.moveAria').replace('{name}', member.objectName)}
                  >
                    {targets.map((target) => (
                      <option key={target.key} value={target.key}>{target.name}</option>
                    ))}
                  </UiSelect>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </CreateEditModalShell>
  );
};
