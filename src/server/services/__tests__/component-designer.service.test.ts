import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'os';
import path from 'path';
import { createInitialDesignerState } from '../../../domain/component-designer/state';
import { ComponentDesignerService } from '../component-designer.service';

let tmpDir = '';
let origCwd = '';

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'component-designer-service-'));
  origCwd = process.cwd();
  process.chdir(tmpDir);
  vi.resetModules();
});

afterEach(() => {
  process.chdir(origCwd);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.resetModules();
});

describe('ComponentDesignerService updateDraft', () => {
  it('persists a renamed component name from the update payload', async () => {
    const { saveDesignerDraft } = await import('../component-designer/draftCoordinator.service');
    const { getDesignerDraft, listDesignerDrafts } = await import('../../domain/component-designer/drafts');

    const saved = saveDesignerDraft({
      name: 'original-name',
      document: createInitialDesignerState().document,
      bindingDefinitions: {},
    });

    const service = new ComponentDesignerService({ serverPort: 3001 });
    const result = service.updateDraft(saved.id, {
      name: 'renamed-component',
    }, 'tester@append.os');

    expect(result.body.draft.name).toBe('renamed-component');
    expect(getDesignerDraft(saved.id)?.name).toBe('renamed-component');
    expect(listDesignerDrafts().some((item) => item.name === 'renamed-component')).toBe(true);
  });

  it('saves a built-in component as an editable overlay draft', async () => {
    const { toBuiltInComponentId } = await import('../../../domain/component-designer/layout-presets/builtInComponents');
    const { listDesignerDrafts } = await import('../../domain/component-designer/drafts');

    const service = new ComponentDesignerService({ serverPort: 3001 });
    const builtInId = toBuiltInComponentId('blog-list');
    const result = service.updateDraft(builtInId, {
      document: createInitialDesignerState().document,
      bindingDefinitions: {},
    }, 'tester@append.os');

    expect(result.body.draft.id).not.toBe(builtInId);
    expect(result.body.draft.name).toBe('blog-list');
    expect(listDesignerDrafts().some((item) => item.name === 'blog-list')).toBe(true);

    const second = service.updateDraft(builtInId, {
      tags: ['landing'],
    }, 'tester@append.os');
    expect(second.body.draft.id).toBe(result.body.draft.id);
    expect(second.body.draft.tags).toEqual(['landing']);
  });

  it('saves the built-in app-shell as an overlay under the same name', async () => {
    const { toBuiltInComponentId } = await import('../../../domain/component-designer/layout-presets/builtInComponents');
    const { listDesignerDrafts } = await import('../../domain/component-designer/drafts');

    const service = new ComponentDesignerService({ serverPort: 3001 });
    const builtInId = toBuiltInComponentId('app-shell');
    const result = service.updateDraft(builtInId, {
      document: createInitialDesignerState().document,
      bindingDefinitions: {},
    }, 'tester@append.os');

    expect(result.body.draft.id).not.toBe(builtInId);
    expect(result.body.draft.name).toBe('app-shell');
    expect(result.body.draft.isBuiltIn).not.toBe(true);
    expect(listDesignerDrafts().some((item) => item.name === 'app-shell' && item.id !== builtInId)).toBe(true);
  });

  it('renames a built-in app-shell overlay without hanging on the builtin id', async () => {
    const { toBuiltInComponentId } = await import('../../../domain/component-designer/layout-presets/builtInComponents');
    const { listDesignerDrafts } = await import('../../domain/component-designer/drafts');

    const service = new ComponentDesignerService({ serverPort: 3001 });
    const builtInId = toBuiltInComponentId('app-shell');
    const overlay = service.updateDraft(builtInId, {
      tags: ['shell'],
    }, 'tester@append.os');

    expect(overlay.body.draft.id).not.toBe(builtInId);
    expect(overlay.body.draft.name).toBe('app-shell');

    const renamed = service.updateDraft(builtInId, {
      name: 'renamed-app-shell',
    }, 'tester@append.os');

    expect(renamed.body.draft.id).toBe(overlay.body.draft.id);
    expect(renamed.body.draft.name).toBe('renamed-app-shell');
    expect(listDesignerDrafts().some((item) => item.id === builtInId)).toBe(false);
  });

  it('persists catalog tags from a tags-only update', async () => {
    const { saveDesignerDraft } = await import('../component-designer/draftCoordinator.service');
    const { getDesignerDraft, listDesignerDrafts } = await import('../../domain/component-designer/drafts');

    const saved = saveDesignerDraft({
      name: 'tagged-component',
      document: createInitialDesignerState().document,
      bindingDefinitions: {},
    });

    const service = new ComponentDesignerService({ serverPort: 3001 });
    const updated = service.updateDraft(saved.id, {
      tags: ['billing', 'crm'],
    }, 'tester@append.os');

    expect(updated.body.draft.tags).toEqual(['billing', 'crm']);
    expect(getDesignerDraft(saved.id)?.tags).toEqual(['billing', 'crm']);
    expect(listDesignerDrafts().find((item) => item.id === saved.id)?.tags).toEqual(['billing', 'crm']);

    const cleared = service.updateDraft(saved.id, {
      tags: [],
    }, 'tester@append.os');

    expect(cleared.body.draft.tags).toEqual([]);
    expect(getDesignerDraft(saved.id)?.tags ?? []).toEqual([]);
    expect(listDesignerDrafts().find((item) => item.id === saved.id)?.tags ?? []).toEqual([]);
  });
});

describe('ComponentDesignerService getDraft publish lookup', () => {
  it('resolves folder/name@vN via publish-index draftId (not sanitized path)', async () => {
    const { saveDesignerDraft } = await import('../component-designer/draftCoordinator.service');
    const { publishDesignerComponent } = await import('../component-designer/publishCoordinator.service');

    const saved = saveDesignerDraft({
      id: 'draft-shop-contents-list',
      name: 'shop-contents-list',
      folder: 'shop',
      document: createInitialDesignerState().document,
      bindingDefinitions: {},
    });
    const published = publishDesignerComponent(saved.id, 'tester');
    expect(published.loaderRef).toBe('general/shop-contents-list@v1');

    const service = new ComponentDesignerService({ serverPort: 3001 });
    const result = service.getDraft('shop/shop-contents-list@v1');
    expect(result.body.draft.id).toBe('draft-shop-contents-list');
    expect(result.body.draft.name).toBe('shop-contents-list');
  });
});

describe('ComponentDesignerService listDrafts', () => {
  it('keeps published snapshots and publish entries when the local draft file is missing', async () => {
    // Drafts are gitignored, snapshots and the publish index are tracked: a fresh checkout has
    // the published pages but no drafts. Listing must never delete them.
    const snapshotDir = path.join('workspace', 'designer', 'snapshots', 'general', 'draft-published-only');
    fs.mkdirSync(snapshotDir, { recursive: true });
    fs.writeFileSync(path.join(snapshotDir, '1.json'), '{}');
    const publishIndexPath = path.join('workspace', 'designer', 'publish', 'index.json');
    fs.mkdirSync(path.dirname(publishIndexPath), { recursive: true });
    const publishIndex = {
      schema: 'component-designer-publish-index',
      updatedAt: '2026-12-09T00:00:00.000Z',
      components: {
        'general/published-only': {
          draftId: 'draft-published-only',
          componentPath: 'general/published-only',
          publishedVersion: 1,
          loaderRef: 'general/published-only@v1',
          publishedAt: '2026-12-09T00:00:00.000Z',
          publishedBy: 'tester',
        },
      },
    };
    fs.writeFileSync(publishIndexPath, JSON.stringify(publishIndex, null, 2));

    const service = new ComponentDesignerService({ serverPort: 3001 });
    service.listDrafts();

    expect(fs.existsSync(path.join(snapshotDir, '1.json'))).toBe(true);
    const after = JSON.parse(fs.readFileSync(publishIndexPath, 'utf8'));
    expect(after.components['general/published-only']?.draftId).toBe('draft-published-only');
  });
});

describe('ComponentDesignerService previewRuntime requests', () => {
  const api = (endpointRef: string, extra: Record<string, unknown> = {}) => ({ sourceType: 'api', endpointRef, ...extra });

  const withServer = async (
    answer: (req: http.IncomingMessage, res: http.ServerResponse) => void,
    run: (port: number, seen: string[]) => Promise<void>,
  ) => {
    const seen: string[] = [];
    const server = http.createServer((req, res) => { seen.push(req.url ?? ''); answer(req, res); });
    await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
    try {
      await run((server.address() as AddressInfo).port, seen);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  };

  it('refuses an absolute private address and still calls a relative one on this server', async () => {
    await withServer((_req, res) => { res.setHeader('content-type', 'application/json'); res.end('{"secret":"inside"}'); }, async (port, seen) => {
      const service = new ComponentDesignerService({ serverPort: port });
      const { body } = await service.previewRuntime('t', { bindingDefinitions: {
        loopback: api(`http://127.0.0.1:${port}/loopback`),
        mapped: api(`http://[::ffff:127.0.0.1]:${port}/mapped`),
        metadata: api('http://169.254.169.254/latest/meta-data/'),
        doubled: api('/.//evil.example/x'),
        own: api('/api/items'),
      } });
      expect(seen).toEqual(['/api/items']);
      expect(body.results).toMatchObject({ loopback: null, mapped: null, metadata: null, doubled: null, own: { secret: 'inside' } });
    });
  });

  it('does not follow a redirect and stops an endless answer', async () => {
    await withServer((req, res) => {
      if (req.url === '/away') {
        res.writeHead(302, { Location: '/target' }).end();
        return;
      }
      const chunk = 'x'.repeat(200_000);
      const write = () => { while (!res.destroyed && res.write(chunk)); };
      res.on('drain', write);
      write();
    }, async (port, seen) => {
      const service = new ComponentDesignerService({ serverPort: port });
      const { body } = await service.previewRuntime('t', { bindingDefinitions: { away: api('/away'), endless: api('/endless') } });
      expect(seen).toEqual(['/away', '/endless']);
      expect(body.results).toEqual({ away: null, endless: null });
      expect(JSON.stringify(body.diagnostics)).toContain('larger than');
    });
  });

  it('runs at most 50 bindings', async () => {
    const service = new ComponentDesignerService({ serverPort: 1 });
    const bindings = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`b${i}`, { sourceType: 'static', fallbackValue: i }]));
    await expect(service.previewRuntime('t', { bindingDefinitions: bindings(51) })).rejects.toThrow('at most 50');
    await expect(service.previewRuntime('t', { bindingDefinitions: bindings(50) })).resolves.toMatchObject({ statusCode: 200 });
  });
});
