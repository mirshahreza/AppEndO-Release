import type { Request, Response } from 'express';
import type { ComponentUsageHitBody } from '../../shared/api/contracts/component-usage/hit';
import {
  listComponentUsageCatalogEntries,
  recordComponentUsageHit,
} from '../services/component-usage/componentUsagePersistence.service';
import { asyncHandler } from '../utils/asyncHandler';

const USAGE_KINDS = new Set<ComponentUsageHitBody['kind']>([
  'designer',
  'package',
  'shell',
  'server-function',
]);

export class ComponentUsageController {
  listCatalog = asyncHandler(async (req: Request, res: Response) => {
    const kindParam = typeof req.query.kind === 'string' ? req.query.kind.trim() : 'designer';
    const kind = USAGE_KINDS.has(kindParam as ComponentUsageHitBody['kind'])
      ? (kindParam as ComponentUsageHitBody['kind'])
      : 'designer';
    const entries = await listComponentUsageCatalogEntries(kind);
    res.json({ success: true, entries });
  }, 'Failed to load component usage catalog.');

  recordHit = asyncHandler(async (req: Request, res: Response) => {
    const hits = normalizeUsageHits(req.body);
    if (hits.length === 0) {
      res.status(400).json({ success: false, error: 'Invalid usage hit payload.' });
      return;
    }

    for (const hit of hits) {
      recordComponentUsageHit({ componentName: hit.name, kind: hit.kind });
    }
    res.status(204).end();
  }, 'Failed to record component usage hit.');
}

function normalizeUsageHits(body: unknown): ComponentUsageHitBody[] {
  if (Array.isArray(body)) {
    return body.flatMap((entry) => {
      const hit = readUsageHit(entry);
      return hit ? [hit] : [];
    });
  }
  if (!body || typeof body !== 'object') {
    return [];
  }
  const record = body as { hits?: unknown; name?: unknown; kind?: unknown };
  if (Array.isArray(record.hits)) {
    return record.hits.flatMap((entry) => {
      const hit = readUsageHit(entry);
      return hit ? [hit] : [];
    });
  }
  const single = readUsageHit(record);
  return single ? [single] : [];
}

function readUsageHit(value: unknown): ComponentUsageHitBody | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const body = value as Partial<ComponentUsageHitBody>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const kind = body.kind;
  if (!name || !kind || !USAGE_KINDS.has(kind)) {
    return null;
  }
  return { name, kind };
}
