import type { Request, Response } from 'express';
import type { MarketInstallRequest } from '../../shared/api/contracts/package-market/types';
import {
  installFromMarket,
  prepareMarketInstall,
  readMarketImage,
  readPackageMarket,
  suggestMarketPackages,
} from '../services/package-market/packageMarket.service';
import { asyncHandler } from '../utils/asyncHandler';

const actorOf = (req: Request): string => req.auth?.email ?? 'unknown';

/** The public packages an admin can read about and install (#290). Mounted behind an admin guard. */
export class PackageMarketController {
  read = asyncHandler(async (_req: Request, res: Response) => {
    res.json({ success: true, market: readPackageMarket() });
  }, 'Failed to read the package market.');

  image = asyncHandler(async (req: Request, res: Response) => {
    const { bytes, contentType } = await readMarketImage(String(req.params.sha256 || ''));
    // An SVG opened on its own must not run anything on this origin.
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.type(contentType).send(bytes);
  }, 'Failed to read the picture.');

  prepare = asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, steps: await prepareMarketInstall(String(req.params.id || ''), actorOf(req)) });
  }, 'Failed to download the package.');

  install = asyncHandler(async (req: Request, res: Response) => {
    const result = await installFromMarket(String(req.params.id || ''), actorOf(req), (req.body || {}) as Partial<MarketInstallRequest>);
    res.status(result.success ? 200 : 409).json(result);
  }, 'Failed to install the package.');

  suggest = asyncHandler(async (req: Request, res: Response) => {
    const need = typeof req.query.need === 'string' ? req.query.need : '';
    res.json({ success: true, packages: suggestMarketPackages(need) });
  }, 'Failed to read the package market.');
}
