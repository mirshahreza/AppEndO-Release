import { describe, expect, it } from 'vitest';
import { ENDO_DEFAULT_BODY, sampleEndoSilhouetteLayers } from '../endoBodyShape';
import { endoSchematicHalfWidthAt, pathFromEndoSchematicStroke } from '../endoSchematic';

describe('endoSchematic', () => {
  it('builds a closed even-odd contour that is not the filled gel body', () => {
    const body = sampleEndoSilhouetteLayers(ENDO_DEFAULT_BODY).body;
    const stroke = pathFromEndoSchematicStroke(body);
    expect(stroke.startsWith('M ')).toBe(true);
    expect(stroke).toContain(' Z M ');
    expect(stroke.endsWith(' Z')).toBe(true);
    expect(stroke).not.toBe('');
  });

  it('puts heat and weight on the belly, not the crown', () => {
    const top = endoSchematicHalfWidthAt({ x: 50, y: 18 }, { x: 1, y: 0 }, 0, 56, 18, 96);
    const belly = endoSchematicHalfWidthAt({ x: 50, y: 94 }, { x: -1, y: 0 }, 28, 56, 18, 96);
    expect(belly).toBeGreaterThan(top * 1.35);
  });
});
