import fs from 'node:fs';
import path from 'node:path';

/**
 * Which packages the running product is made of: from the release archive (`appendo-artifact.json`)
 * or, in `appendo dev <product>`, from `products/<APPENDO_PRODUCT>.product.json`.
 * Null when neither is set: a plain dev checkout keeps every package (as before).
 */
export function activeProductPackages(cwd: string = process.cwd(), env: NodeJS.ProcessEnv = process.env): string[] | null {
  const read = (file: string): { packages?: unknown } | null => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as { packages?: unknown };
    } catch {
      return null;
    }
  };
  const ids = (value: unknown): string[] | null => (Array.isArray(value)
    ? value.map((v) => (typeof v === 'string' ? v : (v as { id?: unknown })?.id)).filter((v): v is string => typeof v === 'string')
    : null);
  const artifact = read(path.join(cwd, 'appendo-artifact.json'));
  if (artifact) return ids(artifact.packages);
  const product = env.APPENDO_PRODUCT?.trim();
  if (!product || !/^[a-z][a-z0-9-]*$/.test(product)) return null;
  const file = read(path.join(cwd, 'products', `${product}.product.json`));
  return file ? ids(file.packages) : null;
}

/** Keep only the modules whose id is in the product's package list (all when the list is null). */
export function composeByPackages<T extends { id: string }>(modules: readonly T[], packages: readonly string[] | null): T[] {
  return packages ? modules.filter((m) => packages.includes(m.id)) : [...modules];
}
