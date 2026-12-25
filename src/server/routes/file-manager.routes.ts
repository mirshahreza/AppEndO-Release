import { Router, type Express, type NextFunction, type Request, type Response } from 'express';
import { FileManagerController } from '../controllers/file-manager.controller';
import { hasAdminRole } from '../middleware/auth.middleware';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { FILE_MANAGER_UPLOAD_MAX_BYTES, FILE_MANAGER_UPLOAD_MAX_FILES } from '../domain/file-manager/pathScope';
import { FileManagerService } from '../services/file-manager.service';
import { uploadArray, uploadSingle } from '../utils/uploadStorage';

const FILE_MANAGER_UPLOAD_MAX_TOTAL_BYTES = 500 * 1024 * 1024;
const receiveImage = uploadSingle('file', { maxFileBytes: FILE_MANAGER_UPLOAD_MAX_BYTES, storage: 'disk-then-memory' });
const receiveFiles = uploadArray('files', FILE_MANAGER_UPLOAD_MAX_FILES, {
  maxFileBytes: FILE_MANAGER_UPLOAD_MAX_BYTES,
  maxTotalBytes: FILE_MANAGER_UPLOAD_MAX_TOTAL_BYTES,
  storage: 'disk',
});

/** Reads name the scope in the query. The project folder holds the source code and server settings. */
const projectScopeForAdminOnly = (req: Request, res: Response, next: NextFunction) => {
  if (req.query.scope === 'project' && !hasAdminRole(req)) {
    res.status(403).json({ success: false, error: 'The project folder is open to administrators only.' });
    return;
  }
  next();
};

export const mountFileManagerRoutes = (app: Express): void => {
  const service = new FileManagerService();
  const controller = new FileManagerController(service);
  const routeGuard = createBuiltInRouteGuard('ADMIN');
  const router = Router();

  router.get('/config', controller.getConfig);
  router.get('/storage-roots', controller.listStorageRoots);
  router.post('/storage-roots', controller.createStorageRoot);
  router.put('/storage-roots/:id', controller.updateStorageRoot);
  router.delete('/storage-roots/:id', controller.deleteStorageRoot);
  router.get('/search', controller.searchEntries);
  router.post('/archive', controller.downloadArchive);
  router.get('/entries', controller.listChildren);
  router.get('/content', controller.readContent);
  router.get('/raw', controller.readRaw);
  router.put('/content', controller.writeContent);
  router.post('/image/content', controller.replaceImageContent);
  router.put('/image/content', controller.replaceImageContent);
  router.post('/image', receiveImage, controller.replaceImage);
  router.post('/folder', controller.createFolder);
  router.post('/file', controller.createFile);
  router.put('/rename', controller.renameEntry);
  router.put('/move', controller.moveEntry);
  router.delete('/entry', controller.deleteEntry);
  router.post('/empty', controller.emptyFolder);
  router.post('/extract', controller.extractZip);
  router.post('/upload', receiveFiles, controller.uploadFiles);

  router.get('/zip/entries', controller.listZipEntries);
  router.get('/zip/content', controller.readZipEntryContent);
  router.put('/zip/content', controller.writeZipEntryContent);
  router.delete('/zip/entry', controller.deleteZipEntry);
  router.put('/zip/move', controller.moveZipEntry);
  router.put('/zip/rename', controller.renameZipEntry);
  router.post('/zip/folder', controller.createZipFolder);
  router.post('/zip/file', controller.createZipFile);
  router.post('/zip/import', controller.importZipEntry);
  router.post('/zip/upload', receiveFiles, controller.uploadZipEntries);

  app.use('/api/file-manager', routeGuard, projectScopeForAdminOnly, router);
};
