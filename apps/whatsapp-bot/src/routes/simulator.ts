import crypto from "crypto";
import { Request, Response, Router } from "express";
import { AppConfig } from "../config";
import { ConversationOrchestrator } from "../core/orchestrator";
import { StorageAdapter } from "../storage";

export function createSimulatorRouter(
  config: AppConfig,
  orchestrator: ConversationOrchestrator,
  storage: StorageAdapter
): Router {
  const router = Router();

  router.post("/message", async (req: Request, res: Response) => {
    const { from, text, name, tenantId, messageId } = req.body || {};
    if (!from || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Les champs 'from' et 'text' sont requis." });
    }

    const result = await orchestrator.processInbound(
      {
        messageId: String(messageId || `sim-${crypto.randomUUID()}`),
        tenantId: String(tenantId || config.defaultTenantId),
        from: String(from),
        contactName: name ? String(name) : undefined,
        type: "text",
        text: text.trim(),
        timestamp: new Date().toISOString(),
      },
      { simulatorMode: true }
    );

    return res.json(result);
  });

  router.get("/conversations/:contactId", async (req: Request, res: Response) => {
    const tenantId = String(req.query.tenantId || config.defaultTenantId);
    const contactId = String(req.params.contactId);
    const [conversation, messages] = await Promise.all([
      storage.getConversation(tenantId, contactId),
      storage.getRecentMessages(tenantId, contactId, 20),
    ]);
    return res.json({ tenantId, contactId, conversation, messages });
  });

  return router;
}
