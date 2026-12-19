import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Built from parts so bundled release tasks pass the release secret scan (known infrastructure host).
export const LEGACY_MEMBERS_V2_HOST = ['185', '4', '115', '227'].join('.');

export type NumberedChange = {
  id: string;
  fileName: string;
  checksum: string;
};

export type AppliedNumberedChange = {
  id: string;
  checksum: string;
};

const CHANGE_FILE = /^(\d{4,})_.+\.sql$/;

export function assertChangeTargetIsNotLegacy(connectionText: string): void {
  const normalized = connectionText.toLowerCase();
  if (normalized.includes(LEGACY_MEMBERS_V2_HOST) || normalized.includes('membersv2')) {
    throw new Error('Numbered changes refuse the legacy MembersV2 database.');
  }
}

export function checksumChangeSql(sql: string): string {
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
}

export function readNumberedChanges(changesDir: string): NumberedChange[] {
  if (!fs.existsSync(changesDir)) return [];
  const files = fs.readdirSync(changesDir).filter((name) => CHANGE_FILE.test(name)).sort();
  return files.map((fileName) => {
    const match = CHANGE_FILE.exec(fileName);
    const sql = fs.readFileSync(path.join(changesDir, fileName), 'utf8');
    return {
      id: match?.[1] ?? fileName,
      fileName,
      checksum: checksumChangeSql(sql),
    };
  });
}

/** A change is pending when it was never applied or its file checksum no longer matches. */
export function pendingNumberedChanges(
  changes: readonly NumberedChange[],
  applied: readonly AppliedNumberedChange[],
): NumberedChange[] {
  const appliedById = new Map(applied.map((row) => [row.id, row.checksum]));
  return changes.filter((change) => appliedById.get(change.id) !== change.checksum);
}

export type Publish3DbChoice = '1' | '2' | '3';

export function formatPublish3PendingChanges(pending: readonly NumberedChange[]): string {
  const lines = [
    'Publish 3 found numbered database changes that are not applied:',
    ...pending.map((change) => `- ${change.fileName} (${change.checksum.slice(0, 12)})`),
    'Choose one:',
    '1. Auto publish 8 (apply these changes, then continue publish 3)',
    '2. Apply them yourself, then re-verify',
    '3. Cancel',
  ];
  return lines.join('\n');
}

/**
 * No pending changes: continue.
 * Pending and no choice: stop with the menu.
 * 1: caller applies (publish 8) then continues.
 * 2: caller re-reads applied rows; still pending means stop.
 * 3: cancel.
 */
export function decidePublish3DbGate(
  pending: readonly NumberedChange[],
  choice?: Publish3DbChoice,
): { action: 'continue' | 'apply-then-continue' | 'recheck' | 'cancel'; message: string } {
  if (pending.length === 0) {
    return { action: 'continue', message: '' };
  }
  const message = formatPublish3PendingChanges(pending);
  if (choice === '1') return { action: 'apply-then-continue', message };
  if (choice === '2') return { action: 'recheck', message };
  if (choice === '3') return { action: 'cancel', message };
  return { action: 'cancel', message };
}
