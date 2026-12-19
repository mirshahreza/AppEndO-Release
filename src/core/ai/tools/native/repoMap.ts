import fs from 'fs';
import path from 'path';
import type { NativeToolDefinition } from '../ToolRegistry';
import { getRepoRoot, isDeniedPath, normalizeRelativePath, resolveAllowlistedPath } from '../pathAllowlist';
import { listEndoPackageScopes, resolveEndoWriteTarget } from '../endoWriteScope';
import { searchCodeChunks } from './codeChunkIndex';
import { searchWorkspaceEmbeddings } from './workspaceEmbeddingsIndex';

/**
 * #201 — compact repo map. Gives the agent the shape of the repository in one call:
 * packages (id, version, owned sources, writable), top-level areas with file counts, and for a
 * scoped folder the files with their exported symbols. Read-only; computed from disk.
 */

export const GET_REPO_MAP_TOOL_NAME = 'get_repo_map';

const TOP_LEVEL_AREAS = ['src', 'packages', 'products', 'scripts', 'tools', 'tests', 'workspace/server-functions', 'workspace/designer', 'docs'];
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', '.git', 'generated', 'coverage', '.cache']);
const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.sql', '.json', '.md']);
const EXPORT_PATTERN = /^export\s+(?:default\s+)?(?:async\s+)?(?:const|let|function\*?|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
const DEFAULT_MAX_FILES = 150;
const ABSOLUTE_MAX_FILES = 400;
const MAX_SYMBOLS_PER_FILE = 12;
const COUNT_FILE_CAP = 20_000;

const countFiles = (absoluteDir: string, cap = COUNT_FILE_CAP): number => {
  let count = 0;
  const stack = [absoluteDir];
  while (stack.length > 0 && count < cap) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        count += 1;
      }
    }
  }
  return count;
};

export const extractExportedSymbols = (source: string): string[] => {
  const names: string[] = [];
  for (const match of source.matchAll(EXPORT_PATTERN)) {
    if (match[1] && !names.includes(match[1])) names.push(match[1]);
    if (names.length >= MAX_SYMBOLS_PER_FILE) break;
  }
  return names;
};

type ScopedFile = { path: string; lines: number; exports: string[] };

const listScopedFiles = (root: string, scope: string, maxFiles: number): { files: ScopedFile[]; truncated: boolean } => {
  const files: ScopedFile[] = [];
  const stack = [scope];
  let truncated = false;
  while (stack.length > 0) {
    const relativeDir = stack.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, relativeDir), { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const child = `${relativeDir}/${entry.name}`;
      if (isDeniedPath(child)) continue;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) stack.push(child);
        continue;
      }
      if (!entry.isFile() || !CODE_EXTENSIONS.has(path.extname(entry.name))) continue;
      if (files.length >= maxFiles) {
        truncated = true;
        return { files, truncated };
      }
      let source = '';
      try {
        source = fs.readFileSync(path.join(root, child), 'utf8');
      } catch {
        source = '';
      }
      files.push({
        path: child,
        lines: source ? source.split(/\r?\n/).length : 0,
        exports: /\.(ts|tsx|js|mjs)$/.test(entry.name) ? extractExportedSymbols(source) : [],
      });
    }
  }
  return { files, truncated };
};

export const executeGetRepoMap = async (args: Record<string, unknown>) => {
  const root = path.resolve(getRepoRoot());
  const scopeArg = typeof args.scope === 'string' ? normalizeRelativePath(args.scope).replace(/\/+$/, '') : '';
  const maxFiles = typeof args.maxFiles === 'number' && args.maxFiles > 0
    ? Math.min(Math.floor(args.maxFiles), ABSOLUTE_MAX_FILES)
    : DEFAULT_MAX_FILES;

  const packages = listEndoPackageScopes().map((scope) => ({
    id: scope.id,
    version: scope.version,
    manifest: scope.manifestPath,
    sources: scope.globs,
  }));

  if (!scopeArg) {
    const areas = TOP_LEVEL_AREAS
      .filter((area) => fs.existsSync(path.join(root, area)))
      .map((area) => ({
        path: area,
        files: countFiles(path.join(root, area)),
        writable: resolveEndoWriteTarget(`${area}/__probe__.ts`).ok,
      }));
    const srcLayers = fs.existsSync(path.join(root, 'src'))
      ? fs.readdirSync(path.join(root, 'src'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !SKIP_DIRS.has(entry.name))
        .map((entry) => entry.name)
        .sort()
      : [];
    return {
      ok: true as const,
      summary: `Repo map: ${packages.length} package(s), ${areas.length} area(s). Pass scope (e.g. "packages/<id>") for files and exports.`,
      data: {
        writableRule: 'Writable: packages/<id>/** + each package manifest sources, products/, workspace/server-functions, workspace/designer, plan docs. Everything else is platform core (read-only).',
        packages,
        areas,
        srcLayers,
      },
    };
  }

  const resolved = resolveAllowlistedPath(scopeArg);
  if (resolved.ok === false) {
    return { ok: false as const, summary: resolved.error, error: 'path_not_allowed' };
  }
  if (!fs.existsSync(resolved.absolutePath) || !fs.statSync(resolved.absolutePath).isDirectory()) {
    return { ok: false as const, summary: `Not a folder: ${resolved.relativePath}`, error: 'not_a_directory' };
  }
  const { files, truncated } = listScopedFiles(root, resolved.relativePath, maxFiles);
  const writeTarget = resolveEndoWriteTarget(`${resolved.relativePath}/__probe__.ts`);
  return {
    ok: true as const,
    summary: `Repo map for ${resolved.relativePath}: ${files.length} file(s)${truncated ? ' (truncated)' : ''}, ${writeTarget.ok ? 'writable' : 'read-only platform core'}.`,
    data: {
      scope: resolved.relativePath,
      writable: writeTarget.ok,
      owner: writeTarget.ok && writeTarget.area === 'package' ? writeTarget.packageId : undefined,
      truncated,
      files,
    },
  };
};

export const getRepoMapTool: NativeToolDefinition = {
  name: GET_REPO_MAP_TOOL_NAME,
  description: 'Compact repository map. Without scope: packages (id, version, owned sources), top-level areas with file counts and whether each is writable, src layers. With scope (a folder): its files with line counts and exported symbols, and whether the folder is writable. Call first on a coding task to find where code lives, then search_codebase / read_file.',
  group: 'search',
  parameters: {
    type: 'object',
    properties: {
      scope: { type: 'string', description: 'Optional folder, e.g. "packages/<id>" or "packages/private-vertical".' },
      maxFiles: { type: 'number', description: `Max files listed for a scope (default ${DEFAULT_MAX_FILES}, max ${ABSOLUTE_MAX_FILES}).` },
    },
  },
  execute: (args) => executeGetRepoMap(args),
};

/**
 * #201 phase 2 — task-ranked compact repo map for the coding prompt. Packages, the write rule,
 * and the files most relevant to the task (lexical chunk index + workspace embeddings, fused by
 * reciprocal rank) with their exports and whether they are writable. Deterministic for a given
 * query and tree (no timestamps), computed once per run so the system prompt stays byte-stable
 * across iterations (provider prompt caching).
 */
export const TASK_REPO_MAP_MAX_CHARS = 3_500;
const TASK_REPO_MAP_MAX_FILES = 15;

export const fuseRankedPaths = (lists: ReadonlyArray<readonly string[]>, limit: number): string[] => {
  const scores = new Map<string, number>();
  lists.forEach((list) => {
    const seen = new Set<string>();
    list.forEach((entry, index) => {
      const key = entry.replace(/\\/g, '/');
      if (seen.has(key)) return;
      seen.add(key);
      scores.set(key, (scores.get(key) ?? 0) + 1 / (60 + index + 1));
    });
  });
  return [...scores.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([key]) => key);
};

export const formatTaskRepoMapBlock = (
  packages: ReadonlyArray<{ id: string; version?: string }>,
  files: ReadonlyArray<{ path: string; writable: boolean; exports: string[] }>,
  maxChars = TASK_REPO_MAP_MAX_CHARS,
): string => {
  const lines = [
    '## Repo map (compact, ranked for this task)',
    'Writable: packages/<id>/** + each package manifest sources, products/, workspace/server-functions, workspace/designer, plan docs. Everything else is platform core (read-only for EndO). Changing a package bumps its version.',
  ];
  if (packages.length > 0) {
    lines.push(`Packages: ${packages.map((entry) => (entry.version ? `${entry.id}@${entry.version}` : entry.id)).join(', ')}`);
  }
  if (files.length > 0) {
    lines.push('Likely relevant files (verify with read_file before editing):');
  }
  let text = lines.join('\n');
  for (const file of files) {
    const line = `\n- ${file.path} [${file.writable ? 'writable' : 'core, read-only'}]${file.exports.length ? `: ${file.exports.slice(0, 6).join(', ')}` : ''}`;
    if (text.length + line.length > maxChars) break;
    text += line;
  }
  return text;
};

export const buildTaskRepoMapBlock = async (query: string): Promise<string> => {
  const root = path.resolve(getRepoRoot());
  const chunkPaths = searchCodeChunks(query, undefined, 40).map((chunk) => chunk.path);
  const vectorPaths = (await searchWorkspaceEmbeddings(query, undefined, 20).catch(() => [])).map((hit) => hit.path);
  const ranked = fuseRankedPaths([chunkPaths, vectorPaths], TASK_REPO_MAP_MAX_FILES * 2)
    .filter((entry) => !isDeniedPath(entry))
    .slice(0, TASK_REPO_MAP_MAX_FILES);
  const files = ranked.map((entry) => {
    let source = '';
    try {
      source = fs.readFileSync(path.join(root, entry), 'utf8');
    } catch {
      source = '';
    }
    return {
      path: entry,
      writable: resolveEndoWriteTarget(entry).ok,
      exports: /\.(ts|tsx|js|mjs)$/.test(entry) ? extractExportedSymbols(source) : [],
    };
  });
  const packages = listEndoPackageScopes().map((scope) => ({ id: scope.id, version: scope.version }));
  return formatTaskRepoMapBlock(packages, files);
};
