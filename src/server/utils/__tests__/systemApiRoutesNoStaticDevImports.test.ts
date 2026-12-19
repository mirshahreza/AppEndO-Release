import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The release installs production dependencies only (npm ci --omit=dev). A static import of a
// devDependency in the server bundle makes the app crash at start (Cannot find module 'prettier').
describe('systemApiRoutes', () => {
  it('does not import prettier at the top level (devDependency, loaded lazily)', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'systemApiRoutes.ts'), 'utf8');
    expect(source).not.toMatch(/^import[^;]*from\s+['"]prettier['"]/m);
    expect(source).toMatch(/await import\('prettier'\)/);
  });
});
