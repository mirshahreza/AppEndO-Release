import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendoReleaseGitEnv,
  DEFAULT_APPENDO_RELEASE_GIT_EMAIL,
  resolveAppEndOReleaseGitIdentity,
} from '../appendoReleaseGitIdentity';
import {
  assertPublicSnapshotExportClean,
  collectPublicSnapshotViolations,
  copyPublicReleaseDist,
  findDisallowedPersonalEmails,
  findDocumentedOperatorPasswords,
  findMachineLocalPaths,
  findPrivateVerticalTerms,
  findSettingsSnapshotSecretIssues,
  isAllowlistedRuntimeTemplate,
  isBuildOutputRel,
  isMinifiedBundleOutputRel,
  isOssRuntimeResiduePath,
  isPublicSnapshotSourcemap,
  isScratchExportRel,
  scrubDocumentedOperatorPasswords,
  scrubSettingsSnapshotSecrets,
} from '../ossPublicSnapshotGuard';
import { copyReleaseCutSourceSnapshot } from '../releaseCutSourceSnapshot';

const tempDirs: string[] = [];
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss-guard-'));
  tempDirs.push(dir);
  return dir;
}

function writeRel(root: string, rel: string, body: string): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body, 'utf8');
}

describe('public snapshot guard', () => {
  it('matches private vertical terms at word level for vertical', () => {
    expect(findPrivateVerticalTerms('capture phase: private-vertical i18n')).toContain('private-vertical');
    expect(findPrivateVerticalTerms('draft-vertical-institutes')).toContain('vertical');
    expect(findPrivateVerticalTerms('the highway showy chow')).toEqual([]);
  });

  it('allows placeholder emails and rejects personal ones', () => {
    expect(findDisallowedPersonalEmails('admin@append.os user@example.com a@box.test svc@host.local')).toEqual([]);
    expect(findDisallowedPersonalEmails('ops@example.invalid you@company.com user@email.com')).toEqual([]);
    expect(findDisallowedPersonalEmails('git@github.com:org/repo.git')).toEqual([]);
    expect(findDisallowedPersonalEmails('see a@2x.png')).toEqual([]);
    expect(findDisallowedPersonalEmails('m.mirshahreza@son.ir')).toEqual(['m.mirshahreza@son.ir']);
    expect(findDisallowedPersonalEmails('person@gmail.com')).toEqual(['person@gmail.com']);
  });

  it('flags jwt-like secrets and non-placeholder passwords in settings text', () => {
    const dirty = JSON.stringify({
      database: { url: 'sqlserver://localhost;database=App;user=sa;password=1;encrypt=true' },
      runtime: {
        accessTokenSecret: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payloadvalue.signaturevalue',
        refreshTokenSecret: 'real-refresh-secret-not-a-placeholder',
      },
      dataSources: [{ passwordCipher: { iv: 'aa', authTag: 'bb', ciphertext: 'cc' } }],
    });
    const issues = findSettingsSnapshotSecretIssues(dirty);
    expect(issues).toEqual(expect.arrayContaining([
      'jwt-like token',
      'non-placeholder database password',
      'non-placeholder accessTokenSecret',
      'non-placeholder refreshTokenSecret',
      'passwordCipher blob',
    ]));

    const clean = fs.readFileSync(
      path.join(repoRoot, 'scripts/release-cut/templates/settings.recommended.oss.json'),
      'utf8',
    );
    expect(findSettingsSnapshotSecretIssues(clean)).toEqual([]);
    const scrubbed = scrubSettingsSnapshotSecrets(dirty);
    expect(findSettingsSnapshotSecretIssues(scrubbed)).toEqual([]);
    expect(scrubbed).not.toContain('password=1');
    expect(scrubbed).not.toContain('passwordCipher');
    expect(scrubbed).toContain('dev_access_token_secret_change_me');
  });

  it('fails on runtime residue, personal email, vertical terms, and settings secrets', () => {
    const root = tempDir();
    writeRel(root, 'source/packages-storage/events/events-2026-11.jsonl', '{"note":"private-vertical","who":"m.mirshahreza@son.ir"}\n');
    writeRel(root, 'source/workspace/overnight/overnight.log', 'capture phase: private-vertical i18n capture\n');
    writeRel(root, 'source/workspace/designer/audit/draft.jsonl', 'editor m.mirshahreza@son.ir\n');
    writeRel(root, 'source/workspace/endo/tool-output-artifacts/out.txt', 'tool output\n');
    writeRel(root, 'source/notes.md', 'Hello from person@yahoo.com\n');
    writeRel(root, 'source/.env.example', '# MESSAGING_FIREBASE_CREDENTIALS_PATH=C:/Workspace/Projects/PortalxSite/key.json\n');
    writeRel(root, 'source/settings.json.clone-oss-snapshot.json', JSON.stringify({
      database: { url: 'sqlserver://localhost;database=App;user=sa;password=1' },
      runtime: { accessTokenSecret: 'not-a-placeholder-secret', refreshTokenSecret: 'dev_refresh_token_secret_change_me' },
    }));
    writeRel(root, 'source/src/features/logs/keep.ts', 'export const keep = true;\n');
    writeRel(root, 'dist/assets/vendor.js', 'author fedor@indutny.com\n');
    writeRel(root, 'source/packages-storage/README.md', '# Package storage\n\nEmpty in the public snapshot.\n');

    expect(isOssRuntimeResiduePath('source/packages-storage/events/events-2026-11.jsonl')).toBe(true);
    expect(isOssRuntimeResiduePath('source/src/features/logs/keep.ts')).toBe(false);
    expect(isAllowlistedRuntimeTemplate('source/packages-storage/README.md')).toBe(true);
    expect(isAllowlistedRuntimeTemplate('source/packages-storage/events/README.md')).toBe(false);

    const reasons = collectPublicSnapshotViolations(root).map((hit) => `${hit.relPath} :: ${hit.reason}`);
    expect(reasons.some((line) => line.includes('packages-storage/events') && line.includes('excluded runtime path'))).toBe(true);
    expect(reasons.some((line) => line.includes('overnight.log') && line.includes('runtime log'))).toBe(true);
    expect(reasons.some((line) => line.includes('designer/audit') && line.includes('excluded runtime path'))).toBe(true);
    expect(reasons.some((line) => line.includes('tool-output-artifacts') && line.includes('excluded runtime path'))).toBe(true);
    expect(reasons.some((line) => line.includes('notes.md') && line.includes('personal email'))).toBe(true);
    expect(reasons.some((line) => line.includes('.env.example') && line.includes('machine-local path'))).toBe(true);
    expect(reasons.some((line) => line.includes('settings.json.clone-oss-snapshot.json') && line.includes('operator settings snapshot'))).toBe(true);
    expect(reasons.some((line) => line.includes('vendor.js'))).toBe(false);
    expect(reasons.some((line) => line.includes('features/logs/keep.ts'))).toBe(false);
    expect(reasons.some((line) => line.endsWith('packages-storage/README.md :: excluded runtime path'))).toBe(false);
    expect(() => assertPublicSnapshotExportClean(root)).toThrow(/Public snapshot guard failed/);
  });

  it('omits runtime residue and operator settings from an oss source snapshot', () => {
    const sourceRepo = tempDir();
    const destRoot = tempDir();
    writeRel(sourceRepo, 'package.json', JSON.stringify({ name: 'fixture', scripts: { dev: 'x' } }));
    writeRel(sourceRepo, 'src/features/logs/keep.ts', 'export const keep = true;\n');
    writeRel(sourceRepo, 'packages-storage/events/events-2026-11.jsonl', '{"product":"private-vertical","email":"m.mirshahreza@son.ir"}\n');
    writeRel(sourceRepo, 'workspace/overnight/overnight.log', 'private-vertical i18n capture\n');
    writeRel(sourceRepo, 'workspace/designer/audit/draft.jsonl', 'm.mirshahreza@son.ir\n');
    writeRel(sourceRepo, 'workspace/endo/tool-output-artifacts/a.txt', 'artifact\n');
    writeRel(sourceRepo, 'settings.json.clone-oss-snapshot.json', JSON.stringify({
      database: { url: 'sqlserver://localhost;database=App;user=sa;password=1' },
      runtime: { accessTokenSecret: 'live-secret', refreshTokenSecret: 'live-refresh' },
      dataSources: [{ passwordCipher: { ciphertext: 'cc' } }],
    }));
    writeRel(sourceRepo, '.env.example', 'APP_URL=http://localhost:3000\n# MESSAGING_FIREBASE_CREDENTIALS_PATH=./secrets/firebase-adminsdk.json\n');
    writeRel(sourceRepo, 'tools/olap-bridge/Program.cs', 'Console.WriteLine("bridge");\n');
    writeRel(sourceRepo, 'tools/olap-bridge/obj/project.assets.json', '{"path":"C:\\\\Users\\\\Mohsen\\\\.nuget"}\n');
    writeRel(sourceRepo, 'tools/olap-bridge/bin/Debug/bridge.dll', 'binary');
    writeRel(sourceRepo, 'scripts/_probe-targhin-executor-roles.ts', 'export {}\n');
    writeRel(sourceRepo, 'scripts/tmp-probe-one-member.mjs', 'export {}\n');
    writeRel(sourceRepo, 'tmp-logo-probe-logo.png', 'png');
    writeRel(sourceRepo, 'WorkspaceProjectsAppEndOscripts_tmp-pdk4.png', 'png');
    writeRel(sourceRepo, 'scripts/seed-workflow-machines/content-boob-censor.ts', 'export {}\n');
    writeRel(sourceRepo, 'scripts/schema/schema-ownership-closeout.md', 'QA login `P#ssC0de` and stale admin123.\n');
    writeRel(sourceRepo, 'runtime/designer/drafts/general/component.json', '{}\n');
    writeRel(sourceRepo, 'runtime/designer/preview-logs/preview.json', '{}\n');
    writeRel(sourceRepo, 'runtime/models/embeddings/keep.json', '{}\n');
    const git = (args: string[]) => {
      const result = spawnSync('git', ['-c', 'core.excludesFile=', ...args], {
        cwd: sourceRepo,
        encoding: 'utf8',
      });
      if (result.status !== 0) {
        throw new Error(`git ${args.join(' ')} failed: ${result.stderr || result.stdout}`);
      }
      return result.stdout;
    };
    git(['init']);
    // -f keeps src/features/logs tracked when a machine gitignore ignores "logs".
    git(['add', '-f', '-A']);
    const tracked = git(['ls-files']);
    if (!tracked.split('\n').includes('src/features/logs/keep.ts')) {
      throw new Error(`snapshot fixture was not tracked:\n${tracked}`);
    }

    copyReleaseCutSourceSnapshot({
      repoRoot: sourceRepo,
      destRoot,
      mode: 'oss',
      cloneProfileId: 'oss',
      sourceReadmeLines: ['test'],
    });

    const sourceRoot = path.join(destRoot, 'source');
    expect(fs.existsSync(path.join(sourceRoot, 'src/features/logs/keep.ts'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, 'packages-storage/events/events-2026-11.jsonl'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'workspace/overnight/overnight.log'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'workspace/designer/audit/draft.jsonl'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'workspace/endo/tool-output-artifacts/a.txt'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'settings.json.clone-oss-snapshot.json'))).toBe(false);
    expect(fs.readFileSync(path.join(sourceRoot, 'packages-storage/README.md'), 'utf8')).toContain('empty in the public snapshot');
    expect(fs.existsSync(path.join(sourceRoot, 'settings.recommended.json'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, 'tools/olap-bridge/Program.cs'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, 'tools/olap-bridge/obj/project.assets.json'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'tools/olap-bridge/bin/Debug/bridge.dll'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'scripts/_probe-targhin-executor-roles.ts'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'scripts/tmp-probe-one-member.mjs'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'tmp-logo-probe-logo.png'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'WorkspaceProjectsAppEndOscripts_tmp-pdk4.png'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'scripts/seed-workflow-machines/content-boob-censor.ts'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'runtime/designer/drafts/general/component.json'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'runtime/designer/preview-logs/preview.json'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'runtime/models/embeddings/keep.json'))).toBe(true);
    expect(fs.readFileSync(path.join(sourceRoot, 'scripts/schema/schema-ownership-closeout.md'), 'utf8')).toContain('<your-admin-password>');
    expect(fs.readFileSync(path.join(sourceRoot, 'scripts/schema/schema-ownership-closeout.md'), 'utf8')).not.toContain('P#ssC0de');
    assertPublicSnapshotExportClean(destRoot);
  });

  it('flags absolute Windows and home paths outside env files', () => {
    expect(findMachineLocalPaths('report C:\\\\Users\\\\Mohsen\\\\AppData\\\\scratch.json')).toEqual([
      'C:\\\\Users\\\\Mohsen\\\\AppData\\\\scratch.json',
    ]);
    expect(findMachineLocalPaths('output = \"C:/Workspace/Projects/AppEndO/src/generated/client\"')).toEqual([
      'C:/Workspace/Projects/AppEndO/src/generated/client',
    ]);
    expect(findMachineLocalPaths('home /home/mohsen/src and /Users/Mohsen/src')).toEqual([
      '/home/mohsen',
      '/Users/Mohsen',
    ]);
    expect(findMachineLocalPaths('placeholder=\"/home/deploy/.ssh/id_ed25519\" zip C:/windows/path.txt')).toEqual([]);
    expect(findMachineLocalPaths('see https://github.com/mirshahreza/AppEndO-Release')).toEqual([]);
    expect(findMachineLocalPaths('screen.getByRole("link", { name: /Users/i })')).toEqual([]);

    const root = tempDir();
    writeRel(root, 'source/scripts/build-report.ts', 'const outPath = \"C:\\\\Users\\\\Mohsen\\\\report.json\";\n');
    writeRel(root, 'source/tools/olap-bridge/obj/project.assets.json', '{"path":"C:\\\\Users\\\\Mohsen\\\\.nuget"}\n');
    writeRel(root, 'source/src/generated/client/internal/class.ts', 'output = \"C:/Workspace/Projects/AppEndO/src/generated/client\"\n');
    writeRel(root, 'source/scripts/_debug-check-boot.mjs', 'console.log("scratch");\n');
    writeRel(root, 'source/tmp-logo-probe-logo.png', 'not-a-png');
    writeRel(root, 'source/runtime/designer/drafts/general/component.json', '{}\n');
    writeRel(root, 'source/runtime/designer/preview-logs/preview.json', '{}\n');
    writeRel(root, 'source/scripts/schema/schema-ownership-closeout.md', 'QA login password P#ssC0de\n');
    writeRel(root, 'source/src/keep.ts', 'export const placeholder = "/home/deploy/.ssh/id_ed25519";\n');

    const reasons = collectPublicSnapshotViolations(root).map((hit) => `${hit.relPath} :: ${hit.reason}`);
    expect(reasons.some((line) => line.includes('build-report.ts') && line.includes('machine-local path'))).toBe(true);
    expect(reasons.some((line) => line.includes('olap-bridge/obj/') && line.includes('build output directory'))).toBe(true);
    expect(reasons.some((line) => line.includes('generated/client') && line.includes('machine-local path'))).toBe(true);
    expect(reasons.some((line) => line.includes('_debug-check-boot.mjs') && line.includes('scratch or debug file'))).toBe(true);
    expect(reasons.some((line) => line.includes('tmp-logo-probe-logo.png') && line.includes('scratch or debug file'))).toBe(true);
    expect(reasons.some((line) => line.includes('runtime/designer/drafts') && line.includes('excluded runtime path'))).toBe(true);
    expect(reasons.some((line) => line.includes('preview-logs') && line.includes('excluded runtime path'))).toBe(true);
    expect(reasons.some((line) => line.includes('schema-ownership-closeout.md') && line.includes('documented operator password'))).toBe(true);
    expect(reasons.some((line) => line.includes('src/keep.ts'))).toBe(false);
    expect(isBuildOutputRel('source/tools/olap-bridge/obj/project.assets.json')).toBe(true);
    expect(isScratchExportRel('scripts/seed-workflow-machines/content-boob-censor.ts')).toBe(true);
    expect(isScratchExportRel('scripts/seed-workflow-machines/unpublished-ass-gate.ts')).toBe(true);
    expect(isScratchExportRel('scripts/seed-example-workflows.ts')).toBe(false);
  });

  it('rewrites documented passwords', () => {
    expect(findDocumentedOperatorPasswords('use P#ssC0de or MyP#ssC0de')).toEqual(['MyP#ssC0de', 'P#ssC0de']);
    expect(scrubDocumentedOperatorPasswords('identifier=admin + `P#ssC0de`. Also MyP#ssC0de.')).toBe(
      'identifier=admin + `<your-admin-password>`. Also <your-admin-password>.',
    );
  });

  it('ignores minified bundle noise and still flags real machine paths', () => {
    const noise = 'a?e:/^x/.test(t){c:"\\\\n"}r:/\\d+/g r:/\\\\d+/g t:\\\\';
    expect(findMachineLocalPaths(noise)).toEqual([]);
    expect(findMachineLocalPaths(noise, 'bundle')).toEqual([]);
    expect(findMachineLocalPaths('{r:/ab/g,c:"\\\\n"}', 'bundle')).toEqual([]);

    expect(findMachineLocalPaths('C:\\\\Users\\\\Mohsen\\\\x')).toEqual(['C:\\\\Users\\\\Mohsen\\\\x']);
    expect(findMachineLocalPaths('C:\\Users\\Mohsen\\x')).toEqual(['C:\\Users\\Mohsen\\x']);
    expect(findMachineLocalPaths('C:/Workspace/Projects/AppEndO')).toEqual(['C:/Workspace/Projects/AppEndO']);
    expect(findMachineLocalPaths('/home/ali/x')).toEqual(['/home/ali']);
    expect(findMachineLocalPaths('D:\\Logs\\app\\out.txt')).toEqual(['D:\\Logs\\app\\out.txt']);
    expect(findMachineLocalPaths('C:\\Documents and Settings\\Ada\\Desktop')).toEqual([
      'C:\\Documents and Settings\\Ada\\Desktop',
    ]);

    expect(findMachineLocalPaths('C:\\\\Users\\\\Mohsen\\\\x', 'bundle')).toEqual(['C:\\\\Users\\\\Mohsen\\\\x']);
    expect(findMachineLocalPaths('C:/Workspace/Projects/AppEndO', 'bundle')).toEqual([
      'C:/Workspace/Projects/AppEndO',
    ]);
    expect(findMachineLocalPaths('/home/ali/x', 'bundle')).toEqual(['/home/ali/']);
    expect(findMachineLocalPaths('D:\\Logs\\app\\out.txt', 'bundle')).toEqual([]);
    expect(findMachineLocalPaths('C:\\Documents and Settings\\Ada\\Desktop', 'bundle')).toEqual([
      'C:\\Documents and Settings\\Ada\\Desktop',
    ]);
    expect(findMachineLocalPaths('/home/deploy/app/id', 'bundle')).toEqual([]);

    const root = tempDir();
    writeRel(root, 'dist/assets/catalog-abc.js', `${noise}\n`);
    writeRel(root, 'dist/assets/d3-scale-abc.js', 'keep C:\\\\Users\\\\Mohsen\\\\x\n');
    writeRel(root, 'dist/assets/designerDatePickerConfig-abc.js', '{c:"\\\\n"}r:/\\\\d+/g\n');
    writeRel(root, 'dist/assets/html-abc.js', 'a?e:/^x/.test(t)\n');
    writeRel(root, 'dist/server.cjs', 'start D:\\\\Logs\\\\app\\\\out.txt\n');
    writeRel(root, 'dist/server.cjs.map', '{"sources":["/home/ali/src/index.ts"]}\n');
    writeRel(root, 'source/scripts/build-note.ts', 'const outPath = "D:\\\\Logs\\\\app\\\\out.txt";\n');

    expect(isMinifiedBundleOutputRel('dist/assets/catalog-abc.js')).toBe(true);
    expect(isMinifiedBundleOutputRel('dist/server.cjs')).toBe(true);
    expect(isPublicSnapshotSourcemap('dist/server.cjs.map')).toBe(true);
    expect(isPublicSnapshotSourcemap('dist/assets/catalog-abc.js')).toBe(false);
    expect(isMinifiedBundleOutputRel('source/scripts/build-note.ts')).toBe(false);

    const reasons = collectPublicSnapshotViolations(root).map((hit) => `${hit.relPath} :: ${hit.reason}`);
    expect(reasons.some((line) => line.includes('catalog-abc.js'))).toBe(false);
    expect(reasons.some((line) => line.includes('designerDatePickerConfig-abc.js'))).toBe(false);
    expect(reasons.some((line) => line.includes('html-abc.js'))).toBe(false);
    expect(reasons.some((line) => line.includes('d3-scale-abc.js') && line.includes('machine-local path'))).toBe(true);
    expect(reasons.some((line) => line.startsWith('dist/server.cjs ::') && line.includes('machine-local path'))).toBe(false);
    expect(reasons.some((line) => line.includes('server.cjs.map') && line.includes('machine-local path'))).toBe(true);
    expect(reasons.some((line) => line.includes('build-note.ts') && line.includes('machine-local path'))).toBe(true);
  });

  it('omits sourcemaps when copying a public dist tree', () => {
    const src = tempDir();
    const dest = tempDir();
    writeRel(src, 'server.cjs', 'ok\n');
    writeRel(src, 'server.cjs.map', '{"sources":["C:\\\\Users\\\\Mohsen\\\\src\\\\index.ts"]}\n');
    writeRel(src, 'assets/catalog-abc.js', 'a?e:/^x/.test(t){c:"\\\\n"}\n');
    writeRel(src, 'assets/catalog-abc.js.map', '{"file":"catalog-abc.js"}\n');
    copyPublicReleaseDist(src, path.join(dest, 'dist'));
    expect(fs.existsSync(path.join(dest, 'dist/server.cjs'))).toBe(true);
    expect(fs.existsSync(path.join(dest, 'dist/assets/catalog-abc.js'))).toBe(true);
    expect(fs.existsSync(path.join(dest, 'dist/server.cjs.map'))).toBe(false);
    expect(fs.existsSync(path.join(dest, 'dist/assets/catalog-abc.js.map'))).toBe(false);
    expect(collectPublicSnapshotViolations(dest)).toEqual([]);
  });

  it('flags a dist sourcemap that is too large to scan', () => {
    const root = tempDir();
    const abs = path.join(root, 'dist', 'server.cjs.map');
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, Buffer.alloc(8 * 1024 * 1024 + 32, 0x61));
    const reasons = collectPublicSnapshotViolations(root).map((hit) => `${hit.relPath} :: ${hit.reason}`);
    expect(reasons).toEqual(['dist/server.cjs.map :: unscanned sourcemap']);
  });

  it('keeps the checked-in env example free of machine-local paths', () => {
    const text = fs.readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
    expect(text).not.toMatch(/Workspace[\\/]+Projects/i);
    expect(text).not.toMatch(/(?:^|[^A-Za-z])[A-Za-z]:[\\/]/);
    expect(text).not.toMatch(/private-vertical/i);
    expect(text).toContain('./secrets/firebase-adminsdk.json');
  });
});

describe('AppEndO-Release git identity', () => {
  it('commits in a clone with the noreply address, overridable by env', () => {
    expect(resolveAppEndOReleaseGitIdentity({}).email).toBe(DEFAULT_APPENDO_RELEASE_GIT_EMAIL);

    const dir = tempDir();
    const baseEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    delete baseEnv.APPENDO_RELEASE_GIT_NAME;
    delete baseEnv.APPENDO_RELEASE_GIT_EMAIL;
    const run = (args: string[], env: NodeJS.ProcessEnv) => {
      const result = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env });
      if (result.status !== 0) {
        throw new Error(result.stderr || result.stdout || `git ${args.join(' ')} failed`);
      }
      return result.stdout.trim();
    };

    run(['init'], baseEnv);
    fs.writeFileSync(path.join(dir, 'README.md'), 'public\n', 'utf8');
    run(['add', 'README.md'], baseEnv);
    run(['commit', '-m', 'AppEndO public release v0.0.0'], appendoReleaseGitEnv(baseEnv));
    expect(run(['log', '-1', '--format=%ae'], baseEnv)).toBe(DEFAULT_APPENDO_RELEASE_GIT_EMAIL);
    expect(run(['log', '-1', '--format=%ce'], baseEnv)).toBe(DEFAULT_APPENDO_RELEASE_GIT_EMAIL);
    expect(run(['log', '-1', '--format=%an'], baseEnv)).toBe('mirshahreza');

    fs.writeFileSync(path.join(dir, 'README.md'), 'public-2\n', 'utf8');
    run(['add', 'README.md'], baseEnv);
    const custom = appendoReleaseGitEnv({
      ...baseEnv,
      APPENDO_RELEASE_GIT_NAME: 'Release Bot',
      APPENDO_RELEASE_GIT_EMAIL: 'release-bot@users.noreply.github.com',
    });
    run(['commit', '-m', 'second'], custom);
    expect(run(['log', '-1', '--format=%ae'], baseEnv)).toBe('release-bot@users.noreply.github.com');
    expect(run(['log', '-1', '--format=%an'], baseEnv)).toBe('Release Bot');
  });
});
