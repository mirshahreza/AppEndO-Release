import type { Response } from 'express';
import { detectRasterImageMime } from '../utils/rasterImage';

/** A file a person stored must never run as a page of this app. */
const USER_FILE_CSP = "default-src 'none'; sandbox";
const SCRIPTABLE_ASSET_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox";
const SCRIPTABLE_TYPE = /html|xml|svg/i;

/** RFC 5987 name. No quote, line break or lone surrogate can reach the header. */
const encodeFileName = (name: string): string => (
  encodeURIComponent(name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/[\ud800-\udfff]/gu, '_') || 'file')
    .replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
);

export type UserFile = {
  bytes: Buffer | Uint8Array;
  name: string;
  /** Ask to show it in the page. Only a raster picture is; anything else is downloaded. */
  inline?: boolean;
};

/** The one way to answer with a file a person uploaded. The type comes from the bytes. */
export const sendUserFile = (
  res: Pick<Response, 'setHeader' | 'send'>,
  file: UserFile,
): void => {
  const bytes = Buffer.isBuffer(file.bytes) ? file.bytes : Buffer.from(file.bytes);
  const raster = detectRasterImageMime(bytes);
  const inline = Boolean(file.inline && raster);
  res.setHeader('Content-Type', raster ?? 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', USER_FILE_CSP);
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeFileName(file.name)}`);
  res.send(bytes);
};

/**
 * Headers for a file of an installed package or of the workspace, where the type is known from
 * its name. A type that can hold script opens in a sandbox.
 */
export const setAssetFileHeaders = (
  res: Pick<Response, 'setHeader' | 'getHeader' | 'type'>,
  contentTypeOrExtension: string,
): void => {
  res.type(contentTypeOrExtension);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (SCRIPTABLE_TYPE.test(String(res.getHeader('Content-Type') ?? ''))) {
    res.setHeader('Content-Security-Policy', SCRIPTABLE_ASSET_CSP);
  }
};
