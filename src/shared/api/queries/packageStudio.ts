import type { PackageFunctionExportRequest } from '../contracts/package/functionExport';
import type {
  PackageBundleDownloadPlan,
  PackageImportPreview,
  PackageInstallPreview,
  PackageInstallPreviewRequest,
} from '../contracts/package/artifactPreview';
import { ApiError, apiRequest } from '../client';

const INSTALL_PREVIEW_RETRY_DELAYS_MS = [0, 350, 700, 1_200, 1_800, 2_500, 3_500];

function isRetriableInstallPreviewError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 404 || error.status === 503 || error.status === 0;
  }
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (message.includes('http 404') || message.includes('http 503')) return true;
    if (message.includes('network request failed')) return true;
  }
  return false;
}

async function delayMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => resolve(), ms);
    if (!signal) return;
    if (signal.aborted) {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
      return;
    }
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
      },
      { once: true },
    );
  });
}

async function fetchPackageInstallPreviewOnce(
  request: PackageInstallPreviewRequest,
  signal?: AbortSignal,
): Promise<PackageInstallPreview> {
  const { data, response } = await apiRequest<{ success?: boolean; preview?: PackageInstallPreview; error?: string }>(
    '/api/package/install/preview',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    },
  );

  if (!response.ok || !data.success || !data.preview) {
    throw new Error(data.error || `Install preview failed (HTTP ${response.status}).`);
  }

  return data.preview;
}

async function previewPackageFunctionExport(
  payload: PackageFunctionExportRequest,
): Promise<{
  preview: {
    packageId: string;
    version: string;
    functionCount: number;
    apis: Array<{
      id: string;
      method: string;
      path: string;
      entry: string;
      metaEntry: string;
      auth: 'public' | 'authenticated' | 'admin';
    }>;
    warnings: string[];
  };
  manifest: Record<string, unknown>;
}> {
  const response = await fetch('/api/package/export/functions/preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json?.success) {
    const details = Array.isArray(json?.details) ? json.details.join(' ') : '';
    throw new Error(json?.error || details || `Export preview failed (HTTP ${response.status}).`);
  }

  return {
    preview: json.preview,
    manifest: json.manifest,
  };
}

async function downloadPackageFunctionExport(
  payload: PackageFunctionExportRequest,
): Promise<{ blob: Blob; fileName: string }> {
  const response = await fetch('/api/package/export/functions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let message = `Export download failed (HTTP ${response.status}).`;
    try {
      const json = await response.json();
      if (json?.error) {
        message = String(json.error);
      }
      if (Array.isArray(json?.details) && json.details.length > 0) {
        message = `${message} ${json.details.join(' ')}`;
      }
    } catch {
      // Keep generic message when body is not JSON.
    }
    throw new Error(message);
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const fileName = match?.[1] || `${payload.packageId}-${payload.version || '0.1.0'}.zip`;
  const blob = await response.blob();
  return { blob, fileName };
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function previewPackageZipImport(
  file: File,
  options?: {
    targetDataSource?: string;
    overridePolicy?: PackageInstallPreviewRequest['overridePolicy'];
  },
): Promise<PackageImportPreview> {
  const body = new FormData();
  body.append('file', file);
  if (options?.targetDataSource) {
    body.append('targetDataSource', options.targetDataSource);
  }
  if (options?.overridePolicy) {
    body.append('overridePolicy', JSON.stringify(options.overridePolicy));
  }

  const { data, response } = await apiRequest<{ success?: boolean; preview?: PackageImportPreview; error?: string }>(
    '/api/package/import/preview',
    { method: 'POST', body },
  );

  if (!response.ok || !data.success || !data.preview) {
    throw new Error(data.error || `Import preview failed (HTTP ${response.status}).`);
  }

  return data.preview;
}

export async function previewPackageInstall(
  request: PackageInstallPreviewRequest,
  options?: { signal?: AbortSignal },
): Promise<PackageInstallPreview> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt < INSTALL_PREVIEW_RETRY_DELAYS_MS.length; attempt += 1) {
    await delayMs(INSTALL_PREVIEW_RETRY_DELAYS_MS[attempt], options?.signal);
    try {
      return await fetchPackageInstallPreviewOnce(request, options?.signal);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      lastError = error;
      if (options?.signal?.aborted) {
        throw error;
      }
      const isLast = attempt === INSTALL_PREVIEW_RETRY_DELAYS_MS.length - 1;
      if (!isRetriableInstallPreviewError(err) || isLast) {
        throw error;
      }
    }
  }
  throw lastError ?? new Error('Install preview failed.');
}

async function fetchPackageBundleDownloadPlan(input: {
  packageId?: string;
  packageVersion?: string;
}): Promise<PackageBundleDownloadPlan> {
  const { data, response } = await apiRequest<{ success?: boolean; plan?: PackageBundleDownloadPlan; error?: string }>(
    '/api/package/bundle/download-plan',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    },
  );

  if (!response.ok || !data.success || !data.plan) {
    throw new Error(data.error || `Bundle download plan failed (HTTP ${response.status}).`);
  }

  return data.plan;
}

async function downloadArtifactFromUrl(downloadUrl: string, fileName: string): Promise<void> {
  const response = await fetch(downloadUrl, { credentials: 'include' });
  if (!response.ok) {
    throw new Error(`Download failed for ${fileName} (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  triggerBrowserDownload(blob, fileName);
}

async function triggerPackageBundleDownload(input: {
  packageId?: string;
  packageVersion?: string;
}): Promise<string[]> {
  const plan = await fetchPackageBundleDownloadPlan(input);
  const downloaded: string[] = [];
  for (const item of plan.items) {
    await downloadArtifactFromUrl(item.downloadUrl, item.fileName);
    downloaded.push(item.fileName);
  }
  return downloaded;
}
