import { Router, type Express } from 'express';
import { FeedbackController } from '../controllers/feedback.controller';
import { optionalAuth, requireAuth } from '../middleware/auth.middleware';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { FeedbackService } from '../services/feedback/feedback.service';
import { FeedbackTextToolsService } from '../services/feedback/feedbackTextTools.service';
import { FeedbackTriageService } from '../services/feedback/feedbackTriage.service';
import { uploadArray } from '../utils/uploadStorage';

// Open to anonymous visitors, so a slow sender must not hold the files in memory.
const receiveFiles = uploadArray('files', 3, {
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 30 * 1024 * 1024,
  storage: 'disk-then-memory',
});

export const mountFeedbackRoutes = (app: Express, settingsPath: string): void => {
  const service = new FeedbackService(settingsPath);
  const controller = new FeedbackController(
    service,
    new FeedbackTextToolsService(service),
    new FeedbackTriageService(service),
  );
  const adminGuard = createBuiltInRouteGuard('ADMIN');
  const router = Router();
  const adminRouter = Router();

  router.get('/policy', controller.getBootPolicy);
  router.get('/subjects', controller.getSubjects);
  router.post('/', optionalAuth, controller.submit);
  router.post('/attachments', optionalAuth, receiveFiles, controller.uploadAttachments);
  router.get('/attachments/:id', requireAuth, controller.downloadAttachment);

  router.get('/mine', requireAuth, controller.listMine);
  router.get('/mine/:id', requireAuth, controller.getMine);
  router.post('/mine/:id/messages', requireAuth, controller.postMineMessage);
  router.post('/mine/:id/mark-read', requireAuth, controller.markMineRead);

  router.get('/access', requireAuth, controller.getAccess);
  router.get('/page-comments', requireAuth, controller.listPageComments);
  router.get('/page-comments/:id', requireAuth, controller.getPageComment);
  router.post('/page-comments/:id/replies', requireAuth, controller.postPageReply);
  router.put('/page-comments/:id/vote', requireAuth, controller.addPageVote);
  router.delete('/page-comments/:id/vote', requireAuth, controller.removePageVote);
  router.get('/inbox', requireAuth, controller.listAdmin);
  router.get('/text-tools/status', requireAuth, controller.getTextToolsStatus);
  router.get('/:id', requireAuth, controller.getAdmin);
  router.post('/:id/messages', requireAuth, controller.postAdminMessage);
  router.post('/:id/claim', requireAuth, controller.claim);
  router.post('/:id/text-tools/translate', requireAuth, controller.translate);
  router.post('/:id/text-tools/work-text', requireAuth, controller.prepareWorkText);
  router.post('/:id/text-tools/triage', requireAuth, controller.suggestTriage);
  router.patch('/:id/assign', requireAuth, adminGuard, controller.assign);
  router.patch('/:id/status', requireAuth, controller.updateStatus);

  adminRouter.get('/config', controller.getAdminConfig);
  adminRouter.put('/config', controller.putAdminConfig);

  app.use('/api/feedback', router);
  app.use('/api/settings/feedback', requireAuth, adminGuard, adminRouter);
};
