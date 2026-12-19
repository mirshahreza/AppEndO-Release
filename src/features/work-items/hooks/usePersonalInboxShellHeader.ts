import { useCulture } from '../../../core/culture/CultureContext';
import { useVerticalNavPageShellHeader } from '../../../app/platform/clientVerticalLeftoverBridge';

const PAGE_KEY = 'my-inbox';

/** Shell header parity with private-vertical list pages — culture label + nav description; nav group comes from shell merge. */
export function usePersonalInboxShellHeader(): void {
  const culture = useCulture();
  useVerticalNavPageShellHeader({
    pageKey: PAGE_KEY,
    cultureId: culture.cultureId,
    t: culture.t,
    fallbackLabel: 'Inbox',
    icon: 'Inbox',
  });
}
