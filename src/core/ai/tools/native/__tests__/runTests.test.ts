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

const execFileMock = vi.hoisted(() => vi.fn());

vi.mock('node:child_process', () => ({
  execFile: execFileMock,
}));

vi.mock('node:util', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:util')>();
  return {
    ...actual,
    promisify: () => execFileMock,
  };
});

const fsMocks = vi.hoisted(() => {
  const existsSync = vi.fn(() => true);
  const readFileSync = vi.fn((target: unknown) => (
    String(target).replace(/\\/g, '/').endsWith('node_modules/vitest/package.json')
      ? JSON.stringify({ bin: { vitest: './vitest.mjs' } })
      : JSON.stringify({ scripts: { 'test:critical': 'vitest run src/a/__tests__/a.test.ts src/b/__tests__/b.test.ts' } })
  ));
  return { existsSync, readFileSync };
});

vi.mock('node:fs', () => ({
  default: fsMocks,
  ...fsMocks,
}));

describe('run_tests tool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execFileMock.mockResolvedValue({ stdout: 'Tests  3 passed', stderr: '' });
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

  it('runs the test:critical files with the Vitest entry point by default (no npm, no .cmd)', async () => {
    const result = await executeRunTests({});
    expect(result.ok).toBe(true);
    expect(execFileMock).toHaveBeenCalled();
    const [executable, args] = execFileMock.mock.calls[0] ?? [];
    expect(executable).toBe(process.execPath);
    expect(String(args[0]).replace(/\\/g, '/')).toMatch(/node_modules\/vitest\/vitest\.mjs$/);
    expect(args.slice(1)).toEqual(['run', 'src/a/__tests__/a.test.ts', 'src/b/__tests__/b.test.ts']);
  });

  it('reports a Vitest that cannot start as an environment problem, not failed tests', async () => {
    execFileMock.mockRejectedValue(Object.assign(new Error('spawn EINVAL'), { code: 'EINVAL' }));
    const result = await executeRunTests({});
    expect(result.ok).toBe(false);
    expect(result.error).toBe('execution_failed');
    expect(result.summary).toMatch(/could not start \(EINVAL\)/);
  });

  it('runs vitest subset when testFiles provided', async () => {
    const testFile = 'src/server/services/ai/__tests__/postApplyVerify.service.test.ts';
    const result = await executeRunTests({ testFiles: [testFile] });
    expect(result.ok).toBe(true);
    const [executable, args] = execFileMock.mock.calls[0] ?? [];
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
    expect(execFileMock).not.toHaveBeenCalled();
  });

  it('explains that a server function source is not a test target (MQA-5 WF-4)', async () => {
    const result = await executeRunTests({ testFiles: ['workspace/server-functions/custom/wf4qa.greet.ts'] });
    expect(result.ok).toBe(false);
    expect(result.error).toBe('invalid_test_files');
    expect(result.summary).toMatch(/proposal validation and post-apply verification/);
  });

  it('reports failed exit codes', async () => {
    execFileMock.mockRejectedValue({
      code: 1,
      stdout: 'FAIL 1 test',
      stderr: '',
    });

    const result = await executeRunTests({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('tests_failed');
      expect(result.data?.exitCode).toBe(1);
    }
  });

  it('exposes tool metadata', () => {
    expect(runTestsTool.name).toBe(RUN_TESTS_TOOL_NAME);
    expect(runTestsTool.group).toBe('standards');
  });
});
