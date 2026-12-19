import { Utils } from 'sequelize';
import { describe, expect, it } from 'vitest';

import {
  applyProfileImageBytesToCreateValues,
  applyProfileImageBytesToUpdateValues,
  toProfileImageBuffer,
} from '../profileImageBytes';

describe('toProfileImageBuffer', () => {
  it('returns a Buffer for Buffer and Uint8Array input', () => {
    const buffer = Buffer.from('hello');
    expect(toProfileImageBuffer(buffer)).toBe(buffer);
    expect(toProfileImageBuffer(new Uint8Array(buffer))).toEqual(buffer);
  });

  it('passes through null and undefined', () => {
    expect(toProfileImageBuffer(null)).toBeNull();
    expect(toProfileImageBuffer(undefined)).toBeUndefined();
  });
});

describe('applyProfileImageBytesToCreateValues', () => {
  it('omits image columns when no binary payload is provided', () => {
    const values: Record<string, unknown> = {};
    applyProfileImageBytesToCreateValues(values, { profileImageSize: null }, null, null);
    expect(values).toEqual({});
  });

  it('writes full and thumbnail images', () => {
    const values: Record<string, unknown> = {};
    applyProfileImageBytesToCreateValues(values, { profileImageSize: 11 }, Buffer.from('full-image'), Buffer.from('thumb'));
    expect(values.profileImageBody).toEqual(Buffer.from('full-image'));
    expect(values.profileImageBodyXs).toEqual(Buffer.from('thumb'));
    expect(values.profileImageSize).toBe(11);
  });
});

describe('applyProfileImageBytesToUpdateValues', () => {
  it('sets the given image and clears the thumbnail the request sent as empty', () => {
    const values: Record<string, unknown> = {};
    const full = Buffer.from('full-image');
    applyProfileImageBytesToUpdateValues(
      values,
      { hasProfileImageBodyInput: true, hasProfileImageBodyXsInput: true, profileImageSize: full.length },
      full,
      null,
    );
    expect(values).toMatchObject({ profileImageBody: full, profileImageSize: full.length });
    // SQL NULL as a literal: a bound null is sent as NVARCHAR, which SQL Server refuses for varbinary.
    expect(values.profileImageBodyXs).toBeInstanceOf(Utils.Literal);
    expect((values.profileImageBodyXs as InstanceType<typeof Utils.Literal>).val).toBe('NULL');
  });

  it('leaves image columns alone when the request did not carry them', () => {
    const values: Record<string, unknown> = {};
    applyProfileImageBytesToUpdateValues(
      values,
      { hasProfileImageBodyInput: false, hasProfileImageBodyXsInput: false, profileImageSize: 5 },
      Buffer.from('x'),
      Buffer.from('y'),
    );
    expect(values).toEqual({});
  });
});
