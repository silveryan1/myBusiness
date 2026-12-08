import crypto from "crypto";
import { Pool } from "pg";
import { logger } from "../logger";
import { ConversationState, ConversationStatus, EscalationRecord, StoredMessage } from "../types";
import { CleanupPolicy, CleanupResult, StorageAdapter } from "./interface";

export class PostgresStorage implements StorageAdapter {
  readonly persistent = true;
  private readonly pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: false },
      max: process.env.VERCEL === "1" ? 2 : 5,
      idleTimeoutMillis: 10000,
    });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS wa_processed_events (
        tenant_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (tenant_id, event_id)
      );

      CREATE TABLE IF NOT EXISTS wa_conversations (
        tenant_id TEXT NOT NULL,
        contact_id TEXT NOT NULL,
        contact_name TEXT,
        status TEXT NOT NULL DEFAULT 'bot_active',
        handoff_reason TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (tenant_id, contact_id)
      );

      CREATE TABLE IF NOT EXISTS wa_messages (
        id BIGSERIAL PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        contact_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        external_message_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_wa_messages_lookup
        ON wa_messages (tenant_id, contact_id, id DESC);
      CREATE INDEX IF NOT EXISTS idx_wa_messages_created_at
        ON wa_messages (created_at);
      CREATE INDEX IF NOT EXISTS idx_wa_processed_events_created_at
        ON wa_processed_events (created_at);

      CREATE TABLE IF NOT EXISTS wa_escalations (
        id UUID PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        contact_id TEXT NOT NULL,
        contact_name TEXT,
        reason TEXT NOT NULL,
        trigger_message TEXT NOT NULL,
        resolved BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_wa_escalations_tenant
        ON wa_escalations (tenant_id, resolved, created_at DESC);
    `);
    logger.info("PostgreSQL / Supabase schema initialisé");
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async claimEvent(tenantId: string, eventId: string): Promise<boolean> {
    const r = await this.pool.query(
      `INSERT INTO wa_processed_events (tenant_id, event_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING event_id`,
      [tenantId, eventId]
    );
    return r.rowCount === 1;
  }

  async getConversation(tenantId: string, contactId: string): Promise<ConversationState | null> {
    const r = await this.pool.query(
      `SELECT tenant_id, contact_id, contact_name, status, handoff_reason, updated_at
       FROM wa_conversations WHERE tenant_id = $1 AND contact_id = $2`,
      [tenantId, contactId]
    );
    const row = r.rows[0];
    if (!row) return null;
    return {
      tenantId: row.tenant_id,
      contactId: row.contact_id,
      contactName: row.contact_name ?? undefined,
      status: row.status as ConversationStatus,
      handoffReason: row.handoff_reason ?? undefined,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async upsertConversation(state: ConversationState): Promise<void> {
    await this.pool.query(
      `INSERT INTO wa_conversations (tenant_id, contact_id, contact_name, status, handoff_reason, updated_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (tenant_id, contact_id)
       DO UPDATE SET contact_name = COALESCE($3, wa_conversations.contact_name),
                     status = $4,
                     handoff_reason = $5,
                     updated_at = NOW()`,
      [state.tenantId, state.contactId, state.contactName ?? null, state.status, state.handoffReason ?? null]
    );
  }

  async setConversationStatus(
    tenantId: string,
    contactId: string,
    status: ConversationStatus,
    handoffReason?: string
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO wa_conversations (tenant_id, contact_id, status, handoff_reason, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (tenant_id, contact_id)
       DO UPDATE SET status = $3, handoff_reason = $4, updated_at = NOW()`,
      [tenantId, contactId, status, status === "human_handoff" ? (handoffReason ?? null) : null]
    );
  }

  async appendMessage(msg: Omit<StoredMessage, "id" | "createdAt">): Promise<void> {
    await this.pool.query(
      `INSERT INTO wa_messages (tenant_id, contact_id, role, content, external_message_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [msg.tenantId, msg.contactId, msg.role, msg.content, msg.externalMessageId ?? null]
    );
  }

  async getRecentMessages(tenantId: string, contactId: string, limit = 10): Promise<StoredMessage[]> {
    const r = await this.pool.query(
      `SELECT id, tenant_id, contact_id, role, content, external_message_id, created_at
       FROM wa_messages
       WHERE tenant_id = $1 AND contact_id = $2
       ORDER BY id DESC
       LIMIT $3`,
      [tenantId, contactId, limit]
    );
    return r.rows
      .reverse()
      .map((row) => ({
        id: Number(row.id),
        tenantId: row.tenant_id,
        contactId: row.contact_id,
        role: row.role,
        content: row.content,
        externalMessageId: row.external_message_id ?? undefined,
        createdAt: new Date(row.created_at).toISOString(),
      }));
  }

  async createEscalation(
    record: Omit<EscalationRecord, "id" | "createdAt" | "resolved">
  ): Promise<EscalationRecord> {
    const id = crypto.randomUUID();
    const r = await this.pool.query(
      `INSERT INTO wa_escalations (id, tenant_id, contact_id, contact_name, reason, trigger_message, resolved)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE)
       RETURNING id, tenant_id, contact_id, contact_name, reason, trigger_message, resolved, created_at`,
      [id, record.tenantId, record.contactId, record.contactName ?? null, record.reason, record.triggerMessage]
    );
    const row = r.rows[0];
    return {
      id: row.id,
      tenantId: row.tenant_id,
      contactId: row.contact_id,
      contactName: row.contact_name ?? undefined,
      reason: row.reason,
      triggerMessage: row.trigger_message,
      resolved: row.resolved,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  async listEscalations(tenantId?: string, onlyOpen = false): Promise<EscalationRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (tenantId) {
      params.push(tenantId);
      clauses.push(`tenant_id = $${params.length}`);
    }
    if (onlyOpen) {
      clauses.push(`resolved = FALSE`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const r = await this.pool.query(
      `SELECT id, tenant_id, contact_id, contact_name, reason, trigger_message, resolved, created_at
       FROM wa_escalations ${where} ORDER BY created_at DESC LIMIT 100`,
      params
    );
    return r.rows.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      contactId: row.contact_id,
      contactName: row.contact_name ?? undefined,
      reason: row.reason,
      triggerMessage: row.trigger_message,
      resolved: row.resolved,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async cleanupExpired(policy: CleanupPolicy): Promise<CleanupResult> {
    const [msgRes, evtRes, escRes] = await Promise.all([
      this.pool.query(
        `DELETE FROM wa_messages WHERE created_at < NOW() - make_interval(days => $1)`,
        [policy.messageDays]
      ),
      this.pool.query(
        `DELETE FROM wa_processed_events WHERE created_at < NOW() - make_interval(days => $1)`,
        [policy.eventDays]
      ),
      this.pool.query(
        `DELETE FROM wa_escalations WHERE resolved = TRUE AND created_at < NOW() - make_interval(days => $1)`,
        [policy.escalationDays]
      ),
    ]);
    return {
      deletedMessages: msgRes.rowCount ?? 0,
      deletedEvents: evtRes.rowCount ?? 0,
      deletedEscalations: escRes.rowCount ?? 0,
    };
  }
}
