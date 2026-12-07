import { Request, Response, Router } from "express";
import { AppConfig } from "../config";
import { ConversationOrchestrator } from "../core/orchestrator";
import { logger } from "../logger";
import { parseWhatsAppWebhook } from "../whatsapp/parser";
import { verifyMetaSignature, verifyWebhookToken } from "../whatsapp/signature";

export interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

export function createWebhookRouter(
  config: AppConfig,
  orchestrator: ConversationOrchestrator
): Router {
  const router = Router();

  router.get("/", (req: Request, res: Response) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (mode === "subscribe" && verifyWebhookToken(token, config.whatsapp.verifyToken)) {
      logger.info("Webhook WhatsApp vérifié");
      return res.status(200).send(String(challenge ?? ""));
    }
    logger.warn("Échec vérification webhook WhatsApp");
    return res.status(403).send("Forbidden");
  });

  router.post("/", async (req: RawBodyRequest, res: Response) => {
    const sig = req.header("x-hub-signature-256");
    if (!verifyMetaSignature(req.rawBody, sig, config.whatsapp.appSecret)) {
      logger.warn("Signature Meta X-Hub-Signature-256 invalide");
      return res.status(401).json({ error: "Invalid signature" });
    }

    const inbound = parseWhatsAppWebhook(req.body, config.defaultTenantId);
    const processBatch = async () => {
      for (const msg of inbound) {
        try {
          await orchestrator.processInbound(msg);
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          logger.error("Erreur traitement message WhatsApp", {
            messageId: msg.messageId,
            tenantId: msg.tenantId,
            error: message,
          });
        }
      }
    };

    // En mode serverless (Vercel), attendre la fin du traitement avant de clore la réponse HTTP
    if (process.env.VERCEL === "1") {
      if (inbound.length) {
        await processBatch();
      }
      return res.status(200).send("EVENT_RECEIVED");
    }

    // Accusé de réception rapide exigé par Meta Cloud API sur serveur persistant
    res.status(200).send("EVENT_RECEIVED");

    if (inbound.length) {
      void processBatch();
    }
  });

  return router;
}
