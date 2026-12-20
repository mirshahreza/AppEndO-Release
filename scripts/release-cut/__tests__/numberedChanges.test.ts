import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertChangeTargetIsNotLegacy,
  checksumChangeSql,
  decidePublish3DbGate,
  pendingNumberedChanges,
  readNumberedChanges,
} from '../numberedChanges';

const tempRoots: string[] = [];

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('numbered changes', () => {
  it('refuses the legacy MembersV2 host', () => {
    expect(() => assertChangeTargetIsNotLegacy('Server=185.4.115.227;Database=MembersV2')).toThrow(/legacy/i);
    expect(() => assertChangeTargetIsNotLegacy('Server=127.0.0.1;Database=AppEndOVerticalProduct')).not.toThrow();
  });

  it('treats a new file as pending and a matching checksum as applied', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'numbered-changes-'));
    tempRoots.push(dir);
    const sql = 'SELECT 1;\n';
    fs.writeFileSync(path.join(dir, '0001_example.sql'), sql);
    const changes = readNumberedChanges(dir);
    expect(changes).toHaveLength(1);
    expect(changes[0].checksum).toBe(checksumChangeSql(sql));
    expect(pendingNumberedChanges(changes, [])).toHaveLength(1);
    expect(pendingNumberedChanges(changes, [{ id: '0001', checksum: changes[0].checksum }])).toHaveLength(0);
    expect(pendingNumberedChanges(changes, [{ id: '0001', checksum: 'stale' }])).toHaveLength(1);
  });

  it('stops publish 3 with the three choices when a change is pending', () => {
    const pending = [{ id: '0001', fileName: '0001_example.sql', checksum: 'abc123abc123abc123abc123abc123abc123abc123abc123abc123abc123abcd' }];
    expect(decidePublish3DbGate(pending).action).toBe('cancel');
    expect(decidePublish3DbGate(pending).message).toContain('1. Auto publish 8');
    expect(decidePublish3DbGate(pending).message).toContain('2. Apply them yourself');
    expect(decidePublish3DbGate(pending).message).toContain('3. Cancel');
    expect(decidePublish3DbGate(pending, '1').action).toBe('apply-then-continue');
    expect(decidePublish3DbGate(pending, '2').action).toBe('recheck');
    expect(decidePublish3DbGate(pending, '3').action).toBe('cancel');
    expect(decidePublish3DbGate([]).action).toBe('continue');
  });

  it('includes the feedback-column change', () => {
    const changes = readNumberedChanges(path.join(process.cwd(), 'changes'));
    const feedback = changes.find((change) => change.fileName.startsWith('0001_'));
    expect(feedback).toBeTruthy();
    const sql = fs.readFileSync(path.join(process.cwd(), 'changes', feedback!.fileName), 'utf8');
    expect(sql).toContain('review_decision');
    expect(sql).toContain('delivery_phase');
    expect(sql).toContain('surface_kind');
    expect(sql).toContain('surface_key');
    expect(sql.toLowerCase()).not.toContain('185.4.115.227');
  });
});
