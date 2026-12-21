import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import { AiProvider, AiReplyRequest, AiReplyResponse } from "../src/ai/provider";
import { GeminiProvider } from "../src/ai/gemini";
import { DefaultEscalationNotifier } from "../src/core/notifier";
import { ConversationOrchestrator } from "../src/core/orchestrator";
import { ContactRateLimiter } from "../src/core/rateLimit";
import { selectRelevantSections } from "../src/knowledge/selector";
import { TEACHER_TENANT } from "../src/knowledge/teacher";
import { MemoryStorage } from "../src/storage";
import { MetaWhatsAppClient, SendMessageResult, WhatsAppSender } from "../src/whatsapp/client";
import { parseWhatsAppWebhook } from "../src/whatsapp/parser";
import { verifyMetaSignature, verifyWebhookToken } from "../src/whatsapp/signature";

class FakeAiProvider implements AiProvider {
  readonly name = "fake-ai";
  public lastRequest: AiReplyRequest | null = null;
  public nextResponse: AiReplyResponse = {
    text: "Réponse IA de test",
    usedFallback: false,
  };

  async generateReply(request: AiReplyRequest): Promise<AiReplyResponse> {
    this.lastRequest = request;
    return this.nextResponse;
  }

  async healthCheck(): Promise<boolean> {
    return true;
  }
}

class SpySender implements WhatsAppSender {
  public sent: Array<{ to: string; body: string }> = [];

  async sendText(to: string, body: string): Promise<SendMessageResult> {
    this.sent.push({ to, body });
    return { mode: "dry_run" };
  }
}

describe("WhatsApp Signature & Parser", () => {
  it("valide le verify token en temps constant", () => {
    assert.equal(verifyWebhookToken("secret-123", "secret-123"), true);
    assert.equal(verifyWebhookToken("wrong", "secret-123"), false);
    assert.equal(verifyWebhookToken(undefined, "secret-123"), false);
  });

  it("valide X-Hub-Signature-256 avec HMAC-SHA256", () => {
    const secret = "app-secret-test";
    const raw = Buffer.from('{"object":"whatsapp_business_account"}');
    const sig = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");

    assert.equal(verifyMetaSignature(raw, sig, secret), true);
    assert.equal(verifyMetaSignature(raw, "sha256=deadbeef", secret), false);
    assert.equal(verifyMetaSignature(raw, undefined, secret), false);
  });

  it("parse un payload Meta WhatsApp texte et ignore les statuts", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                metadata: { phone_number_id: "12345" },
                contacts: [{ wa_id: "237699001122", profile: { name: "Junior" } }],
                messages: [
                  { id: "wamid.1", from: "237699001122", timestamp: "1700000000", type: "text", text: { body: "C'est combien le Pass Examen ?" } },
                  { id: "wamid.2", from: "237699001122", timestamp: "1700000005", type: "audio", audio: { id: "a1" } },
                ],
              },
            },
            {
              field: "messages",
              value: { statuses: [{ id: "wamid.0", status: "delivered" }] },
            },
          ],
        },
      ],
    };

    const parsed = parseWhatsAppWebhook(payload, "teacher");
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].tenantId, "teacher");
    assert.equal(parsed[0].contactName, "Junior");
    assert.equal(parsed[0].type, "text");
    assert.equal(parsed[1].type, "unsupported");
    assert.equal(parsed[1].unsupportedKind, "audio");
  });
});

describe("Base de connaissances TEACHER & sélection ciblée", () => {
  it("sélectionne la section tarifs quand l'utilisateur demande les prix", () => {
    const sections = selectRelevantSections(TEACHER_TENANT, "C'est combien l'abonnement Complet ?");
    const ids = sections.map((s) => s.id);
    assert.ok(ids.includes("pricing_payment"));
    const pricing = sections.find((s) => s.id === "pricing_payment");
    assert.ok(pricing?.content.includes("3 500 FCFA"));
    assert.ok(pricing?.content.includes("1 700 FCFA"));
  });
});

describe("ConversationOrchestrator (Pilote TEACHER)", () => {
  it("déduplique les événements identiques sans double réponse", async () => {
    const storage = new MemoryStorage();
    const ai = new FakeAiProvider();
    const sender = new SpySender();
    const orchestrator = new ConversationOrchestrator({ storage, ai, sender });

    const msg = {
      messageId: "wamid.dup.1",
      tenantId: "teacher",
      from: "237677112233",
      contactName: "Amina",
      type: "text" as const,
      text: "Bonjour TEACHER",
      timestamp: new Date().toISOString(),
    };

    const first = await orchestrator.processInbound(msg);
    const second = await orchestrator.processInbound(msg);

    assert.equal(first.status, "replied");
    assert.equal(second.status, "duplicate_ignored");
    assert.equal(sender.sent.length, 1);
  });

  it("conserve le fil de conversation entre plusieurs échanges", async () => {
    const storage = new MemoryStorage();
    const ai = new FakeAiProvider();
    const sender = new SpySender();
    const orchestrator = new ConversationOrchestrator({ storage, ai, sender });

    await orchestrator.processInbound({
      messageId: "m1",
      tenantId: "teacher",
      from: "237677112233",
      type: "text",
      text: "Je suis en Terminale C",
      timestamp: new Date().toISOString(),
    });

    await orchestrator.processInbound({
      messageId: "m2",
      tenantId: "teacher",
      from: "237677112233",
      type: "text",
      text: "Vous avez les épreuves de maths ?",
      timestamp: new Date().toISOString(),
    });

    assert.ok(ai.lastRequest);
    assert.equal(ai.lastRequest.history.length, 2);
    assert.equal(ai.lastRequest.history[0].content, "Je suis en Terminale C");
  });

  it("escalade un incident de paiement tout en gardant le chat actif sans mise en pause", async () => {
    const storage = new MemoryStorage();
    const ai = new FakeAiProvider();
    const sender = new SpySender();
    const orchestrator = new ConversationOrchestrator({ storage, ai, sender });

    const res1 = await orchestrator.processInbound({
      messageId: "pay1",
      tenantId: "teacher",
      from: "237690000001",
      contactName: "Paul",
      type: "text",
      text: "J'ai payé mais mon compte Premium n'est pas activé",
      timestamp: new Date().toISOString(),
    });

    assert.equal(res1.status, "escalated");
    assert.equal(sender.sent.length, 1);
    assert.ok(!res1.replyText?.includes("en pause"));

    const res2 = await orchestrator.processInbound({
      messageId: "pay2",
      tenantId: "teacher",
      from: "237690000001",
      type: "text",
      text: "Quels sont les examens disponibles ?",
      timestamp: new Date().toISOString(),
    });

    assert.equal(res2.status, "replied");
    assert.equal(sender.sent.length, 2);

    const escalations = await storage.listEscalations("teacher", true);
    assert.equal(escalations.length, 1);
    assert.equal(escalations[0].contactId, "237690000001");
  });

  it("gère la balise [ESCALATE: ...] renvoyée par l'IA", async () => {
    const storage = new MemoryStorage();
    const ai = new FakeAiProvider();
    ai.nextResponse = {
      text: "Merci pour ce signalement, un responsable va vérifier le corrigé. [ESCALATE: Erreur signalée dans un corrigé]",
      usedFallback: false,
      escalateReason: "Erreur signalée dans un corrigé",
    };
    const sender = new SpySender();
    const orchestrator = new ConversationOrchestrator({ storage, ai, sender });

    const res = await orchestrator.processInbound({
      messageId: "err1",
      tenantId: "teacher",
      from: "237690000002",
      type: "text",
      text: "La question 3 du BAC C 2023 a une faute",
      timestamp: new Date().toISOString(),
    });

    assert.equal(res.status, "escalated");
    assert.equal(res.escalationReason, "Erreur signalée dans un corrigé");
  });

  it("renvoie une réponse de repli propre si GEMINI_API_KEY est absente", async () => {
    const storage = new MemoryStorage();
    const gemini = new GeminiProvider("", "gemini-3.5-flash-lite");
    const sender = new MetaWhatsAppClient({
      verifyToken: "t",
      accessToken: "",
      phoneNumberId: "",
      appSecret: "",
      graphVersion: "v23.0",
    });
    const orchestrator = new ConversationOrchestrator({ storage, ai: gemini, sender });

    const res = await orchestrator.processInbound({
      messageId: "fb1",
      tenantId: "teacher",
      from: "237690000003",
      type: "text",
      text: "Bonjour comment télécharger TEACHER ?",
      timestamp: new Date().toISOString(),
    });

    assert.equal(res.status, "replied");
    assert.equal(res.deliveryMode, "dry_run");
    assert.ok(res.replyText?.includes("https://teacher-examens.web.app"));
  });

  it("applique la limitation de débit par contact", async () => {
    const storage = new MemoryStorage();
    const ai = new FakeAiProvider();
    const sender = new SpySender();
    const rateLimiter = new ContactRateLimiter(2, 60_000);
    const orchestrator = new ConversationOrchestrator({ storage, ai, sender, rateLimiter });

    const r1 = await orchestrator.processInbound({
      messageId: "rl1",
      tenantId: "teacher",
      from: "237699999999",
      type: "text",
      text: "msg 1",
      timestamp: new Date().toISOString(),
    });
    const r2 = await orchestrator.processInbound({
      messageId: "rl2",
      tenantId: "teacher",
      from: "237699999999",
      type: "text",
      text: "msg 2",
      timestamp: new Date().toISOString(),
    });
    const r3 = await orchestrator.processInbound({
      messageId: "rl3",
      tenantId: "teacher",
      from: "237699999999",
      type: "text",
      text: "msg 3",
      timestamp: new Date().toISOString(),
    });

    assert.equal(r1.status, "replied");
    assert.equal(r2.status, "replied");
    assert.equal(r3.status, "rate_limited");
  });

  it("envoie une alerte WhatsApp au responsable lors d'une escalade client", async () => {
    const storage = new MemoryStorage();
    const ai = new FakeAiProvider();
    const sender = new SpySender();
    const notifier = new DefaultEscalationNotifier({
      adminWhatsapp: "237690891052",
      sender,
    });
    const orchestrator = new ConversationOrchestrator({ storage, ai, sender, notifier });

    const res = await orchestrator.processInbound({
      messageId: "esc-alert-1",
      tenantId: "teacher",
      from: "237655001122",
      contactName: "Boris",
      type: "text",
      text: "Je veux parler à un responsable",
      timestamp: new Date().toISOString(),
    });

    assert.equal(res.status, "escalated");
    assert.equal(sender.sent.length, 2);
    assert.equal(sender.sent[0].to, "237690891052");
    assert.ok(sender.sent[0].body.includes("Escalade TEACHER"));
    assert.equal(sender.sent[1].to, "237655001122");
  });

  it("n'envoie pas de double alerte si le responsable déclenche lui-même une escalade", async () => {
    const storage = new MemoryStorage();
    const ai = new FakeAiProvider();
    const sender = new SpySender();
    const notifier = new DefaultEscalationNotifier({
      adminWhatsapp: "+237 690 89 10 52",
      sender,
    });
    const orchestrator = new ConversationOrchestrator({ storage, ai, sender, notifier });

    await orchestrator.processInbound({
      messageId: "esc-self-1",
      tenantId: "teacher",
      from: "237690891052",
      type: "text",
      text: "Je veux parler à un humain",
      timestamp: new Date().toISOString(),
    });

    assert.equal(sender.sent.length, 1);
    assert.equal(sender.sent[0].to, "237690891052");
  });
});
