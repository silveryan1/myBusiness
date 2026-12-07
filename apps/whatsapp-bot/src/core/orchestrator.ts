import { AiProvider } from "../ai";
import { getTenantById } from "../knowledge/registry";
import { TEACHER_TENANT } from "../knowledge/teacher";
import { formatKnowledgeContext, selectRelevantSections } from "../knowledge/selector";
import { logger } from "../logger";
import { StorageAdapter } from "../storage";
import { InboundMessage, ProcessResult } from "../types";
import { WhatsAppSender } from "../whatsapp/client";
import { detectEscalation } from "./escalation";
import { EscalationNotifier } from "./notifier";
import { ContactRateLimiter } from "./rateLimit";

export interface OrchestratorDeps {
  storage: StorageAdapter;
  ai: AiProvider;
  sender: WhatsAppSender;
  rateLimiter?: ContactRateLimiter;
  notifier?: EscalationNotifier;
}

export interface ProcessOptions {
  /** En mode simulateur HTTP/CLI, ne tente pas d'appeler Graph API. */
  simulatorMode?: boolean;
}

function looksEnglish(text: string): boolean {
  const lower = text.toLowerCase();
  return ["hello", "hi ", "payment", "refund", "human", "speak to", "help"].some((w) =>
    lower.includes(w)
  );
}

export class ConversationOrchestrator {
  private readonly storage: StorageAdapter;
  private readonly ai: AiProvider;
  private readonly sender: WhatsAppSender;
  private readonly rateLimiter: ContactRateLimiter;
  private readonly notifier?: EscalationNotifier;

  constructor(deps: OrchestratorDeps) {
    this.storage = deps.storage;
    this.ai = deps.ai;
    this.sender = deps.sender;
    this.rateLimiter = deps.rateLimiter ?? new ContactRateLimiter();
    this.notifier = deps.notifier;
  }

  async processInbound(
    msg: InboundMessage,
    options: ProcessOptions = {}
  ): Promise<ProcessResult> {
    const tenant = getTenantById(msg.tenantId) ?? TEACHER_TENANT;

    // 1. Déduplication idempotente (évite toute double réponse si Meta renvoie le webhook)
    const claimed = await this.storage.claimEvent(tenant.id, msg.messageId);
    if (!claimed) {
      logger.info("Événement dupliqué ignoré", { tenantId: tenant.id, messageId: msg.messageId });
      return { status: "duplicate_ignored" };
    }

    // 2. Vérification du statut de conversation (pause si déjà transférée à un humain)
    const existing = await this.storage.getConversation(tenant.id, msg.from);
    if (existing?.status === "human_handoff") {
      await this.storage.appendMessage({
        tenantId: tenant.id,
        contactId: msg.from,
        role: "user",
        content: msg.text || `[${msg.unsupportedKind ?? "media"}]`,
        externalMessageId: msg.messageId,
      });
      logger.info("Conversation en transfert humain — réponse automatique suspendue", {
        tenantId: tenant.id,
        contactId: msg.from,
      });
      return { status: "handoff_active" };
    }

    // 3. Limitation de débit par contact
    if (!this.rateLimiter.allow(tenant.id, msg.from)) {
      logger.warn("Limitation de débit atteinte", { tenantId: tenant.id, contactId: msg.from });
      return { status: "rate_limited" };
    }

    // Met à jour l'état de la conversation (bot_active)
    await this.storage.upsertConversation({
      tenantId: tenant.id,
      contactId: msg.from,
      contactName: msg.contactName ?? existing?.contactName,
      status: "bot_active",
      updatedAt: new Date().toISOString(),
    });

    // 4. Gestion propre des médias non textuels (vocal, image, vidéo, sticker...)
    if (msg.type === "unsupported") {
      const reply = `Merci pour ton message ! Pour l'instant je lis uniquement les messages texte sur WhatsApp (pas encore les fichiers ${msg.unsupportedKind || "média"}). Peux-tu m'écrire ta question en quelques mots ?`;
      await this.storage.appendMessage({
        tenantId: tenant.id,
        contactId: msg.from,
        role: "user",
        content: `[Média non supporté : ${msg.unsupportedKind || "unknown"}]`,
        externalMessageId: msg.messageId,
      });
      await this.storage.appendMessage({
        tenantId: tenant.id,
        contactId: msg.from,
        role: "assistant",
        content: reply,
      });
      const deliveryMode = await this.deliver(msg, reply, options.simulatorMode);
      return { status: "unsupported_media", replyText: reply, deliveryMode };
    }

    // 5. Contrôle déterministe d'escalade humaine (avant appel IA)
    const escalation = detectEscalation(msg.text, tenant);
    if (escalation) {
      const reply = looksEnglish(msg.text) ? escalation.replyEn : escalation.replyFr;
      await this.storage.appendMessage({
        tenantId: tenant.id,
        contactId: msg.from,
        role: "user",
        content: msg.text,
        externalMessageId: msg.messageId,
      });
      await this.storage.appendMessage({
        tenantId: tenant.id,
        contactId: msg.from,
        role: "assistant",
        content: reply,
      });
      return this.escalateAndDeliver(
        tenant.id,
        msg,
        reply,
        escalation.reason,
        options.simulatorMode
      );
    }

    // 6. Injection ciblée du contexte métier + appel au fournisseur IA
    const history = await this.storage.getRecentMessages(tenant.id, msg.from, 8);
    const historyText = history.map((m) => m.content).join(" ");
    const sections = selectRelevantSections(tenant, msg.text, historyText);
    const knowledgeContext = formatKnowledgeContext(tenant, sections);

    const aiReply = await this.ai.generateReply({
      tenant,
      contactName: msg.contactName,
      userMessage: msg.text,
      history,
      knowledgeContext,
    });

    await this.storage.appendMessage({
      tenantId: tenant.id,
      contactId: msg.from,
      role: "user",
      content: msg.text,
      externalMessageId: msg.messageId,
    });
    await this.storage.appendMessage({
      tenantId: tenant.id,
      contactId: msg.from,
      role: "assistant",
      content: aiReply.text,
    });

    // Si l'IA demande une escalade ([ESCALATE: motif])
    if (aiReply.escalateReason) {
      return this.escalateAndDeliver(
        tenant.id,
        msg,
        aiReply.text,
        aiReply.escalateReason,
        options.simulatorMode
      );
    }

    const deliveryMode = await this.deliver(msg, aiReply.text, options.simulatorMode);
    return { status: "replied", replyText: aiReply.text, deliveryMode };
  }

  private async escalateAndDeliver(
    tenantId: string,
    msg: InboundMessage,
    replyText: string,
    reason: string,
    simulatorMode?: boolean
  ): Promise<ProcessResult> {
    await this.storage.setConversationStatus(tenantId, msg.from, "human_handoff", reason);
    const record = await this.storage.createEscalation({
      tenantId,
      contactId: msg.from,
      contactName: msg.contactName,
      reason,
      triggerMessage: msg.text,
    });
    if (!simulatorMode && this.notifier) {
      await this.notifier.notify(record, msg.phoneNumberId);
    }
    const deliveryMode = await this.deliver(msg, replyText, simulatorMode);
    return {
      status: "escalated",
      replyText,
      escalationReason: reason,
      deliveryMode,
    };
  }

  private async deliver(
    msg: InboundMessage,
    replyText: string,
    simulatorMode?: boolean
  ): Promise<"meta_cloud" | "dry_run" | "simulator"> {
    if (simulatorMode) return "simulator";
    const result = await this.sender.sendText(msg.from, replyText, msg.phoneNumberId);
    return result.mode;
  }
}
