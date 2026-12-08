-- Schéma PostgreSQL / Supabase dédié à WhatsApp AI Business (séparé de TEACHER)
-- Exécuter dans Supabase SQL Editor si vous souhaitez préparer les tables à l'avance
-- (PostgresStorage les crée aussi automatiquement au démarrage).

CREATE TABLE IF NOT EXISTS wa_processed_events (
  tenant_id  TEXT NOT NULL,
  event_id   TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, event_id)
);

CREATE TABLE IF NOT EXISTS wa_conversations (
  tenant_id      TEXT NOT NULL,
  contact_id     TEXT NOT NULL,
  contact_name   TEXT,
  status         TEXT NOT NULL DEFAULT 'bot_active',
  handoff_reason TEXT,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, contact_id)
);

CREATE TABLE IF NOT EXISTS wa_messages (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           TEXT NOT NULL,
  contact_id          TEXT NOT NULL,
  role                TEXT NOT NULL,
  content             TEXT NOT NULL,
  external_message_id TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_messages_lookup
  ON wa_messages (tenant_id, contact_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_wa_messages_created_at
  ON wa_messages (created_at);

CREATE INDEX IF NOT EXISTS idx_wa_processed_events_created_at
  ON wa_processed_events (created_at);

CREATE TABLE IF NOT EXISTS wa_escalations (
  id              UUID PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  contact_id      TEXT NOT NULL,
  contact_name    TEXT,
  reason          TEXT NOT NULL,
  trigger_message TEXT NOT NULL,
  resolved        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_escalations_tenant
  ON wa_escalations (tenant_id, resolved, created_at DESC);
