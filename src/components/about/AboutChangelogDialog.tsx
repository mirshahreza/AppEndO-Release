import React from 'react';
import { ScrollText } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { ChangelogSection } from '../../shared/api/contracts/releaseInfo/types';
import { MarkdownPreview } from '../../shared/ui/MarkdownPreview';
import { QueryErrorPanel } from '../../shared/ui/QueryErrorPanel';
import {
  AppDialogShell,
  DialogBody,
  DialogPrimaryHeader,
} from '../../shared/ui/dialog';
import { TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../shared/ui/neutralTones';

type AboutChangelogDialogProps = {
  open: boolean;
  onClose: () => void;
  sections: ChangelogSection[];
  loading?: boolean;
  failed?: boolean;
  isRetrying?: boolean;
  onRetry?: () => void;
};

/** The release notes themselves are written in English, so only the list of notes stays LTR. */
export const AboutChangelogDialog: React.FC<AboutChangelogDialogProps> = ({
  open,
  onClose,
  sections,
  loading = false,
  failed = false,
  isRetrying = false,
  onRetry,
}) => {
  const t = useOptionalCultureT();
  const title = t('about.changelog.title');

  return (
    <AppDialogShell
      open={open}
      onClose={onClose}
      onBackdropClick={onClose}
      backdrop="admin"
      size="2xl"
      ariaLabel={title}
    >
      <DialogPrimaryHeader
        title={(
          <span className="inline-flex items-center gap-2">
            <ScrollText className="h-4 w-4 shrink-0" aria-hidden />
            {title}
          </span>
        )}
        onClose={onClose}
      />
      <DialogBody gradient={false} fill>
        {loading ? (
          <p className={`text-sm ${TEXT_MUTED_CLASS}`} role="status">{t('about.changelog.loading')}</p>
        ) : failed ? (
          <QueryErrorPanel message={t('about.changelog.failed')} onRetry={onRetry} isRetrying={isRetrying} />
        ) : sections.length === 0 ? (
          <p className={`text-sm ${TEXT_MUTED_CLASS}`}>{t('about.changelog.empty')}</p>
        ) : (
          <div dir="ltr" lang="en" className="space-y-6 text-start">
            {sections.map((section) => (
              <article key={`${section.version}-${section.date}`} className="space-y-2">
                <h4 className={`text-sm font-bold ${TEXT_STRONG_CLASS}`}>
                  {section.version}
                  <span className={`ms-2 font-normal ${TEXT_MUTED_CLASS}`}>{section.date}</span>
                </h4>
                <MarkdownPreview content={section.bodyMarkdown} dir="ltr" />
              </article>
            ))}
          </div>
        )}
      </DialogBody>
    </AppDialogShell>
  );
};
