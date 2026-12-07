export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProd: boolean;
  defaultTenantId: string;
  enableSimulator: boolean;
  whatsapp: {
    verifyToken: string;
    accessToken: string;
    phoneNumberId: string;
    appSecret: string;
    graphVersion: string;
  };
  ai: {
    provider: string;
    geminiApiKey: string;
    geminiModel: string;
  };
  databaseUrl: string;
  adminToken: string;
  alerts: {
    adminWhatsapp: string;
    webhookUrl: string;
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV || "development";
  const isProd = nodeEnv === "production";
  const adminToken = env.ADMIN_TOKEN || (isProd ? "" : "dev-admin-token-change-me-at-least-24-chars");
  const verifyToken = env.WHATSAPP_VERIFY_TOKEN || (isProd ? "" : "dev-verify-token");

  if (isProd) {
    if (!verifyToken) throw new Error("WHATSAPP_VERIFY_TOKEN est requis en production.");
    if (!adminToken || adminToken.length < 24) {
      throw new Error("ADMIN_TOKEN doit contenir au moins 24 caractères en production.");
    }
    if (!env.DATABASE_URL) {
      throw new Error("DATABASE_URL est requis en production pour la persistance Supabase/PostgreSQL.");
    }
  }

  return {
    port: Number(env.PORT || 3002),
    nodeEnv,
    isProd,
    defaultTenantId: env.DEFAULT_TENANT_ID || "teacher",
    enableSimulator: env.ENABLE_SIMULATOR ? env.ENABLE_SIMULATOR === "true" : !isProd,
    whatsapp: {
      verifyToken,
      accessToken: env.WHATSAPP_ACCESS_TOKEN || "",
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || "",
      appSecret: env.WHATSAPP_APP_SECRET || "",
      graphVersion: env.WHATSAPP_GRAPH_VERSION || "v23.0",
    },
    ai: {
      provider: env.AI_PROVIDER || "gemini",
      geminiApiKey: env.GEMINI_API_KEY || "",
      geminiModel: env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    },
    databaseUrl: env.DATABASE_URL || "",
    adminToken,
    alerts: {
      adminWhatsapp: env.ADMIN_ALERT_WHATSAPP || "",
      webhookUrl: env.ALERT_WEBHOOK_URL || "",
    },
  };
}
