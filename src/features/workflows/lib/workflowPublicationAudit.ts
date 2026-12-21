import { formatWorkflowAuditActor, formatWorkflowAuditDateTime } from './workflowAuditMetadata';

export type WorkflowPublicationAudit = {
  isPublished: boolean;
  lastPublishedAt: string | null;
  lastPublishedBy: string | null;
  lastUnpublishedAt: string | null;
  lastUnpublishedBy: string | null;
};

const buildWorkflowPublicationAudit = (input: {
  isPublished: boolean;
  lastPublishedAt: string | null;
  lastPublishedBy: string | null;
  lastUnpublishedAt: string | null;
  lastUnpublishedBy: string | null;
}): WorkflowPublicationAudit => ({
  isPublished: input.isPublished,
  lastPublishedAt: input.lastPublishedAt,
  lastPublishedBy: input.lastPublishedBy,
  lastUnpublishedAt: input.lastUnpublishedAt,
  lastUnpublishedBy: input.lastUnpublishedBy,
});

export const workflowPublicationStatusItems = (
  audit: WorkflowPublicationAudit,
  locale?: string,
): Array<{ kind: 'published' | 'unpublished'; label: string; by: string; at: string }> => {
  if (audit.isPublished) {
    return [{
      kind: 'published',
      label: 'Published',
      by: formatWorkflowAuditActor(audit.lastPublishedBy),
      at: formatWorkflowAuditDateTime(audit.lastPublishedAt, locale),
    }];
  }

  if (audit.lastUnpublishedAt || audit.lastUnpublishedBy) {
    return [{
      kind: 'unpublished',
      label: 'Unpublished',
      by: formatWorkflowAuditActor(audit.lastUnpublishedBy),
      at: formatWorkflowAuditDateTime(audit.lastUnpublishedAt, locale),
    }];
  }

  return [];
};
