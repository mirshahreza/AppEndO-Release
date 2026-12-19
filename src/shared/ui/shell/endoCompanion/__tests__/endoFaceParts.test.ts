import { describe, expect, it } from 'vitest';
import {
  ENDO_DEFAULT_FACE_PARTS,
  ENDO_FACE_PART_IDS,
  ENDO_FACE_PART_META,
  isEndoFacePartId,
  mergeEndoFaceParts,
} from '../endoFaceParts';

describe('endoFaceParts', () => {
  it('keeps every part on by default and merges partial flags', () => {
    expect(ENDO_FACE_PART_IDS.map((id) => ENDO_FACE_PART_META[id].label)).toEqual([
      'Brows',
      'Eyes',
      'Mouth',
      'Blush',
      'Nose wrinkle',
      'Spark',
      'Sleep marks',
    ]);
    expect(ENDO_DEFAULT_FACE_PARTS.blush).toBe(true);
    expect(mergeEndoFaceParts({ blush: false, brows: false })).toMatchObject({
      brows: false,
      eyes: true,
      mouth: true,
      blush: false,
      nose: true,
      spark: true,
      zzz: true,
    });
    expect(isEndoFacePartId('blush')).toBe(true);
    expect(isEndoFacePartId('hat')).toBe(false);
  });
});
