import "dotenv/config";
import type { IncomingMessage, ServerResponse } from "node:http";
import express from "express";
import { createAiProvider } from "./ai";
import { loadConfig } from "./config";
import { DefaultEscalationNotifier } from "./core/notifier";
import { ConversationOrchestrator } from "./core/orchestrator";
import { logger } from "./logger";
import { createAdminRouter } from "./routes/admin";
import { createSimulatorRouter } from "./routes/simulator";
import { createWebhookRouter, RawBodyRequest } from "./routes/webhook";
import { createStorage } from "./storage";
import { MetaWhatsAppClient } from "./whatsapp/client";

export async function createServer() {
  const config = loadConfig();
  const storage = createStorage(config);
  await storage.init();

  const ai = createAiProvider(config);
  const sender = new MetaWhatsAppClient(config.whatsapp);
  const notifier = new DefaultEscalationNotifier({
    adminWhatsapp: config.alerts.adminWhatsapp,
    webhookUrl: config.alerts.webhookUrl,
    sender,
  });
  const orchestrator = new ConversationOrchestrator({ storage, ai, sender, notifier });

  const app = express();
  app.disable("x-powered-by");
  app.use(
    express.json({
      limit: "512kb",
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  app.get("/", (_req, res) => {
    res.json({
      service: "WhatsApp AI Business Bot",
      pilotTenant: config.defaultTenantId,
      status: "ok",
      simulatorEnabled: config.enableSimulator,
      metaConfigured: Boolean(config.whatsapp.accessToken && config.whatsapp.phoneNumberId),
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      uptime: process.uptime(),
      persistentStorage: storage.persistent,
      aiProvider: ai.name,
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/webhook", createWebhookRouter(config, orchestrator));
  app.use("/admin", createAdminRouter(config, storage));

  if (config.enableSimulator) {
    app.use("/simulate", createSimulatorRouter(config, orchestrator, storage));
    logger.info("Simulateur local activé sur /simulate/message");
  }

  if (config.isProd && !config.whatsapp.appSecret) {
    logger.warn("WHATSAPP_APP_SECRET absent — vérification HMAC webhook désactivée en attente de config Meta");
  }

  return { app, config, storage, ai, orchestrator };
}

async function main() {
  const { app, config, storage, ai } = await createServer();
  const aiOk = await ai.healthCheck();
  if (!aiOk) {
    logger.warn("Fournisseur IA indisponible au démarrage — mode repli actif");
  }

  const server = app.listen(config.port, () => {
    logger.info("Serveur WhatsApp AI Bot démarré", {
      port: config.port,
      tenant: config.defaultTenantId,
      simulator: config.enableSimulator,
    });
  });

  const cleanupTimer = setInterval(() => {
    storage.cleanupExpired(config.retention).catch((err) => {
      logger.warn("Erreur purge périodique", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }, 24 * 60 * 60 * 1000);
  cleanupTimer.unref();

  const shutdown = async () => {
    logger.info("Arrêt du serveur...");
    clearInterval(cleanupTimer);
    server.close();
    await storage.close();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (require.main === module) {
  main().catch((err) => {
    logger.error("Erreur fatale au démarrage", { error: err instanceof Error ? err.message : String(err) });
    process.exit(1);
  });
}

let serverlessPromise: ReturnType<typeof createServer> | null = null;

function getServerlessServer() {
  if (!serverlessPromise) {
    serverlessPromise = createServer().catch((err) => {
      serverlessPromise = null;
      throw err;
    });
  }
  return serverlessPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const { app } = await getServerlessServer();
  return app(req as never, res as never);
}
