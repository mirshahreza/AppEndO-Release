import {
  validateNavigationManifest,
  type NavigationManifest,
} from '../../../shared/api/contracts/platform/navigation';

export function serializeNavigationManifest(manifest: NavigationManifest): string {
  return JSON.stringify(manifest, null, 2);
}

/** `code` picks the translated text; `error` holds the English detail. */
export type NavigationManifestJsonFailure = {
  ok: false;
  code: 'empty' | 'syntax' | 'invalid' | 'idChanged';
  error: string;
};

type NavigationManifestJsonParseResult =
  | { ok: true; manifest: NavigationManifest }
  | NavigationManifestJsonFailure;

export function parseNavigationManifestJson(
  text: string,
  expectedId?: string | null,
): NavigationManifestJsonParseResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, code: 'empty', error: 'Navigation manifest JSON cannot be empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, code: 'syntax', error: 'Invalid JSON syntax.' };
  }

  const validation = validateNavigationManifest(parsed);
  if (!validation.valid) {
    return { ok: false, code: 'invalid', error: validation.errors.join('\n') };
  }

  const normalizedId = expectedId?.trim();
  if (normalizedId && validation.manifest.id !== normalizedId) {
    return {
      ok: false,
      code: 'idChanged',
      error: `Manifest id must remain "${normalizedId}".`,
    };
  }

  return { ok: true, manifest: validation.manifest };
}
