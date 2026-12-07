import crypto from "crypto";
import { ConversationState, ConversationStatus, EscalationRecord, StoredMessage } from "../types";
import { StorageAdapter } from "./interface";

export class MemoryStorage implements StorageAdapter {
  readonly persistent = false;
  private events = new Set<string>();
  private conversations = new Map<string, ConversationState>();
  private messages = new Map<string, StoredMessage[]>();
  private escalations: EscalationRecord[] = [];
  private msgSeq = 0;

  private key(tenantId: string, contactId: string): string {
    return `${tenantId}::${contactId}`;
  }

  async init(): Promise<void> {}
  async close(): Promise<void> {}

  async claimEvent(tenantId: string, eventId: string): Promise<boolean> {
    const k = `${tenantId}::${eventId}`;
    if (this.events.has(k)) return false;
    this.events.add(k);
    return true;
  }

  async getConversation(tenantId: string, contactId: string): Promise<ConversationState | null> {
    return this.conversations.get(this.key(tenantId, contactId)) ?? null;
  }

  async upsertConversation(state: ConversationState): Promise<void> {
    this.conversations.set(this.key(state.tenantId, state.contactId), { ...state });
  }

  async setConversationStatus(
    tenantId: string,
    contactId: string,
    status: ConversationStatus,
    handoffReason?: string
  ): Promise<void> {
    const k = this.key(tenantId, contactId);
    const existing = this.conversations.get(k);
    this.conversations.set(k, {
      tenantId,
      contactId,
      contactName: existing?.contactName,
      status,
      handoffReason: status === "human_handoff" ? handoffReason : undefined,
      updatedAt: new Date().toISOString(),
    });
  }

  async appendMessage(msg: Omit<StoredMessage, "id" | "createdAt">): Promise<void> {
    const k = this.key(msg.tenantId, msg.contactId);
    const list = this.messages.get(k) ?? [];
    list.push({
      ...msg,
      id: ++this.msgSeq,
      createdAt: new Date().toISOString(),
    });
    this.messages.set(k, list);
  }

  async getRecentMessages(tenantId: string, contactId: string, limit = 10): Promise<StoredMessage[]> {
    const list = this.messages.get(this.key(tenantId, contactId)) ?? [];
    return list.slice(-limit);
  }

  async createEscalation(
    record: Omit<EscalationRecord, "id" | "createdAt" | "resolved">
  ): Promise<EscalationRecord> {
    const created: EscalationRecord = {
      ...record,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      resolved: false,
    };
    this.escalations.unshift(created);
    return created;
  }

  async listEscalations(tenantId?: string, onlyOpen = false): Promise<EscalationRecord[]> {
    return this.escalations.filter((e) => {
      if (tenantId && e.tenantId !== tenantId) return false;
      if (onlyOpen && e.resolved) return false;
      return true;
    });
  }
}
