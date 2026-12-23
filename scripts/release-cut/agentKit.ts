#!/usr/bin/env tsx
/**
 * Agent kit (#116 step 5b): the UI standard and the `appendo-ui` skill, assembled from their one
 * source in this repo so the `@appendo/platform` release can carry them to package repos.
 *
 * Usage: npm run release:agent-kit -- --out <dir> [--version <platform version>]
 *
 * Layout mirrors the repo, so the skill's relative links keep working wherever the kit is copied:
 *   .claude/skills/appendo-ui/**      the skill (without the platform's rollout tracker)
 *   docs/standards/<shard>.md         every shard the skill links to (one level: a shard's own links
 *                                     to other topics point back at the platform repo)
 *   AGENTS.pointer.md                 the one line a package AGENTS.md carries
 *   kit.json                          platform version and file list
 * Each Markdown file carries a "do not edit; comes from @appendo/platform <version>" header.
 * The style spec, the widget-selection table (§8) and the touchstone rubric (§11) live inside
 * ui-design-system.md, so they come along with it: there is no second copy to keep by hand.
 *
 * `appendo publish-platform` puts the kit in the tarball as agent-kit/ (stagePlatformAgentKit), and
 * `appendo-platform update-platform` copies it into the package repo (tools/platform-package/bin/agent-kit.mjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const AGENT_KIT_SKILL_DIR = '.claude/skills/appendo-ui';
export const AGENT_KIT_STANDARDS_DIR = 'docs/standards';
/** Platform-only files of the skill folder that do not ship. */
export const AGENT_KIT_SKILL_EXCLUDES: ReadonlySet<string> = new Set(['responsive-rollout.md']);

export const AGENT_KIT_POINTER_LINE =
  '- **UI**: every page passes the UI touchstone — load `.claude/skills/appendo-ui/SKILL.md` (build · review · responsive · polish); rules in `docs/standards/ui-design-system.md` (§8 widget choice, §11 rubric). Check with `npx appendo-platform ui-check`; the pack refuses a page that breaks a P0 rule.';

export type AgentKitManifest = {
  kind: 'appendo-agent-kit';
  platformVersion: string;
  files: string[];
};

const toPosix = (value: string) => value.split(path.sep).join('/');

function listFiles(root: string, dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...listFiles(root, relative));
    else out.push(relative);
  }
  return out;
}

/** Repo-relative targets of the relative Markdown links in one file. */
export function markdownLinkTargets(fileRelative: string, text: string): string[] {
  const targets: string[] = [];
  for (const match of text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
    const link = match[1]!;
    if (/^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith('/')) continue;
    targets.push(toPosix(path.posix.normalize(path.posix.join(path.posix.dirname(fileRelative), link))));
  }
  return targets;
}

/** The skill files plus the standards shards they link to. */
export function collectAgentKitFiles(repoRoot: string): string[] {
  const skillFiles = listFiles(repoRoot, AGENT_KIT_SKILL_DIR)
    .filter((file) => !AGENT_KIT_SKILL_EXCLUDES.has(path.posix.basename(file)));
  const files = new Set(skillFiles);
  for (const file of skillFiles.filter((name) => name.endsWith('.md'))) {
    for (const target of markdownLinkTargets(file, fs.readFileSync(path.join(repoRoot, file), 'utf8'))) {
      const isShard = target.startsWith(`${AGENT_KIT_STANDARDS_DIR}/`) && target.endsWith('.md');
      if (isShard && fs.existsSync(path.join(repoRoot, target))) files.add(target);
    }
  }
  return [...files].sort();
}

export function generatedHeader(version: string): string {
  return `<!-- Generated: do not edit; comes from @appendo/platform ${version} (agent kit). Change it in AppEndO-Platform. -->`;
}

/** Puts the header after YAML front matter (skills need it first), else at the top. */
export function withGeneratedHeader(text: string, version: string): string {
  const header = generatedHeader(version);
  const frontMatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(text);
  if (frontMatter) {
    return `${frontMatter[0]}${header}\n${text.slice(frontMatter[0].length)}`;
  }
  return `${header}\n\n${text}`;
}

export function buildAgentKit(options: { repoRoot: string; outDir: string; version: string }): AgentKitManifest {
  const { repoRoot, outDir, version } = options;
  fs.rmSync(outDir, { recursive: true, force: true });
  const files = collectAgentKitFiles(repoRoot);
  for (const file of files) {
    const target = path.join(outDir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (file.endsWith('.md')) {
      fs.writeFileSync(target, withGeneratedHeader(fs.readFileSync(path.join(repoRoot, file), 'utf8'), version));
    } else {
      fs.copyFileSync(path.join(repoRoot, file), target);
    }
  }
  fs.writeFileSync(
    path.join(outDir, 'AGENTS.pointer.md'),
    `${generatedHeader(version)}\n\n${AGENT_KIT_POINTER_LINE}\n`,
  );
  const manifest: AgentKitManifest = {
    kind: 'appendo-agent-kit',
    platformVersion: version,
    files: [...files, 'AGENTS.pointer.md'].sort(),
  };
  fs.writeFileSync(path.join(outDir, 'kit.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function main(): void {
  const out = readArg('--out');
  if (!out) {
    console.error('Usage: npm run release:agent-kit -- --out <dir> [--version <platform version>]');
    process.exit(1);
  }
  const repoRoot = process.cwd();
  const version = readArg('--version')
    ?? (JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as { version: string }).version;
  const manifest = buildAgentKit({ repoRoot, outDir: path.resolve(out), version });
  console.log(`Agent kit ${version}: ${manifest.files.length} file(s) in ${path.resolve(out)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
