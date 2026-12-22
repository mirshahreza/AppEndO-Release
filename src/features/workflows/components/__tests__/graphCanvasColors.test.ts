import { describe, expect, it } from 'vitest';
import { contrastRatioHex } from '../../../../shared/theme/accentColorUtils';
import { kindColor, statusOverlayColor, type NodeRuntimeStatus } from '../GraphCanvas';

const WHITE = `#${'ff'.repeat(3)}`;
const KINDS = [
  'ACTION', 'DECISION', 'SWITCH', 'END', 'FAIL', 'WORK_ITEM', 'WAIT_EVENT', 'DELAY',
  'PARALLEL_SPLIT', 'PARALLEL_JOIN', 'SUBFLOW', 'OTHER',
];
const STATUSES: NodeRuntimeStatus[] = [
  'READY', 'RUNNING', 'WAITING', 'WAITING_HUMAN', 'RETRYING', 'SUCCEEDED', 'FAILED', 'SKIPPED',
  'CANCELLED', 'COMPENSATING', 'COMPENSATED',
];

describe('workflow canvas colors', () => {
  it.each(KINDS)('keeps the white %s header text at WCAG AA', (kind) => {
    expect(contrastRatioHex(WHITE, kindColor(kind))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(STATUSES)('keeps the %s status text at WCAG AA on the white node', (status) => {
    expect(contrastRatioHex(statusOverlayColor(status)!, WHITE)).toBeGreaterThanOrEqual(4.5);
  });
});
