import { personalInboxProjectionRepository } from '../../domain/personal-inbox/personalInboxProjection.repository';
import { invalidatePersonalInboxSummaryCache } from './personalInboxSummaryCache';

/** Mark cached inbox rows stale so the next read refreshes from live sources. */
export function invalidatePersonalInboxProjection(userId: number): void {
  invalidatePersonalInboxSummaryCache(userId);
  void personalInboxProjectionRepository.markStale(userId).catch(() => undefined);
}
