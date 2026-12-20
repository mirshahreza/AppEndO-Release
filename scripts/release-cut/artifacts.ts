import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function globToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '<<STARSTAR>>')
    .replace(/\*/g, '[^/\\\\]*')
    .replace(/<<STARSTAR>>/g, '.*');
  return new RegExp(`^${escaped}$`);
}

function scanDir(dir: string, files: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full, files);
    } else {
      files.push(full);
    }
  }
}

function searchRootsForPattern(repoRoot: string, globPattern: string): string[] {
  const norm = globPattern.replace(/\\/g, '/');
  const firstStar = norm.indexOf('*');
  const prefix = firstStar === -1 ? norm : norm.slice(0, firstStar).replace(/\/$/, '');
  if (!prefix) return [repoRoot];
  const candidate = path.join(repoRoot, prefix);
  if (fs.existsSync(candidate)) {
    const stat = fs.statSync(candidate);
    if (stat.isDirectory()) return [candidate];
    return [path.dirname(candidate)];
  }
  return [path.join(repoRoot, prefix.split('/').slice(0, -1).join('/') || '.')];
}

export function resolveLatestArtifact(repoRoot: string, globPattern: string): string | undefined {
  const files: string[] = [];
  for (const root of searchRootsForPattern(repoRoot, globPattern)) {
    scanDir(root, files);
  }
  const re = globToRegex(globPattern.replace(/\\/g, '/'));
  const matches = files.filter((file) => re.test(path.relative(repoRoot, file).replace(/\\/g, '/')));
  if (matches.length === 0) return undefined;
  matches.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return matches[0];
}

export function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

/** Tracked files only — excludes local untracked working-tree blobs from release snapshots. */
export function listGitTrackedFiles(repoRoot: string): string[] {
  const listed = spawnSync('git', ['ls-files', '-z'], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (listed.status !== 0) {
    throw new Error(`git ls-files failed: ${listed.stderr || listed.stdout}`);
  }
  if (!listed.stdout) return [];
  return listed.stdout.split('\0').filter(Boolean).map((rel) => rel.replace(/\\/g, '/'));
}

export function sha256ExportTree(root: string, skipTopLevel = new Set(['.git'])): string {
  const lines: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipTopLevel.has(entry.name) && dir === root) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(root, full).split(path.sep).join('/');
        lines.push(`${rel}:${sha256File(full)}`);
      }
    }
  };
  walk(root);
  lines.sort();
  const hash = crypto.createHash('sha256');
  hash.update(lines.join('\n'));
  return hash.digest('hex');
}

const EXECUTABLE_EXTENSIONS = new Set(['.sh', '.bash', '.command']);

/** Unix mode for an exported file. Shebang scripts stay executable; everything else is 644. */
export function shouldExportExecutable(filePath: string): boolean {
  if (EXECUTABLE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) return true;
  let fd: number | undefined;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(2);
    const read = fs.readSync(fd, buf, 0, 2, 0);
    return read >= 2 && buf.toString('utf8', 0, 2) === '#!';
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

export function exportFileMode(filePath: string): number {
  return shouldExportExecutable(filePath) ? 0o755 : 0o644;
}

/**
 * Windows copies do not carry Unix modes. Force 755 on directories and
 * executables, and 644 on other files, so a snapshot exported on Windows
 * checks out sanely on Linux.
 */
export function normalizeExportedTreeModes(root: string): void {
  const walk = (dir: string): void => {
    fs.chmodSync(dir, 0o755);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        fs.chmodSync(full, exportFileMode(full));
      }
    }
  };
  if (fs.existsSync(root)) walk(root);
}

/** After `git add` on Windows, the index ignores chmod. Rewrite 100644 / 100755 explicitly. */
export function applyExportedGitFileModes(repoPath: string): void {
  normalizeExportedTreeModes(repoPath);
  const listed = spawnSync('git', ['ls-files', '-s', '-z'], {
    cwd: repoPath,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (listed.status !== 0) {
    throw new Error(`git ls-files failed: ${listed.stderr || listed.stdout}`);
  }
  if (!listed.stdout) return;

  const records: string[] = [];
  for (const raw of listed.stdout.split('\0')) {
    if (!raw) continue;
    const tab = raw.indexOf('\t');
    if (tab < 0) continue;
    const meta = raw.slice(0, tab);
    const rel = raw.slice(tab + 1);
    const parts = meta.split(' ');
    if (parts.length < 3) continue;
    const currentMode = parts[0] ?? '';
    if (currentMode !== '100644' && currentMode !== '100755') {
      records.push(raw);
      continue;
    }
    const mode = shouldExportExecutable(path.join(repoPath, rel)) ? '100755' : '100644';
    records.push(`${mode} ${parts[1]} ${parts.slice(2).join(' ')}\t${rel}`);
  }
  if (records.length === 0) return;

  const updated = spawnSync('git', ['update-index', '--index-info'], {
    cwd: repoPath,
    input: `${records.join('\n')}\n`,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (updated.status !== 0) {
    throw new Error(`git update-index --index-info failed: ${updated.stderr || updated.stdout}`);
  }
}

export function copyFileEnsured(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  fs.chmodSync(dest, exportFileMode(dest));
}
