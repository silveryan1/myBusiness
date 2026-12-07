import { resolveTenantByPhoneNumberId } from "../knowledge/registry";
import { InboundMessage } from "../types";

export function parseWhatsAppWebhook(
  payload: any,
  defaultTenantId: string
): InboundMessage[] {
  if (!payload || payload.object !== "whatsapp_business_account") {
    return [];
  }

  const messages: InboundMessage[] = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field && change.field !== "messages") continue;
      const value = change.value;
      if (!value || !Array.isArray(value.messages)) continue;

      const phoneNumberId: string | undefined = value.metadata?.phone_number_id;
      const tenant = resolveTenantByPhoneNumberId(phoneNumberId, defaultTenantId);

      const contactNames = new Map<string, string>();
      for (const contact of value.contacts || []) {
        if (contact.wa_id && contact.profile?.name) {
          contactNames.set(String(contact.wa_id), String(contact.profile.name));
        }
      }

      for (const msg of value.messages) {
        const from = String(msg.from || "");
        const messageId = String(msg.id || "");
        if (!from || !messageId) continue;

        const contactName = contactNames.get(from);
        const timestamp = msg.timestamp
          ? new Date(Number(msg.timestamp) * 1000).toISOString()
          : new Date().toISOString();

        if (msg.type === "text" && msg.text?.body) {
          messages.push({
            messageId,
            tenantId: tenant.id,
            phoneNumberId,
            from,
            contactName,
            type: "text",
            text: String(msg.text.body).trim(),
            timestamp,
          });
        } else {
          messages.push({
            messageId,
            tenantId: tenant.id,
            phoneNumberId,
            from,
            contactName,
            type: "unsupported",
            text: "",
            unsupportedKind: String(msg.type || "unknown"),
            timestamp,
          });
        }
      }
    }
  }
  return messages;
}
