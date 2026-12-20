import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPostInstallHookDocs } from './renderDeployBootstrapDocs';
import { postInstallHookForBundledPackages } from './releaseCutPackageDeployLines';

const TEMPLATE_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'templates',
  'AppEndO-private-vertical-README.md',
);

export function renderInternalDeployReadme(
  platformVersion: string,
  verticalProductVersion: string,
  bundledPackageIds: string[],
): string {
  const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  return template
    .replaceAll('{{PLATFORM_VERSION}}', platformVersion)
    .replaceAll('{{VERTICAL_PRODUCT_VERSION}}', verticalProductVersion)
    .replaceAll('{{BUNDLED_PACKAGES}}', bundledPackageIds.map((id) => `\`${id}\``).join(', '))
    .replaceAll(
      '{{POST_INSTALL_DOCS}}',
      renderPostInstallHookDocs(postInstallHookForBundledPackages(bundledPackageIds)),
    );
}
