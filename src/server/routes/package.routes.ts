import { Router, type Express } from 'express';
import { PackageController } from '../controllers/package.controller';
import { requireRole } from '../middleware/auth.middleware';
import { PACKAGE_ARTIFACT_MAX_BYTES } from '../../core/packages/packageArtifactLimits';
import { uploadSingle } from '../utils/uploadStorage';

const receivePackageZip = uploadSingle('file', {
  maxFileBytes: PACKAGE_ARTIFACT_MAX_BYTES,
  storage: 'disk-then-memory',
  refuse: (file) => (file.originalname.toLowerCase().endsWith('.zip') ? null : 'Only .zip files are accepted.'),
});

export const mountPackageRoutes = (app: Express): void => {
  const controller = new PackageController();
  const adminOnly = requireRole('ADMIN');
  const router = Router();

  router.post('/export/functions/preview', adminOnly, controller.previewFunctionExport);
  router.post('/export/functions', adminOnly, controller.exportFunctions);
  router.post('/import/preview', adminOnly, receivePackageZip, controller.previewImport);
  router.post('/install/preview', adminOnly, controller.previewInstall);
  router.post('/bundle/download-plan', adminOnly, controller.bundleDownloadPlan);

  app.use('/api/package', router);
};
