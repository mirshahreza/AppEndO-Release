import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  HARDCODED_TEXT_RULE_ID,
  UNDEFINED_NAME_RULE_ID,
  checkPackageUiPages,
  checkPackageUiSource,
  findHardcodedUiText,
  findPackageUiStyleViolations,
  formatPackageUiFindings,
} from '../../package-ui-check';

const rules = (findings: Array<{ rule: string }>) => findings.map((finding) => finding.rule);

describe('package UI check: style P0 rules (#116 step 5b)', () => {
  it('flags raw form controls, raw hex, arbitrary radius and ad-hoc shadow in a component', () => {
    const text = [
      'export const Page = () => (',
      '  <div className="rounded-[10px] shadow-md" style={{ color: "#12ab34" }}>',
      '    <input />',
      '  </div>',
      ');',
    ].join('\n');
    expect(rules(findPackageUiStyleViolations('ui/Page.tsx', text)).sort()).toEqual([
      'raw-form-control',
      'raw-hex',
      'rounded-arbitrary',
      'shadow-adhoc',
    ]);
    expect(findPackageUiStyleViolations('ui/Page.tsx', text).find((f) => f.rule === 'raw-form-control')?.line).toBe(3);
  });

  it('counts hex in a .ts helper only inside a Tailwind class', () => {
    expect(findPackageUiStyleViolations('ui/exportCss.ts', 'const css = `--bg: #ffffff; --ink: #14161a;`;')).toEqual([]);
    expect(rules(findPackageUiStyleViolations('ui/tones.ts', "const tone = 'text-[#14161a]';"))).toEqual(['raw-hex']);
  });

  it('refuses an icon-only destructive toolbar action', () => {
    const text = "const actions = [{ id: 'delete', intent: 'destructive', iconOnly: 'refresh' }];";
    expect(rules(findPackageUiStyleViolations('ui/Toolbar.tsx', text))).toEqual(['toolbar-destructive-icon-only']);
  });

  it('leaves the platform-only baseline patterns out (weights, px text, neutrals)', () => {
    const text = '<p className="font-medium text-[11px] text-slate-500">{t(key)}</p>';
    expect(findPackageUiStyleViolations('ui/Page.tsx', text)).toEqual([]);
  });
});

describe('package UI check: hardcoded text', () => {
  it('flags JSX text and visible-text props with letters', () => {
    const text = [
      'export const Page = () => (',
      '  <section title="Members" aria-label={"Members list"}>',
      '    <h1>Members</h1>',
      '    <p>عضوها</p>',
      '  </section>',
      ');',
    ].join('\n');
    const findings = findHardcodedUiText('ui/Page.tsx', text);
    expect(findings.map((finding) => finding.line)).toEqual([2, 2, 3, 4]);
    expect(new Set(rules(findings))).toEqual(new Set([HARDCODED_TEXT_RULE_ID]));
  });

  it('accepts translation keys, symbols, numbers and non-text props', () => {
    const text = [
      'export const Page = ({ t }: { t: (key: string) => string }) => (',
      '  <section title={t("members.title")} data-testid="members" className="flex gap-2">',
      '    <h1>{t("members.heading")}</h1>',
      '    <span> · 42 / {count} </span>',
      '  </section>',
      ');',
    ].join('\n');
    expect(findHardcodedUiText('ui/Page.tsx', text)).toEqual([]);
  });

  it('only parses component files', () => {
    expect(findHardcodedUiText('ui/labels.ts', "export const LABEL = 'Members';")).toEqual([]);
  });

  it('combines both rule sets sorted by line', () => {
    const text = '<div>\n  <h1>Hi</h1>\n  <textarea />\n</div>';
    expect(checkPackageUiSource('ui/Page.tsx', text).map((f) => `${f.line}:${f.rule}`)).toEqual([
      `2:${HARDCODED_TEXT_RULE_ID}`,
      '3:raw-form-control',
    ]);
  });
});

describe('package UI check on a package repo', () => {
  const repoDir = mkdtempSync(path.join(os.tmpdir(), 'package-ui-check-'));
  afterAll(() => rmSync(repoDir, { recursive: true, force: true }));

  const write = (relative: string, text: string) => {
    mkdirSync(path.dirname(path.join(repoDir, relative)), { recursive: true });
    writeFileSync(path.join(repoDir, relative), text);
  };

  it('scans the files the uiPages entries bundle, not npm packages or host imports', async () => {
    write('ui/src/Home.tsx', [
      "import { AppButton } from 'appendo-ui-host:@/shared/ui';",
      "import { Panel } from './Panel';",
      'export default function Home() { return <Panel><AppButton /></Panel>; }',
    ].join('\n'));
    write('ui/src/Panel.tsx', 'export const Panel = ({ children }: { children?: unknown }) => <div className="shadow-lg">{children as never}</div>;');
    write('ui/src/Unused.tsx', 'export const Unused = () => <input />;');

    const result = await checkPackageUiPages(repoDir, [{ pageKey: 'home', entry: 'ui/src/Home.tsx' }]);
    expect(result.files).toEqual(['ui/src/Home.tsx', 'ui/src/Panel.tsx']);
    expect(result.ok).toBe(false);
    expect(result.findings.map((f) => `${f.file}:${f.rule}`)).toEqual(['ui/src/Panel.tsx:shadow-adhoc']);

    const report = formatPackageUiFindings('demo', result);
    expect(report).toContain('UI check of demo failed: 1 P0 finding(s) in 2 file(s)');
    expect(report).toContain('ui/src/Panel.tsx:1  [shadow-adhoc]');
  });

  it('resolves files through platform-mirror like the package build and accepts image imports', async () => {
    write('mirror/ui/src/pages/Page.tsx', [
      "import { useStatus } from '../shared/hooks/useStatus';",
      "import { apiRequest } from '../shared/api/client';",
      "import mark from '../../../../../public/assets/mark.png';",
      'export default function Page() { return <img src={mark} data-status={useStatus(apiRequest)} />; }',
    ].join('\n'));
    write('mirror/platform-mirror/src/shared/hooks/useStatus.ts', "export const useStatus = (_request: unknown) => 'text-[#14161a]';");
    const mirrorRepo = path.join(repoDir, 'mirror');

    const result = await checkPackageUiPages(mirrorRepo, [{ pageKey: 'page', entry: 'ui/src/pages/Page.tsx' }]);
    expect(result.files).toEqual(['platform-mirror/src/shared/hooks/useStatus.ts', 'ui/src/pages/Page.tsx']);
    expect(result.findings.map((f) => f.rule)).toEqual(['raw-hex']);
  });

  it('still fails on a missing file when the repo has no platform-mirror', async () => {
    write('nomirror/ui/src/Page.tsx', "import { gone } from './gone';\nexport default () => gone;");
    await expect(checkPackageUiPages(path.join(repoDir, 'nomirror'), [{ pageKey: 'page', entry: 'ui/src/Page.tsx' }])).rejects.toThrow('./gone');
  });

  it('reports a name that is neither imported nor declared', async () => {
    write('names/ui/src/types.d.ts', 'declare const APP_BUILD: string;');
    write('names/ui/src/Page.tsx', [
      "import { AppButton } from 'appendo-ui-host:@/shared/ui';",
      'export default function Page() {',
      '  const label = window.location.href + APP_BUILD;',
      '  return <AppButton title={formatName(label)} />;',
      '}',
    ].join('\n'));

    const result = await checkPackageUiPages(path.join(repoDir, 'names'), [{ pageKey: 'page', entry: 'ui/src/Page.tsx' }]);
    expect(result.findings.map((f) => `${f.line}:${f.rule}`)).toEqual([`4:${UNDEFINED_NAME_RULE_ID}`]);
    expect(result.findings[0].excerpt).toContain('formatName');
  });

  it('passes a package with no ui pages', async () => {
    const result = await checkPackageUiPages(repoDir, []);
    expect(result).toEqual({ ok: true, files: [], findings: [] });
    expect(formatPackageUiFindings('demo', result)).toBe('UI check of demo: 0 file(s), no P0 rule broken.');
  });
});
