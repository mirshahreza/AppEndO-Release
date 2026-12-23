import { Router, type Express } from 'express';
import {
  handleInboundMcpDelete,
  handleInboundMcpGet,
  handleInboundMcpPost,
} from '../services/ai/mcp/inbound/mcpInboundHost.service';
import { requireInboundMcpClient } from '../services/ai/mcp/inbound/mcpInboundAuth';

export const mountMcpRoutes = (app: Express): void => {
  const router = Router();

  router.use(requireInboundMcpClient);
  router.get('/', (req, res) => {
    void handleInboundMcpGet(req, res);
  });
  router.post('/', (req, res) => {
    void handleInboundMcpPost(req, res);
  });
  router.delete('/', (req, res) => {
    void handleInboundMcpDelete(req, res);
  });

  app.use('/api/mcp', router);
};
