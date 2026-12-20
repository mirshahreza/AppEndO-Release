import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { packPackageUiPage } from './pack';

export type PackageZipUiPage = {
  pageKey: string;
  title?: string;
  entry: string;
  route?: string;
};

export type AppEndOPackageManifest = {
  id: string;
  name: string;
  version: string;
  requiredAppVersion: string;
  description?: string;
  uiPages?: PackageZipUiPage[];
  serverEntry?: string;
  designerDir?: string;
  migrationsDir?: string;
};

function readManifest(packageRoot: string): AppEndOPackageManifest {
  const file = path.join(packageRoot, 'appendo.package.json');
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as AppEndOPackageManifest;
  if (!parsed.id || !parsed.version || !parsed.requiredAppVersion) {
    throw new Error(`${file} must set id, version, and requiredAppVersion.`);
  }
  return parsed;
}

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

function pageBundleName(pageKey: string): string {
  return `ui/pages/${pageKey.replace(/-/g, '_')}.bundle.js`;
}

export async function packPackageZip(packageRoot: string, outfile: string): Promise<{ outfile: string; manifest: Record<string, unknown> }> {
  const root = path.resolve(packageRoot);
  const manifest = readManifest(root);
  const zip = new AdmZip();
  const pages: Array<{ pageKey: string; title: string; entry: string }> = [];

  for (const page of manifest.uiPages ?? []) {
    const entryPath = path.join(root, page.entry);
    const packed = await packPackageUiPage({ entryPath, repoRoot: root });
    const zipPath = pageBundleName(page.pageKey);
    zip.addFile(zipPath, Buffer.from(packed.wrapped, 'utf8'));
    pages.push({ pageKey: page.pageKey, title: page.title ?? page.pageKey, entry: zipPath });
  }

  const dbObjects: Array<{ objectType: string; objectName: string; installScript: string }> = [];
  if (manifest.migrationsDir) {
    const migrationsRoot = path.join(root, manifest.migrationsDir);
    for (const file of listFiles(migrationsRoot)) {
      if (!file.endsWith('.sql')) continue;
      const rel = path.relative(root, file).split(path.sep).join('/');
      zip.addFile(rel, fs.readFileSync(file));
      if (rel.includes('/install/')) {
        dbObjects.push({
          objectType: 'table',
          objectName: path.basename(file).replace(/\.sqlserver\.sql$|\.sql$/i, ''),
          installScript: rel,
        });
      }
    }
  }

  if (manifest.designerDir) {
    const designerRoot = path.join(root, manifest.designerDir);
    for (const file of listFiles(designerRoot)) {
      if (!file.endsWith('.json')) continue;
      const rel = path.relative(root, file).split(path.sep).join('/');
      zip.addFile(rel, fs.readFileSync(file));
    }
  }

  if (manifest.serverEntry) {
    const serverPath = path.join(root, manifest.serverEntry);
    const rel = manifest.serverEntry.split(path.sep).join('/');
    zip.addFile(rel, fs.readFileSync(serverPath));
  }

  const packageManifest = {
    $schemaVersion: '1.1',
    kind: pages.length > 0 ? 'vertical-app' : 'extension',
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description ?? manifest.name,
    requiredAppVersion: manifest.requiredAppVersion,
    dependencies: [],
    capabilities: {
      pages,
      apis: [],
      db_objects: dbObjects,
    },
  };
  zip.addFile('package.json', Buffer.from(`${JSON.stringify(packageManifest, null, 2)}\n`, 'utf8'));

  const target = path.resolve(outfile);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  zip.writeZip(target);
  return { outfile: target, manifest: packageManifest };
}
