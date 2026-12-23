/**
 * Copies the agent kit of the installed @appendo/platform (the UI standard and the `appendo-ui` skill, #116)
 * into a package repo, and keeps its one pointer line in the package's AGENTS.md.
 * Ships inside the prebuilt tarball. Does not read platform source.
 *
 * Every kit file is Markdown with a "Generated: do not edit; comes from @appendo/platform" header. That header is
 * the ownership mark: a file without it belongs to the package and is never overwritten or removed.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const POINTER_FILE = 'AGENTS.pointer.md';
const GENERATED_MARK = '<!-- Generated: do not edit; comes from @appendo/platform ';
const SKILL_PATH = '.claude/skills/appendo-ui/SKILL.md';
/** What the last sync installed, so a file that leaves the kit can be removed. */
export const INSTALLED_KIT_FILE = '.claude/skills/appendo-ui/kit.json';

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const isGenerated = (file) => fs.readFileSync(file, 'utf8').includes(GENERATED_MARK);

function insidePackage(packageDir, relative) {
  const target = path.resolve(packageDir, relative);
  if (!target.startsWith(path.resolve(packageDir) + path.sep)) throw new Error(`Agent kit path leaves the package: ${relative}`);
  return target;
}

export function readKitManifest(kitDir) {
  const file = path.join(kitDir, 'kit.json');
  return fs.existsSync(file) ? readJson(file) : null;
}

export function installedKitVersion(packageDir) {
  const file = path.join(packageDir, INSTALLED_KIT_FILE);
  return fs.existsSync(file) ? readJson(file).platformVersion : null;
}

/** Replaces the pointer line, or adds it at the end. Other lines and the line endings stay as they are. */
export function applyPointerLine(text, pointer) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex((line) => line.startsWith('- **UI**:') && line.includes(SKILL_PATH));
  if (index >= 0) {
    lines[index] = pointer;
    return lines.join(eol);
  }
  const body = text.trimEnd();
  return `${body ? `${body}${eol}${eol}` : ''}${pointer}${eol}`;
}

function readPointerLine(kitDir) {
  const line = fs.readFileSync(path.join(kitDir, POINTER_FILE), 'utf8').split(/\r?\n/).find((item) => item.startsWith('- **UI**:'));
  if (!line) throw new Error(`The agent kit has no pointer line in ${POINTER_FILE}.`);
  return line;
}

export function syncAgentKit(packageDir, kitDir) {
  const kit = readKitManifest(kitDir);
  if (!kit) throw new Error('This @appendo/platform has no agent kit. Take a newer release.');
  const files = kit.files.filter((file) => file !== POINTER_FILE);
  const kept = [];
  const written = [];
  for (const relative of files) {
    const target = insidePackage(packageDir, relative);
    if (fs.existsSync(target) && !isGenerated(target)) {
      kept.push(relative);
      continue;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(kitDir, relative), target);
    written.push(relative);
  }

  const installedFile = path.join(packageDir, INSTALLED_KIT_FILE);
  const previous = fs.existsSync(installedFile) ? readJson(installedFile).files : [];
  const removed = [];
  for (const relative of previous.filter((file) => !files.includes(file))) {
    const target = insidePackage(packageDir, relative);
    if (!fs.existsSync(target) || !isGenerated(target)) continue;
    fs.rmSync(target);
    removed.push(relative);
  }
  fs.mkdirSync(path.dirname(installedFile), { recursive: true });
  fs.writeFileSync(installedFile, `${JSON.stringify({ ...kit, files: written }, null, 2)}\n`);

  const agentsFile = path.join(packageDir, 'AGENTS.md');
  const agents = fs.existsSync(agentsFile) ? fs.readFileSync(agentsFile, 'utf8') : '# Package agent notes\n';
  fs.writeFileSync(agentsFile, applyPointerLine(agents, readPointerLine(kitDir)));
  const claudeFile = path.join(packageDir, 'CLAUDE.md');
  if (!fs.existsSync(claudeFile)) fs.writeFileSync(claudeFile, '# Package notes for Claude\n\n@AGENTS.md\n');

  const ignored = spawnSync('git', ['check-ignore', '-q', SKILL_PATH], { cwd: packageDir }).status === 0;
  return { version: kit.platformVersion, written, kept, removed, ignored };
}

export function formatSync(result) {
  return [
    `agent kit ${result.version}: ${result.written.length} file(s) written, ${result.removed.length} removed`,
    ...result.kept.map((file) => `kept ${file}: it is the package's own file (no generated header)`),
    ...(result.ignored ? ['.gitignore excludes .claude/skills: allow it, or the skill is not committed'] : []),
  ].join('\n');
}
