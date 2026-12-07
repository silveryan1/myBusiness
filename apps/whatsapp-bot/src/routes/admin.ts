import crypto from "crypto";
import { NextFunction, Request, Response, Router } from "express";
import { AppConfig } from "../config";
import { listTenants } from "../knowledge/registry";
import { StorageAdapter } from "../storage";

function requireAdmin(adminToken: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const auth = req.header("authorization") || "";
    const provided = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (
      !adminToken ||
      !provided ||
      provided.length !== adminToken.length ||
      !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(adminToken))
    ) {
      return res.status(401).json({ error: "Non autorisé" });
    }
    return next();
  };
}

export function createAdminRouter(config: AppConfig, storage: StorageAdapter): Router {
  const router = Router();
  router.use(requireAdmin(config.adminToken));

  router.get("/status", (_req, res) => {
    res.json({
      status: "running",
      uptime: process.uptime(),
      persistentStorage: storage.persistent,
      defaultTenantId: config.defaultTenantId,
      metaConfigured: Boolean(config.whatsapp.accessToken && config.whatsapp.phoneNumberId),
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/tenants", (_req, res) => {
    res.json({
      tenants: listTenants().map((t) => ({
        id: t.id,
        name: t.name,
        tagline: t.tagline,
        languages: t.languages,
        sectionsCount: t.sections.length,
      })),
    });
  });

  router.get("/escalations", async (req, res) => {
    const tenantId = req.query.tenantId ? String(req.query.tenantId) : undefined;
    const onlyOpen = req.query.onlyOpen === "true";
    const escalations = await storage.listEscalations(tenantId, onlyOpen);
    res.json({ escalations });
  });

  router.post("/conversations/:contactId/resume", async (req, res) => {
    const tenantId = String(req.body?.tenantId || config.defaultTenantId);
    const contactId = String(req.params.contactId);
    await storage.setConversationStatus(tenantId, contactId, "bot_active");
    res.json({ success: true, tenantId, contactId, status: "bot_active" });
  });

  return router;
}
