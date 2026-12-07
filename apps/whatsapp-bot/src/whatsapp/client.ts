import { AppConfig } from "../config";
import { logger } from "../logger";

export interface SendMessageResult {
  mode: "meta_cloud" | "dry_run";
  externalMessageId?: string;
}

export interface WhatsAppSender {
  sendText(to: string, body: string, phoneNumberIdOverride?: string): Promise<SendMessageResult>;
}

export class MetaWhatsAppClient implements WhatsAppSender {
  private readonly accessToken: string;
  private readonly phoneNumberId: string;
  private readonly graphVersion: string;

  constructor(config: AppConfig["whatsapp"]) {
    this.accessToken = config.accessToken;
    this.phoneNumberId = config.phoneNumberId;
    this.graphVersion = config.graphVersion;
  }

  async sendText(
    to: string,
    body: string,
    phoneNumberIdOverride?: string
  ): Promise<SendMessageResult> {
    const phoneId = phoneNumberIdOverride || this.phoneNumberId;
    if (!this.accessToken || !phoneId) {
      logger.info("WhatsApp dry-run (Meta non configuré)", { to, body });
      return { mode: "dry_run" };
    }

    const url = `https://graph.facebook.com/${this.graphVersion}/${phoneId}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Meta WhatsApp API error (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as { messages?: Array<{ id?: string }> };
    const externalMessageId = json.messages?.[0]?.id;
    return { mode: "meta_cloud", externalMessageId };
  }
}
