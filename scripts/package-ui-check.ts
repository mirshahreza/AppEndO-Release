#!/usr/bin/env tsx
/**
 * Package UI check (#116 step 5b): the P0 part of the UI touchstone, run on a package repo's
 * `uiPages` sources. `npm run package:pack` refuses the ZIP when it fails, the same way it refuses
 * a missing API description; a package author can run it alone first. The platform tarball carries it
 * as bin/ui-check.mjs, for `appendo-platform ui-check` and `appendo-platform pack`.
 *
 * Usage: npm run package:ui-check -- <package-repo-dir>
 *
 * Scans every repo file the `uiPages` entries bundle (esbuild metafile; npm packages and
 * `appendo-ui-host:` imports are not the package's source). P0 rules (ui-design-system §10–§11):
 * - the zero-tolerance subset of the platform UI style guards (scripts/ci/uiStyleGuards.ts):
 *   raw form controls, raw hex, arbitrary radius, ad-hoc shadow, icon-only destructive actions;
 * - hardcoded visible text (AGENTS.md rule 17): JSX text and string literals in visible-text
 *   props such as label, title, placeholder and aria-label must come from culture.t(key).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import { parse } from '@babel/parser';
import { UI_STYLE_GUARD_PATTERNS } from './ci/uiStyleGuards';
import { findUndefinedNames } from './package-undefined-names';

export type PackageUiPage = { pageKey: string; entry: string };

export type PackageUiFinding = {
  rule: string;
  /** Repo-relative path with forward slashes. */
  file: string;
  line: number;
  excerpt: string;
  message: string;
};

/** Guard patterns that are P0 in a package page: no baseline, any hit refuses the pack. */
export const PACKAGE_UI_P0_PATTERN_IDS = [
  'raw-form-control',
  'raw-hex',
  'rounded-arbitrary',
  'shadow-adhoc',
  'toolbar-destructive-icon-only',
] as const;

/**
 * Outside component files a hex color counts only inside a Tailwind class (`text-[#…]`): a `.ts`
 * helper that writes a standalone exported document (HTML/CSS for a download) needs literal colors
 * and is not app UI.
 */
const NON_COMPONENT_HEX_REGEX = /-\[#[0-9a-fA-F]{3,8}\]/g;

export const HARDCODED_TEXT_RULE_ID = 'hardcoded-text';

const HARDCODED_TEXT_MESSAGE =
  'No hardcoded visible text (AGENTS.md rule 17, ui-i18n.md): use culture.t(key) and ship the key in the package culture bundles.';

/** Props whose string value is shown to the user. */
export const VISIBLE_TEXT_PROPS: ReadonlySet<string> = new Set([
  'label',
  'title',
  'placeholder',
  'aria-label',
  'ariaLabel',
  'alt',
  'description',
  'tooltip',
  'helperText',
  'hint',
  'emptyText',
  'heading',
  'subtitle',
  'confirmText',
  'cancelText',
]);

export const UNDEFINED_NAME_RULE_ID = 'undefined-name';

const UNDEFINED_NAME_MESSAGE =
  'A name that is not imported or declared throws ReferenceError when the page runs: import it or remove it.';

const HAS_LETTER = /\p{L}/u;

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function excerptAt(text: string, line: number): string {
  return (text.split(/\r?\n/)[line - 1] ?? '').trim().slice(0, 160);
}

/** Zero-tolerance guard patterns on one package source file. */
export function findPackageUiStyleViolations(file: string, text: string): PackageUiFinding[] {
  const findings: PackageUiFinding[] = [];
  for (const pattern of UI_STYLE_GUARD_PATTERNS) {
    if (!(PACKAGE_UI_P0_PATTERN_IDS as readonly string[]).includes(pattern.id)) continue;
    if (!pattern.extensions.some((extension) => file.endsWith(extension))) continue;
    const regex = pattern.id === 'raw-hex' && !file.endsWith('.tsx') && !file.endsWith('.jsx')
      ? NON_COMPONENT_HEX_REGEX
      : pattern.regex;
    for (const match of text.matchAll(new RegExp(regex.source, regex.flags))) {
      const line = lineOf(text, match.index ?? 0);
      findings.push({ rule: pattern.id, file, line, excerpt: excerptAt(text, line), message: pattern.rule });
    }
  }
  return findings;
}

type AstNode = { type: string; loc?: { start: { line: number } } | null; [key: string]: unknown };

const isAstNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';

function attributeName(node: AstNode): string {
  const name = node.name as AstNode;
  if (name.type === 'JSXIdentifier') return String(name.name);
  if (name.type === 'JSXNamespacedName') return `${String((name.namespace as AstNode).name)}:${String((name.name as AstNode).name)}`;
  return '';
}

function literalText(value: AstNode | null | undefined): string | null {
  if (!value) return null;
  if (value.type === 'StringLiteral') return String(value.value);
  if (value.type === 'JSXExpressionContainer') return literalText(value.expression as AstNode);
  if (value.type === 'TemplateLiteral' && (value.expressions as unknown[]).length === 0) {
    return (value.quasis as Array<{ value: { cooked: string } }>).map((quasi) => quasi.value.cooked).join('');
  }
  return null;
}

/** Hardcoded visible text in JSX: text children and string literals in visible-text props. */
export function findHardcodedUiText(file: string, text: string): PackageUiFinding[] {
  if (!file.endsWith('.tsx') && !file.endsWith('.jsx')) return [];
  const ast = parse(text, { sourceType: 'module', plugins: ['typescript', 'jsx'], errorRecovery: true });
  const findings: PackageUiFinding[] = [];
  const report = (node: AstNode) => {
    const line = node.loc?.start.line ?? 1;
    findings.push({ rule: HARDCODED_TEXT_RULE_ID, file, line, excerpt: excerptAt(text, line), message: HARDCODED_TEXT_MESSAGE });
  };
  const visit = (node: AstNode) => {
    if (node.type === 'JSXText' && HAS_LETTER.test(String(node.value))) {
      report(node);
    } else if (node.type === 'JSXAttribute' && VISIBLE_TEXT_PROPS.has(attributeName(node))) {
      const value = literalText(node.value as AstNode | null);
      if (value !== null && HAS_LETTER.test(value)) report(node);
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments') continue;
      if (Array.isArray(child)) {
        for (const item of child) if (isAstNode(item)) visit(item);
      } else if (isAstNode(child)) {
        visit(child);
      }
    }
  };
  visit(ast.program as unknown as AstNode);
  return findings;
}

/** Every P0 finding in one package source file. */
export function checkPackageUiSource(file: string, text: string): PackageUiFinding[] {
  return [...findPackageUiStyleViolations(file, text), ...findHardcodedUiText(file, text)]
    .sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
}

const isPackageSourceFile = (relative: string) =>
  /\.(ts|tsx|js|jsx)$/.test(relative)
  && !relative.split('/').includes('node_modules')
  && !/\.(test|spec|stories)\.(ts|tsx|js|jsx)$/.test(relative)
  && !relative.endsWith('.d.ts');

const MODULE_CANDIDATE_SUFFIXES = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx', '/index.js'];

const isFile = (candidate: string) => fs.existsSync(candidate) && fs.statSync(candidate).isFile();

/**
 * Relative imports resolve as `appendo-platform build` resolves them (tools/platform-package/bin/appendo-platform.mjs):
 * a file that moved out of the platform is looked up in the repo's `platform-mirror/`, and one the mirror does not hold
 * is the platform's own module, not package source. Without a mirror a missing file stays an error.
 */
function packageRelativeImportPlugin(repoDir: string): esbuild.Plugin {
  const mirrorRoot = path.join(repoDir, 'platform-mirror');
  return {
    name: 'appendo-package-relative-imports',
    setup(build) {
      if (!fs.existsSync(mirrorRoot)) return;
      build.onResolve({ filter: /^\.{1,2}\// }, (args) => {
        if (!args.importer) return undefined;
        const resolved = path.resolve(path.dirname(args.importer), args.path);
        if (MODULE_CANDIDATE_SUFFIXES.some((suffix) => isFile(`${resolved}${suffix}`))) return undefined;
        const normalized = resolved.split(path.sep).join('/');
        for (const marker of ['/src/', '/scripts/', '/public/']) {
          const index = normalized.lastIndexOf(marker);
          if (index < 0) continue;
          const relative = normalized.slice(index + 1);
          const mirrored = ['', '.ts', '.tsx', '.js'].map((suffix) => path.join(mirrorRoot, `${relative}${suffix}`)).find(isFile);
          if (!mirrored) return { path: relative, external: true };
          const text = fs.readFileSync(mirrored, 'utf8');
          const forwarded = text.includes('Implementation lives in the') ? text.match(/from ['"](\.[^'"]+)['"]/) : null;
          const target = forwarded ? path.resolve(path.dirname(mirrored), forwarded[1]) : null;
          return { path: target && isFile(target) ? target : mirrored };
        }
        return undefined;
      });
    },
  };
}

/** Assets a page may import; the check reads only code, so their content does not matter. */
const ASSET_LOADERS = Object.fromEntries(
  ['.woff', '.woff2', '.ttf', '.eot', '.otf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']
    .map((extension) => [extension, 'empty' as const]),
);

/** Repo files the `uiPages` entries bundle (repo-relative, forward slashes, sorted). */
export async function collectPackageUiSources(repoDir: string, pages: readonly PackageUiPage[]): Promise<string[]> {
  if (pages.length === 0) return [];
  const result = await esbuild.build({
    absWorkingDir: repoDir,
    entryPoints: pages.map((page) => path.join(repoDir, page.entry)),
    bundle: true,
    write: false,
    metafile: true,
    outdir: path.join(repoDir, '.package-ui-check'),
    platform: 'browser',
    format: 'esm',
    jsx: 'automatic',
    packages: 'external',
    logLevel: 'silent',
    loader: ASSET_LOADERS,
    plugins: [packageRelativeImportPlugin(repoDir), {
      name: 'appendo-ui-host-external',
      setup(build) {
        build.onResolve({ filter: /^appendo-ui-host:/ }, (args) => ({ path: args.path, external: true }));
      },
    }],
  });
  const files = new Set<string>();
  for (const input of Object.keys(result.metafile.inputs)) {
    const relative = path.relative(repoDir, path.resolve(repoDir, input)).split(path.sep).join('/');
    if (!relative.startsWith('..') && isPackageSourceFile(relative)) files.add(relative);
  }
  return [...files].sort();
}

export type PackageUiCheckResult = { ok: boolean; files: string[]; findings: PackageUiFinding[] };

export async function checkPackageUiPages(repoDir: string, pages: readonly PackageUiPage[]): Promise<PackageUiCheckResult> {
  const files = await collectPackageUiSources(repoDir, pages);
  const undefinedNames = findUndefinedNames(repoDir, files);
  const findings = files.flatMap((file) => {
    const text = fs.readFileSync(path.join(repoDir, file), 'utf8');
    return [
      ...checkPackageUiSource(file, text),
      ...undefinedNames.filter((finding) => finding.file === file).map((finding) => ({
        rule: UNDEFINED_NAME_RULE_ID,
        file,
        line: finding.line,
        excerpt: `${finding.name}: ${excerptAt(text, finding.line)}`,
        message: UNDEFINED_NAME_MESSAGE,
      })),
    ];
  });
  return { ok: findings.length === 0, files, findings };
}

export function formatPackageUiFindings(packageId: string, result: PackageUiCheckResult): string {
  if (result.ok) {
    return `UI check of ${packageId}: ${result.files.length} file(s), no P0 rule broken.`;
  }
  const rules = new Map<string, string>();
  const lines = result.findings.map((finding) => {
    rules.set(finding.rule, finding.message);
    return `  ${finding.file}:${finding.line}  [${finding.rule}]  ${finding.excerpt}`;
  });
  return [
    `UI check of ${packageId} failed: ${result.findings.length} P0 finding(s) in ${result.files.length} file(s) (ui-design-system §11).`,
    ...lines,
    'Rules:',
    ...[...rules].map(([rule, message]) => `  ${rule}: ${message}`),
  ].join('\n');
}

/** The check of one package repo with its printable report (also the entry of bin/ui-check.mjs). */
export async function runPackageUiCheck(repoDir: string): Promise<{ ok: boolean; report: string }> {
  const repo = JSON.parse(fs.readFileSync(path.join(repoDir, 'appendo.package.json'), 'utf8')) as {
    id: string;
    uiPages?: PackageUiPage[];
  };
  const result = await checkPackageUiPages(repoDir, repo.uiPages ?? []);
  return { ok: result.ok, report: formatPackageUiFindings(repo.id, result) };
}

async function main(): Promise<void> {
  const repoArg = process.argv[2];
  if (!repoArg) {
    console.error('Usage: npm run package:ui-check -- <package-repo-dir>');
    process.exit(1);
  }
  const { ok, report } = await runPackageUiCheck(path.resolve(repoArg));
  if (ok) {
    console.log(report);
    return;
  }
  console.error(report);
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
