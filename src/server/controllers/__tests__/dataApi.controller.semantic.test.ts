import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { DataApiController } from '../data-api.controller';
import type { EdgeModelService } from '../../services/data-api/edgeModelService';
import type { EdgeApiService } from '../../services/data-api/edgeApiService';
import type { EdgeModelDatasheetService } from '../../services/data-api/edgeModelDatasheet.service';

/** #31 Phase 4 (decision 16) — PATCH /api/data-api/models/:id takes the semantic layer. */

const setup = () => {
  const updateModel = vi.fn(async (id: string) => ({ id }));
  const controller = new DataApiController(
    { updateModel, getModel: vi.fn(), upsertStudioMeta: vi.fn() } as unknown as EdgeModelService,
    {} as EdgeApiService,
    {} as EdgeModelDatasheetService,
  );
  const status = vi.fn();
  const json = vi.fn();
  const res = { status, json } as unknown as Response;
  status.mockReturnValue(res);
  const patch = (body: unknown) => controller.patchModel({ params: { id: 'em_1' }, body } as unknown as Request, res);
  return { updateModel, status, json, patch };
};

describe('DataApiController.patchModel semantic layer', () => {
  it('passes a valid layer to the model service', async () => {
    const { updateModel, json, patch } = setup();
    await patch({ semantic: { description: 'Orders.', synonyms: { fa: ['سفارش'] }, columns: { id: { personal: true } } } });
    expect(updateModel).toHaveBeenCalledWith('em_1', {
      semantic: { description: 'Orders.', synonyms: { fa: ['سفارش'] }, columns: { id: { personal: true } } },
    });
    expect(json).toHaveBeenCalledWith({ success: true, data: { id: 'em_1' } });
  });

  it('passes null to clear the layer', async () => {
    const { updateModel, patch } = setup();
    await patch({ semantic: null });
    expect(updateModel).toHaveBeenCalledWith('em_1', { semantic: null });
  });

  it.each([
    [{ semantic: 'orders' }],
    [{ semantic: { synonyms: { fa: 'سفارش' } } }],
    [{ semantic: { columns: { id: { enumSamples: [1, 2] } } } }],
    [{ semantic: { relationships: [{ column: 'id', references: { model: 'em_2' } }] } }],
  ])('refuses a bad shape with 400 and saves nothing: %j', async (body) => {
    const { updateModel, status, json, patch } = setup();
    await patch(body);
    expect(updateModel).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({ success: false });
  });
});
