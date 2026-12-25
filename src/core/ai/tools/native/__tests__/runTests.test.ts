import fs from 'node:fs';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createPhase1ToolRegistry } from '../../ToolRegistry';
import { getAiCapabilityPack } from '../../../../../shared/api/contracts/ai/capabilityPacks';
import { registerBuiltinCapabilityPacks } from '../../../../../server/services/ai/mcp/builtin';
import {
  RUN_TESTS_TOOL_NAME,
  executeRunTests,
  runTestsTool,
} from '../runTests';

type Run = { file: string; args: string[] };
const passed = { exitCode: 0, stdout: 'Tests  3 passed', stderr: '', timedOut: false };
const runMock = vi.hoisted(() => vi.fn());
vi.mock('../sandboxProcess', () => ({
  restrictedVitestArgs: () => ['--restricted'],
  runSandboxProcess: ({ file, args }: { file: string; args: (home: string) => string[] }) => runMock({ file, args: args('/home') }),
}));
const lastRun = () => runMock.mock.calls[0]![0] as Run;

const fsMocks = vi.hoisted(() => {
  // While the server modules load, no packages folder: this is not a deploy copy.
  const existsSync = vi.fn((target?: unknown) => !/[\\/]packages$/.test(String(target)));
  const readFileSync = vi.fn((target: unknown) => (
    String(target).replace(/\\/g, '/').endsWith('node_modules/vitest/package.json')
      ? JSON.stringify({ bin: { vitest: './vitest.mjs' } })
      : JSON.stringify({ scripts: { 'test:critical': 'vitest run src/a/__tests__/a.test.ts src/b/__tests__/b.test.ts' } })
  ));
  return { existsSync, readFileSync };
});

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return { ...actual, ...fsMocks, default: { ...actual, ...fsMocks } };
});

describe('run_tests tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    runMock.mockResolvedValue(passed);
    vi.mocked(fs.existsSync).mockImplementation(() => true);
  });

  it('registers in appendo-standards pack', () => {
    // get_operator_page_edit_locks is a search-group tool in the standards pack.
    const registry = createPhase1ToolRegistry('agent', ['standards', 'search']);
    registerBuiltinCapabilityPacks(registry, ['appendo-standards']);

    const names = registry.listDefinitions().map((tool) => tool.name);
    getAiCapabilityPack('appendo-standards').toolNames.forEach((name) => {
      expect(names).toContain(name);
    });
    expect(names).toContain(RUN_TESTS_TOOL_NAME);
  });

  it('restricts tests that may be drafts, and says when the sandbox refused something (#327 P2)', async () => {
    const drafted = 'packages/demo/a.test.ts';
    await executeRunTests({ testFiles: [drafted] });
    expect(lastRun().args.slice(1)).toEqual(['run', '--restricted', drafted]);
    runMock.mockResolvedValue({ ...passed, exitCode: 1, stdout: 'Error: Access to this API has been restricted.' });
    expect((await executeRunTests({ testFiles: ['src/a/__tests__/a.test.ts', drafted] })).summary).toMatch(/refused by the sandbox/);
  });

  it('reports a run that was stopped or took too long', async () => {
    runMock.mockResolvedValue({ ...passed, exitCode: 1, timedOut: true });
    expect(await executeRunTests({})).toMatchObject({ ok: false, error: 'test_timeout' });
  });

  it('runs the test:critical files with the Vitest entry point by default (no npm, no .cmd)', async () => {
    const result = await executeRunTests({});
    expect(result.ok).toBe(true);
    const { file: executable, args } = lastRun();
    expect(executable).toBe(process.execPath);
    expect(String(args[0]).replace(/\\/g, '/')).toMatch(/node_modules\/vitest\/vitest\.mjs$/);
    expect(args.slice(1)).toEqual(['run', 'src/a/__tests__/a.test.ts', 'src/b/__tests__/b.test.ts']);
  });

  it('reports a Vitest that cannot start as an environment problem, not failed tests', async () => {
    runMock.mockResolvedValue({ exitCode: 1, stdout: '', stderr: '', timedOut: false, startError: 'EINVAL' });
    const result = await executeRunTests({});
    expect(result.ok).toBe(false);
    expect(result.error).toBe('execution_failed');
    expect(result.summary).toMatch(/could not start \(EINVAL\)/);
  });

  it('runs vitest subset when testFiles provided', async () => {
    const testFile = 'src/server/services/ai/__tests__/postApplyVerify.service.test.ts';
    const result = await executeRunTests({ testFiles: [testFile] });
    expect(result.ok).toBe(true);
    const { file: executable, args } = lastRun();
    expect(executable).toBe(process.execPath);
    expect(args.slice(1)).toEqual(['run', testFile]);
  });

  it('rejects invalid test file paths', async () => {
    const result = await executeRunTests({ testFiles: ['../secrets.test.ts'] });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('invalid_test_files');
    }
  });

  it('rejects test files that do not exist without running Vitest (MQA-5 WF-4)', async () => {
    const missing = 'src/features/wf4qb/__tests__/greet.test.ts';
    vi.mocked(fs.existsSync).mockImplementation((target) => !String(target).replace(/\\/g, '/').endsWith(missing));

    const result = await executeRunTests({ testFiles: [missing] });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('test_files_not_found');
    expect(result.summary).toContain(missing);
    expect(result.summary).toMatch(/not by Vitest/);
    expect(runMock).not.toHaveBeenCalled();
  });

  it('explains that a server function source is not a test target (MQA-5 WF-4)', async () => {
    const result = await executeRunTests({ testFiles: ['workspace/server-functions/custom/wf4qa.greet.ts'] });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('invalid_test_files');
    expect(result.summary).toMatch(/proposal validation and post-apply verification/);
  });

  it('reports failed exit codes', async () => {
    runMock.mockResolvedValue({ exitCode: 1, stdout: 'FAIL 1 test', stderr: '', timedOut: false });

    const result = await executeRunTests({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('tests_failed');
      expect(result.data).toMatchObject({ exitCode: 1 });
    }
  });

  it('exposes tool metadata', () => {
    expect(runTestsTool.name).toBe(RUN_TESTS_TOOL_NAME);
    expect(runTestsTool.group).toBe('standards');
  });
});
