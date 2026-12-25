import { HttpError } from '../errors/HttpError';

/** The only picture types a browser shows without a chance to run script. */
export const RASTER_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export type RasterImageMime = (typeof RASTER_IMAGE_MIMES)[number];

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Reads the type from the bytes. A declared type is never trusted. */
export const detectRasterImageMime = (bytes: Buffer): RasterImageMime | null => {
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const head = bytes.toString('latin1', 0, 12);
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'image/gif';
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
};

export const isRasterImageMime = (mime: string | null | undefined): mime is RasterImageMime => (
  RASTER_IMAGE_MIMES.includes(mime as RasterImageMime)
);

/** All frames together, so an animated file cannot expand without a limit. */
const MAX_INPUT_PIXELS = 50_000_000;
const MAX_PROFILE_IMAGE_SIDE = 2048;

const reencode = async (bytes: Buffer, mime: RasterImageMime): Promise<Buffer> => {
  const { default: sharp } = await import('sharp');
  const animated = mime === 'image/gif' || mime === 'image/webp';
  const image = sharp(bytes, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS, animated });
  // Metadata is dropped below, so a photo is turned upright first.
  const upright = detectRasterImageMime(bytes) === 'image/jpeg' ? image.rotate() : image;
  const sized = upright.resize({
    width: MAX_PROFILE_IMAGE_SIDE,
    height: MAX_PROFILE_IMAGE_SIDE,
    fit: 'inside',
    withoutEnlargement: true,
  });
  if (mime === 'image/png') return sized.png().toBuffer();
  if (mime === 'image/webp') return sized.webp({ quality: 88 }).toBuffer();
  if (mime === 'image/gif') return sized.gif().toBuffer();
  return sized.jpeg({ quality: 88 }).toBuffer();
};

export type ProfileImages = {
  body: Buffer | null | undefined;
  bodyXs: Buffer | null | undefined;
  /** Set only when at least one picture was given. */
  mime: RasterImageMime | undefined;
};

/**
 * Writes both sizes of a profile picture again from their pixels, in one type (the row has one
 * type column). Anything hidden in the file besides the picture is gone afterwards.
 */
export const reencodeProfileImages = async (
  body: Buffer | null | undefined,
  bodyXs: Buffer | null | undefined,
): Promise<ProfileImages> => {
  const source = body ?? bodyXs;
  if (!source) return { body, bodyXs, mime: undefined };
  const mime = detectRasterImageMime(source);
  if (!mime || (bodyXs && !detectRasterImageMime(bodyXs))) {
    throw new HttpError(400, 'The profile picture must be a PNG, JPEG, WebP or GIF file.');
  }
  try {
    const nextBody = body ? await reencode(body, mime) : body;
    const nextBodyXs = bodyXs && bodyXs === body ? nextBody : bodyXs ? await reencode(bodyXs, mime) : bodyXs;
    return { body: nextBody, bodyXs: nextBodyXs, mime };
  } catch {
    throw new HttpError(400, 'The profile picture could not be read.');
  }
};
