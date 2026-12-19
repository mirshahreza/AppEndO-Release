import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vitest/config';
const repoRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: repoRoot,
  plugins: [],
  resolve: {
    alias: {
      '@': path.join(repoRoot, 'src'),
      '@git-workspace': path.join(repoRoot, 'packages/git/workspace'),
      'virtual:pwa-register': path.join(repoRoot, 'src/test/mocks/virtualPwaRegister.ts'),
    },
  },
  test: {
    setupFiles: ['src/test/vitest.setup.ts'],
    include: [
      'src/**/*.test.ts',
      'src/**/*.test.tsx',
      'src/**/__tests__/**/*.test.ts',
      'src/**/__tests__/**/*.test.tsx',
      'scripts/release-cut/__tests__/**/*.test.ts',
      'scripts/vertical-etl/__tests__/**/*.test.ts',
      'scripts/vertical-parity/__tests__/**/*.test.ts',
      'scripts/hygiene/__tests__/**/*.test.ts',
      'scripts/ci/__tests__/**/*.test.ts',
      'scripts/git/__tests__/**/*.test.ts',
      'scripts/schema/__tests__/**/*.test.ts',
      'tools/appendo-cli/__tests__/**/*.test.ts',
      // private-vertical-product-exclude:start
      'scripts/optional-product-pack/__tests__/**/*.test.ts', 'scripts/endoEval/__tests__/**/*.test.ts',
      // private-vertical-product-exclude:end
    ],
    // Windows suite load often exceeds 60s for Express beforeAll hooks and registry boots.
    testTimeout: 120_000,
    hookTimeout: 120_000,
    maxWorkers: '50%',
  },
});
