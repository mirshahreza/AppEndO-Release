import fs from 'node:fs';
import path from 'node:path';

const MAX_TEXT_SCAN_BYTES = 512 * 1024;

const FORBIDDEN_NAME_RE = /(?:^|\/)(?:\.env|cookies\.txt|[^/]*-cookies\.txt|[^/]*\.cookies)$/i;

/** Session/credential material that must not ship in a public release tree. */
const FORBIDDEN_CONTENT_RE =
  /(?:access_token|refresh_token)\s*[=:]\s*['"]?[A-Za-z0-9._\-+/=]{24,}/i;

export type ForbiddenReleaseArtifactHit =
  | { kind: 'path'; relPath: string; reason: string }
  | { kind: 'content'; relPath: string; reason: string };

export function isForbiddenReleaseArtifactPath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/');
  return FORBIDDEN_NAME_RE.test(norm);
}

function shouldScanFileContent(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, '/').toLowerCase();
  if (norm.endsWith('.zip') || norm.endsWith('.png') || norm.endsWith('.jpg') || norm.endsWith('.webp')) {
    return false;
  }
  if (norm.endsWith('.woff') || norm.endsWith('.woff2') || norm.endsWith('.onnx')) return false;
  return true;
}

export function scanPublicReleaseTreeForForbiddenArtifacts(rootDir: string): ForbiddenReleaseArtifactHit[] {
  const hits: ForbiddenReleaseArtifactHit[] = [];

  const walk = (absDir: string): void => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const full = path.join(absDir, entry.name);
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (isForbiddenReleaseArtifactPath(rel)) {
        hits.push({ kind: 'path', relPath: rel, reason: 'forbidden filename pattern' });
        continue;
      }
      if (!shouldScanFileContent(rel)) continue;
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        continue;
      }
      if (size > MAX_TEXT_SCAN_BYTES) continue;
      let text = '';
      try {
        text = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      if (FORBIDDEN_CONTENT_RE.test(text)) {
        hits.push({ kind: 'content', relPath: rel, reason: 'contains access_token or refresh_token material' });
      }
    }
  };

  walk(rootDir);
  return hits;
}

export function assertNoForbiddenReleaseArtifacts(rootDir: string): void {
  const hits = scanPublicReleaseTreeForForbiddenArtifacts(rootDir);
  if (hits.length === 0) return;
  const lines = hits.map((h) => `${h.relPath} (${h.reason})`);
  throw new Error(`OSS gate: forbidden release artifacts:\n${lines.join('\n')}`);
}