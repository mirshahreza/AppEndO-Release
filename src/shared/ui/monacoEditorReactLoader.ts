import { MONACO_VS_PATH } from './monacoAssets';

const MONACO_LOAD_RETRY_DELAYS_MS = [0, 400, 800, 1_600, 3_200, 5_000] as const;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });

export const isTransientMonacoEditorLoadError = (error: unknown): boolean => {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    message.includes('failed to fetch')
    || message.includes('dynamically imported module')
    || message.includes('loading chunk')
    || message.includes('outdated optimize dep')
    || message.includes("reading 'usestate'")
    || message.includes('invalid hook call')
  );
};

/**
 * The only way to load the editor: it points the loader at our own files first.
 * Retry while Vite re-optimizes deps or the dev proxy is catching up after a server rebuild.
 */
export const loadMonacoEditorReactModule = async (): Promise<
  typeof import('@monaco-editor/react')
> => {
  let lastError: unknown;
  for (const delayMs of MONACO_LOAD_RETRY_DELAYS_MS) {
    if (delayMs > 0) {
      await sleep(delayMs);
    }
    try {
      const module = await import('@monaco-editor/react');
      module.loader.config({ paths: { vs: MONACO_VS_PATH } });
      return module;
    } catch (error) {
      lastError = error;
      if (!isTransientMonacoEditorLoadError(error)) {
        throw error;
      }
    }
  }
  if (lastError instanceof Error) {
    throw lastError;
  }
  throw new Error('Monaco editor module failed to load.');
};