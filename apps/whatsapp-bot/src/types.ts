export type MessageRole = "user" | "assistant" | "system";

export type ConversationStatus = "bot_active" | "human_handoff";

export interface InboundMessage {
  messageId: string;
  tenantId: string;
  phoneNumberId?: string;
  from: string;
  contactName?: string;
  type: "text" | "unsupported";
  text: string;
  unsupportedKind?: string;
  timestamp: string;
}

export interface StoredMessage {
  id?: number;
  tenantId: string;
  contactId: string;
  role: MessageRole;
  content: string;
  externalMessageId?: string;
  createdAt: string;
}

export interface ConversationState {
  tenantId: string;
  contactId: string;
  contactName?: string;
  status: ConversationStatus;
  handoffReason?: string;
  updatedAt: string;
}

export interface EscalationRecord {
  id: string;
  tenantId: string;
  contactId: string;
  contactName?: string;
  reason: string;
  triggerMessage: string;
  createdAt: string;
  resolved: boolean;
}

export interface ProcessResult {
  status:
    | "replied"
    | "duplicate_ignored"
    | "handoff_active"
    | "escalated"
    | "rate_limited"
    | "unsupported_media";
  replyText?: string;
  escalationReason?: string;
  deliveryMode?: "meta_cloud" | "dry_run" | "simulator";
}
