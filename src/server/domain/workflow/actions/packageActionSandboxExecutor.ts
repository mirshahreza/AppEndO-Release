import fs from 'fs';
import { runInIsolate } from '../../../../core/api/isolate/isolatePool';
import { transpileSandboxSource } from '../../../services/package-runtime/sandboxTranspile';
import {
  PACKAGE_ISOLATE_MEMORY_MB,
  PACKAGE_MODULE_SOURCE,
  wrapPackageEntry,
} from '../../../services/package-runtime/packageIsolate';
import type { ActionExecutionResult, ActionExecutor, ActionExecutorContext } from './types';
import type { JsonValue } from '../awm/types';

const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 60_000;

/** Plain JavaScript run inside the isolate before the action script: `module` / `exports` and the action's output slot. */
const PACKAGE_ACTION_PRELUDE = String.raw`
(() => {
  const isolate = globalThis.__isolate;
  delete globalThis.__isolate;
  const data = isolate.data;

  let output = null;
  ${PACKAGE_MODULE_SOURCE}

  Object.assign(globalThis, { config: data.config, input: data.input });
  Object.defineProperty(globalThis, '__setPackageActionOutput', {
    value: (value) => { output = value === undefined ? null : value; },
  });
  Object.defineProperty(globalThis, '__isolateOutput', {
    value: () => isolate.encode(output),
  });
})();
`;

/**
 * p-99/WFT-1 — the ONE native executor shared by every package-contributed workflow Action.
 * A package never gets its code `require()`d into the trusted server process (the same boundary
 * package API handlers and install hooks keep): the script is read from the package's
 * already-extracted runtime file, transpiled, and run on the isolate engine
 * (`src/core/api/isolate/`, QuickJS in WebAssembly, fresh context per run) with the action's
 * CPU-time budget. The package's default export — `async (ctx: {config, input}) => output` —
 * receives only plain JSON config/input: no host capabilities at all (no database, no engine
 * access, no `require`), since a V1 workflow Action's honest scope is pure data transforms.
 *
 * `context.cancellationSignal` is not wired into the run: `executionTimeoutMs` is the sole bound.
 * This is a documented V1 scope boundary, not a silent gap.
 */
export function createPackageWorkflowActionExecutor(
  packageId: string,
  scriptRuntimePath: string,
  executionTimeoutMs: number,
): ActionExecutor {
  return {
    async execute(_context: ActionExecutorContext, config: JsonValue, input: JsonValue): Promise<ActionExecutionResult> {
      let source: string;
      try {
        source = fs.readFileSync(scriptRuntimePath, 'utf8');
      } catch {
        return {
          status: 'FAILED',
          errorCode: 'WF_PACKAGE_ACTION_SCRIPT_MISSING',
          errorClass: 'RUNTIME',
          safeMessage: `Package "${packageId}"'s workflow action script is missing from the runtime.`,
        };
      }

      let compiledCode: string;
      try {
        compiledCode = await transpileSandboxSource(source, scriptRuntimePath);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Invalid workflow action script.';
        return { status: 'FAILED', errorCode: 'WF_PACKAGE_ACTION_COMPILE_ERROR', errorClass: 'RUNTIME', safeMessage: message };
      }

      const timeoutMs = Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, executionTimeoutMs));
      try {
        const result = await runInIsolate({
          label: 'Package workflow action',
          prelude: PACKAGE_ACTION_PRELUDE,
          code: wrapPackageEntry(compiledCode, {
            kind: 'Package workflow action',
            callArgs: '{ config, input }',
            onResult: '__setPackageActionOutput',
          }),
          filename: `package-workflow-action-${packageId}.js`,
          data: { config, input },
          timeoutMs,
          memoryLimitMb: PACKAGE_ISOLATE_MEMORY_MB,
        });
        if (!result.ok) {
          return { status: 'FAILED', errorCode: 'WF_PACKAGE_ACTION_RUNTIME_ERROR', errorClass: 'RUNTIME', safeMessage: result.error };
        }
        if (result.stalled) {
          return {
            status: 'FAILED',
            errorCode: 'WF_PACKAGE_ACTION_RUNTIME_ERROR',
            errorClass: 'RUNTIME',
            safeMessage: 'Package workflow action never finished: it awaited something that can never complete.',
          };
        }
        return { status: 'SUCCEEDED', output: (result.output ?? null) as JsonValue };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return { status: 'FAILED', errorCode: 'WF_PACKAGE_ACTION_RUNTIME_ERROR', errorClass: 'RUNTIME', safeMessage: message };
      }
    },
  };
}
