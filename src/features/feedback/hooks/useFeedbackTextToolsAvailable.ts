import { useEffect, useState } from 'react';
import { feedbackApi } from '../../../shared/feedback/feedbackApi';
import { useFeedbackAccess } from './useFeedbackAccess';

let cachedAvailability: Promise<boolean> | null = null;

const loadAvailability = (): Promise<boolean> => {
  if (!cachedAvailability) {
    cachedAvailability = feedbackApi.getTextToolsStatus()
      .then((result) => result.status.available)
      .catch(() => {
        cachedAvailability = null;
        return false;
      });
  }
  return cachedAvailability;
};

export const resetFeedbackTextToolsAvailabilityForTests = (): void => {
  cachedAvailability = null;
};

/**
 * Whether the Inbox text tools (#440) show for this viewer: an Inbox role, on an install with a
 * chat-capable AI model. Without a model the tools stay hidden.
 */
export function useFeedbackTextToolsAvailable(pageKey?: string | null): boolean {
  const { canViewInbox } = useFeedbackAccess(pageKey);
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!canViewInbox) {
      setAvailable(false);
      return undefined;
    }
    let active = true;
    void loadAvailability().then((value) => {
      if (active) setAvailable(value);
    });
    return () => {
      active = false;
    };
  }, [canViewInbox]);

  return available;
}
