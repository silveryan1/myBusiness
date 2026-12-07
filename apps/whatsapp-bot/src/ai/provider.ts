import { TenantConfig } from "../knowledge/types";
import { StoredMessage } from "../types";

export interface AiReplyRequest {
  tenant: TenantConfig;
  contactName?: string;
  userMessage: string;
  history: StoredMessage[];
  knowledgeContext: string;
}

export interface AiReplyResponse {
  text: string;
  usedFallback: boolean;
  escalateReason?: string;
}

export interface AiProvider {
  readonly name: string;
  generateReply(request: AiReplyRequest): Promise<AiReplyResponse>;
  healthCheck(): Promise<boolean>;
}
