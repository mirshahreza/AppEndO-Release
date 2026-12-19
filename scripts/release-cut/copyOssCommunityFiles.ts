import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFileEnsured } from './artifacts';

const RELEASE_CUT_DIR = path.dirname(fileURLToPath(import.meta.url));
const OSS_PUBLIC_DIR = path.join(RELEASE_CUT_DIR, 'templates', 'oss-public');

const OSS_COMMUNITY_ROOT_FILES = [
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CODE_OF_CONDUCT.md',
  'CHANGELOG.md',
] as const;

const OSS_COMMUNITY_GITHUB_PATHS = [
  '.github/ISSUE_TEMPLATE/bug_report.yml',
  '.github/ISSUE_TEMPLATE/feature_request.yml',
  '.github/ISSUE_TEMPLATE/security_report.yml',
  '.github/ISSUE_TEMPLATE/conduct_report.yml',
  '.github/ISSUE_TEMPLATE/config.yml',
  '.github/PULL_REQUEST_TEMPLATE.md',
] as const;

function resolveOssPublicFile(rel: string, repoRoot: string): string {
  const stripped = rel.replace(/^\.github\//, '');
  const fromTemplate = path.join(OSS_PUBLIC_DIR, stripped);
  if (fs.existsSync(fromTemplate)) {
    return fromTemplate;
  }
  const fromBasename = path.join(OSS_PUBLIC_DIR, path.basename(rel));
  if (fs.existsSync(fromBasename)) {
    return fromBasename;
  }
  return path.join(repoRoot, rel);
}

/** Copy community / governance files to the public release staging root (OSS-scrubbed templates first). */
export function copyOssCommunityFiles(repoRoot: string, stagingDir: string): void {
  for (const rel of OSS_COMMUNITY_ROOT_FILES) {
    const src = resolveOssPublicFile(rel, repoRoot);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing ${rel} — required for public OSS release staging`);
    }
    copyFileEnsured(src, path.join(stagingDir, rel));
  }

  for (const rel of OSS_COMMUNITY_GITHUB_PATHS) {
    const src = resolveOssPublicFile(rel, repoRoot);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing ${rel} — required for public OSS release staging`);
    }
    const dest = path.join(stagingDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    copyFileEnsured(src, dest);
  }

  const licenseFaq = path.join(OSS_PUBLIC_DIR, 'LICENSE-FAQ.md');
  if (fs.existsSync(licenseFaq)) {
    const dest = path.join(stagingDir, 'source', 'docs', 'LICENSE-FAQ.md');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    copyFileEnsured(licenseFaq, dest);
  }

  copyOssShowcaseFiles(stagingDir);

  const license = path.join(repoRoot, 'LICENSE');
  if (fs.existsSync(license)) {
    copyFileEnsured(license, path.join(stagingDir, 'LICENSE'));
  }
}

const OSS_SHOWCASE_ROOT_FILES = ['Dockerfile', 'docker-compose.yml', '.dockerignore'] as const;

/**
 * Landing page, placeholder images, and evaluation Docker files for the
 * AppEndO-Release root (`docs/`, `Dockerfile`). The private monorepo `docs/`
 * tree is not the Pages source.
 */
function copyOssShowcaseFiles(stagingDir: string): void {
  const docsSrc = path.join(OSS_PUBLIC_DIR, 'docs');
  if (!fs.existsSync(path.join(docsSrc, 'index.html'))) {
    throw new Error('Missing oss-public/docs/index.html — required for the public landing page');
  }
  fs.cpSync(docsSrc, path.join(stagingDir, 'docs'), { recursive: true });

  const dockerSrc = path.join(OSS_PUBLIC_DIR, 'docker');
  if (!fs.existsSync(path.join(dockerSrc, 'entrypoint.sh'))) {
    throw new Error('Missing oss-public/docker/entrypoint.sh — required for the evaluation image');
  }
  fs.cpSync(dockerSrc, path.join(stagingDir, 'docker'), { recursive: true });

  for (const name of OSS_SHOWCASE_ROOT_FILES) {
    const src = path.join(OSS_PUBLIC_DIR, name);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing oss-public/${name} — required for the public snapshot`);
    }
    copyFileEnsured(src, path.join(stagingDir, name));
  }
}