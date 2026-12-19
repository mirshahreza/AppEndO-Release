import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDeployMarkdown } from './renderDeployBootstrapDocs';
import type { ReleaseCutServerDeployTargetId } from './releaseCutServerDeployTargets';

function releaseCutTemplatesDir(): string {
  const fromModule = path.join(path.dirname(fileURLToPath(import.meta.url)), 'templates');
  if (fs.existsSync(path.join(fromModule, 'deploy.target.example.oss.json'))) return fromModule;
  const fromCwd = path.join(process.cwd(), 'scripts', 'release-cut', 'templates');
  if (fs.existsSync(path.join(fromCwd, 'deploy.target.example.oss.json'))) return fromCwd;
  throw new Error(
    `Deploy target templates were not found. Looked in ${fromModule} and ${fromCwd}.`,
  );
}

const BUNDLED_PACKAGES_BY_TARGET: Record<ReleaseCutServerDeployTargetId, string[]> = {
  oss: [],
  'private-vertical': ['private-vertical'],
};

function materializeVerticalProductServerDeployScript(stagingDir: string): void {
  const src = path.join(releaseCutTemplatesDir(), 'server-deploy', 'deploy-release.sh');
  if (!fs.existsSync(src)) {
    throw new Error(`Missing private-vertical deploy script template: ${src}`);
  }
  const destDir = path.join(stagingDir, 'scripts', 'server-deploy');
  const dest = path.join(destDir, 'deploy-release.sh');
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(src, dest);
  const readyCheck = path.join(path.dirname(src), 'assert-ready-body.mjs');
  if (fs.existsSync(readyCheck)) {
    fs.copyFileSync(readyCheck, path.join(destDir, 'assert-ready-body.mjs'));
  }
  for (const name of ['private-vertical-slot-switch.sh', 'private-vertical-app-a.service', 'private-vertical-app-b.service']) {
    const extra = path.join(path.dirname(src), name);
    if (fs.existsSync(extra)) fs.copyFileSync(extra, path.join(destDir, name));
  }
  try {
    fs.chmodSync(dest, 0o755);
  } catch {
    // Windows export host may not support chmod; server copy sets +x.
  }
}

function materializeVerticalProductGithubDeployWorkflow(stagingDir: string): void {
  const src = path.join(releaseCutTemplatesDir(), 'github-workflows', 'deploy-on-push.yaml');
  if (!fs.existsSync(src)) {
    throw new Error(`Missing deploy workflow template: ${src}`);
  }
  const dest = path.join(stagingDir, '.github', 'workflows', 'deploy-on-push.yaml');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

/** Production deploy workflow lives only on **AppEndO-private-vertical-Built**. */
export function materializeVerticalProductBuiltDeployArtifacts(stagingDir: string): void {
  materializeVerticalProductServerDeployScript(stagingDir);
  materializeVerticalProductGithubDeployWorkflow(stagingDir);
}

/** Ship example + operator notes on each export into the publish clone. */
export function materializeDeployTargetArtifacts(
  stagingDir: string,
  targetId: ReleaseCutServerDeployTargetId,
): void {
  const template =
    targetId === 'oss' ? 'deploy.target.example.oss.json' : 'deploy.target.example.private-vertical.json';
  const templatePath = path.join(releaseCutTemplatesDir(), template);
  fs.copyFileSync(templatePath, path.join(stagingDir, 'deploy.target.example.json'));
  const label = targetId === 'oss' ? 'AppEndO-Release' : 'AppEndO-private-vertical';
  fs.writeFileSync(
    path.join(stagingDir, 'DEPLOY.md'),
    renderDeployMarkdown(label, BUNDLED_PACKAGES_BY_TARGET[targetId]),
    'utf8',
  );
  if (targetId === 'private-vertical') {
    materializeVerticalProductServerDeployScript(stagingDir);
  }
}

export const PUBLISH_CLONE_PRESERVE_ON_PUSH = ['deploy.target.local.json'] as const;