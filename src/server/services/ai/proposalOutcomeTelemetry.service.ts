import { logger } from '../../../core/logging/Logger';
import {
  insertProposalOutcome,
  type RecordProposalOutcomeInput,
} from '../../domain/endo-telemetry/proposalOutcomeRepository';

/**
 * Store one EndO proposal outcome (#331 P1/P4). Telemetry never fails the user's
 * apply / rollback / dismiss: a write error is logged and the action goes on.
 */
export async function recordProposalOutcome(input: RecordProposalOutcomeInput): Promise<void> {
  try {
    await insertProposalOutcome(input);
  } catch (error) {
    logger.warn('ProposalOutcomeTelemetry', 'Failed to store proposal outcome', {
      outcome: input.outcome,
      proposalId: input.proposalId,
      applyId: input.applyId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
