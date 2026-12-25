import React, { useCallback, useState } from 'react';
import { Check, Copy, ScrollText } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { ReleaseInfoPayload } from '../../shared/api/contracts/releaseInfo/types';
import { formatReleaseInfoClipboardText } from '../../shared/lib/releaseInfo/releaseInfoFormat';
import { AppButton } from '../../shared/ui/AppButton';
import { DialogFooter } from '../../shared/ui/dialog';

type AboutDialogFooterProps = {
  /** Missing while the details load or after they failed: there is nothing to copy then. */
  info?: ReleaseInfoPayload;
  verticalProductReleaseContext?: boolean;
  onOpenChangelog: () => void;
};

export const AboutDialogFooter: React.FC<AboutDialogFooterProps> = ({
  info,
  verticalProductReleaseContext = false,
  onOpenChangelog,
}) => {
  const t = useOptionalCultureT();
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    if (!info || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(
        formatReleaseInfoClipboardText(info, { verticalProductContext: verticalProductReleaseContext }),
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be denied
    }
  }, [info, verticalProductReleaseContext]);

  return (
    <DialogFooter
      className="mx-0 mb-0 mt-0"
      start={(
        <AppButton intent="utility" size="sm" disabled={!info} onClick={() => void handleCopy()}>
          {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {copied ? t('about.release.copied') : t('about.release.copy')}
        </AppButton>
      )}
    >
      <AppButton intent="secondary" size="sm" onClick={onOpenChangelog}>
        <ScrollText className="h-3.5 w-3.5" aria-hidden />
        {t('about.changelog.title')}
      </AppButton>
    </DialogFooter>
  );
};
