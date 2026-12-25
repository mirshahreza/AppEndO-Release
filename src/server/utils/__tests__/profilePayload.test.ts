import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { normalizeProfilePayload } from '../profilePayload';
import { detectRasterImageMime, reencodeProfileImages } from '../rasterImage';

const picture = (format: 'png' | 'jpeg' | 'webp' | 'gif'): Promise<Buffer> => (
  sharp({ create: { width: 12, height: 8, channels: 3, background: '#336699' } }).toFormat(format).toBuffer()
);

const HTML = Buffer.from('<html><script>alert(1)</script></html>');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

describe('profile picture payload', () => {
  it.each(['png', 'jpeg', 'webp', 'gif'] as const)('takes the type of a %s from its bytes, not from the caller', async (format) => {
    const bytes = await picture(format);
    const profile = normalizeProfilePayload({ profileImageBody: bytes.toString('base64'), profileImageMime: 'text/html' });
    expect(profile.profileImageMime).toBe(`image/${format}`);
  });

  it.each([['html', HTML], ['svg', SVG]])('refuses %s bytes whatever type is declared', (_name, bytes) => {
    expect(() => normalizeProfilePayload({ profileImageBody: bytes.toString('base64'), profileImageMime: 'image/png' }))
      .toThrow(/PNG, JPEG, WebP or GIF/);
    expect(() => normalizeProfilePayload({ profileImageBodyXs: bytes.toString('base64'), profileImageMime: 'image/png' }))
      .toThrow(/PNG, JPEG, WebP or GIF/);
  });

  it('drops a declared type that is not a raster picture', () => {
    expect(normalizeProfilePayload({ profileImageMime: 'text/html' }).profileImageMime).toBeNull();
    expect(normalizeProfilePayload({ profileImageMime: 'image/webp' }).profileImageMime).toBe('image/webp');
  });
});

describe('reencodeProfileImages', () => {
  it.each(['png', 'jpeg', 'webp', 'gif'] as const)('keeps a %s in its type and drops bytes hidden after the picture', async (format) => {
    const bytes = Buffer.concat([await picture(format), HTML]);
    const images = await reencodeProfileImages(bytes, bytes);
    expect(images.mime).toBe(`image/${format}`);
    expect(detectRasterImageMime(images.body!)).toBe(`image/${format}`);
    expect(images.body!.includes('<script>')).toBe(false);
    expect(images.bodyXs).toBe(images.body);
  });

  it('writes both sizes in one type', async () => {
    const images = await reencodeProfileImages(await picture('png'), await picture('jpeg'));
    expect(images.mime).toBe('image/png');
    expect(detectRasterImageMime(images.bodyXs!)).toBe('image/png');
  });

  it('refuses a file that only starts like a picture', async () => {
    const fake = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), HTML]);
    await expect(reencodeProfileImages(fake, undefined)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('leaves a request without a picture alone', async () => {
    expect(await reencodeProfileImages(undefined, null)).toEqual({ body: undefined, bodyXs: null, mime: undefined });
  });
});
