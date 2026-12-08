import { ConversationState, ConversationStatus, EscalationRecord, MessageRole, StoredMessage } from "../types";

export interface CleanupPolicy {
  messageDays: number;
  eventDays: number;
  escalationDays: number;
}

export interface CleanupResult {
  deletedMessages: number;
  deletedEvents: number;
  deletedEscalations: number;
}

export interface StorageAdapter {
  readonly persistent: boolean;
  init(): Promise<void>;
  close(): Promise<void>;

  /** Déduplication idempotente d'un événement WhatsApp par (tenantId, eventId). */
  claimEvent(tenantId: string, eventId: string): Promise<boolean>;

  /** Gestion de l'état de la conversation (bot_active | human_handoff). */
  getConversation(tenantId: string, contactId: string): Promise<ConversationState | null>;
  upsertConversation(state: ConversationState): Promise<void>;
  setConversationStatus(
    tenantId: string,
    contactId: string,
    status: ConversationStatus,
    handoffReason?: string
  ): Promise<void>;

  /** Historique des messages d'un contact pour un tenant donné. */
  appendMessage(msg: Omit<StoredMessage, "id" | "createdAt">): Promise<void>;
  getRecentMessages(tenantId: string, contactId: string, limit?: number): Promise<StoredMessage[]>;

  /** Journalisation des escalades humaines. */
  createEscalation(record: Omit<EscalationRecord, "id" | "createdAt" | "resolved">): Promise<EscalationRecord>;
  listEscalations(tenantId?: string, onlyOpen?: boolean): Promise<EscalationRecord[]>;

  /** Purge des données expirées selon la politique de rétention. */
  cleanupExpired(policy: CleanupPolicy): Promise<CleanupResult>;
}
