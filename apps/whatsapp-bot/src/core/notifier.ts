import { logger } from "../logger";
import { EscalationRecord } from "../types";
import { WhatsAppSender } from "../whatsapp/client";

export interface EscalationNotifier {
  notify(record: EscalationRecord, phoneNumberId?: string): Promise<void>;
}

export interface NotifierOptions {
  adminWhatsapp?: string;
  webhookUrl?: string;
  sender?: WhatsAppSender;
}

function normalizeDigits(phone: string): string {
  return phone.replace(/[^\d]/g, "");
}

/**
 * Notifie le responsable lorsqu'une conversation bascule en transfert humain.
 * Tolérant aux pannes : une erreur d'alerte ne bloque jamais la réponse au client.
 */
export class DefaultEscalationNotifier implements EscalationNotifier {
  private readonly adminWhatsapp: string;
  private readonly webhookUrl: string;
  private readonly sender?: WhatsAppSender;

  constructor(options: NotifierOptions) {
    this.adminWhatsapp = normalizeDigits(options.adminWhatsapp || "");
    this.webhookUrl = (options.webhookUrl || "").trim();
    this.sender = options.sender;
  }

  async notify(record: EscalationRecord, phoneNumberId?: string): Promise<void> {
    logger.warn("Escalade humaine créée", {
      escalationId: record.id,
      tenantId: record.tenantId,
      contactId: record.contactId,
      reason: record.reason,
    });

    if (
      this.adminWhatsapp &&
      this.sender &&
      this.adminWhatsapp !== normalizeDigits(record.contactId)
    ) {
      const msg = [
        `🚨 *Escalade ${record.tenantId.toUpperCase()}*`,
        `Client : ${record.contactName ? `${record.contactName} (${record.contactId})` : record.contactId}`,
        `Motif : ${record.reason}`,
        `Message : "${record.triggerMessage.slice(0, 220)}"`,
        `Le bot est en pause sur cette conversation.`,
      ].join("\n");

      try {
        await this.sender.sendText(this.adminWhatsapp, msg, phoneNumberId);
      } catch (err: unknown) {
        logger.error("Échec envoi alerte WhatsApp admin", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (this.webhookUrl) {
      try {
        await fetch(this.webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record),
        });
      } catch (err: unknown) {
        logger.error("Échec envoi webhook d'alerte", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }
}
