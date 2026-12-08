import assert from "node:assert/strict";
import crypto from "node:crypto";
import { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import express from "express";
import { AiProvider, AiReplyRequest, AiReplyResponse } from "../src/ai/provider";
import { loadConfig } from "../src/config";
import { ConversationOrchestrator } from "../src/core/orchestrator";
import { createAdminRouter } from "../src/routes/admin";
import { createSimulatorRouter } from "../src/routes/simulator";
import { createWebhookRouter, RawBodyRequest } from "../src/routes/webhook";
import { MemoryStorage } from "../src/storage";
import { WhatsAppSender } from "../src/whatsapp/client";

class StubAi implements AiProvider {
  readonly name = "stub-ai";
  async generateReply(req: AiReplyRequest): Promise<AiReplyResponse> {
    return {
      text: `Réponse TEACHER pour: ${req.userMessage}`,
      usedFallback: false,
    };
  }
  async healthCheck(): Promise<boolean> {
    return true;
  }
}

class StubSender implements WhatsAppSender {
  async sendText() {
    return { mode: "dry_run" as const };
  }
}

describe("Routes HTTP Express (webhook, simulateur, admin)", () => {
  let baseUrl = "";
  let closeServer: () => Promise<void>;
  let storage: MemoryStorage;
  const adminToken = "test-admin-token-at-least-24-chars";
  const verifyToken = "verify-token-test";
  const appSecret = "secret-hmac-test";

  before(async () => {
    const config = loadConfig({
      NODE_ENV: "development",
      PORT: "0",
      DEFAULT_TENANT_ID: "teacher",
      ENABLE_SIMULATOR: "true",
      WHATSAPP_VERIFY_TOKEN: verifyToken,
      WHATSAPP_APP_SECRET: appSecret,
      ADMIN_TOKEN: adminToken,
    });
    storage = new MemoryStorage();
    await storage.init();
    const orchestrator = new ConversationOrchestrator({
      storage,
      ai: new StubAi(),
      sender: new StubSender(),
    });

    const app = express();
    app.use(
      express.json({
        verify: (req, _res, buf) => {
          (req as RawBodyRequest).rawBody = buf;
        },
      })
    );
    app.get("/health", (_req, res) => res.json({ status: "ok" }));
    app.use("/webhook", createWebhookRouter(config, orchestrator));
    app.use("/simulate", createSimulatorRouter(config, orchestrator, storage));
    app.use("/admin", createAdminRouter(config, storage));

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    closeServer = () => new Promise((resolve) => server.close(() => resolve()));
  });

  after(async () => {
    await closeServer();
  });

  it("GET /health retourne ok", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const data = (await res.json()) as { status: string };
    assert.equal(data.status, "ok");
  });

  it("GET /webhook valide le challenge Meta et rejette un mauvais token", async () => {
    const okRes = await fetch(
      `${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=${verifyToken}&hub.challenge=987654`
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), "987654");

    const badRes = await fetch(
      `${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=987654`
    );
    assert.equal(badRes.status, 403);
  });

  it("POST /webhook rejette une signature invalide et accepte une signature HMAC valide", async () => {
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const badRes = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hub-signature-256": "sha256=bad" },
      body,
    });
    assert.equal(badRes.status, 401);

    const sig = "sha256=" + crypto.createHmac("sha256", appSecret).update(body).digest("hex");
    const okRes = await fetch(`${baseUrl}/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-hub-signature-256": sig },
      body,
    });
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), "EVENT_RECEIVED");
  });

  it("POST /webhook en mode VERCEL=1 attend le traitement complet avant de répondre 200", async () => {
    const prevVercel = process.env.VERCEL;
    process.env.VERCEL = "1";
    try {
      const payload = {
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                value: {
                  contacts: [{ wa_id: "237699001122", profile: { name: "Nadia" } }],
                  messages: [
                    {
                      from: "237699001122",
                      id: "wamid.vercel.test.1",
                      timestamp: "1700000000",
                      type: "text",
                      text: { body: "Quel est le prix de TEACHER ?" },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };
      const body = JSON.stringify(payload);
      const sig = "sha256=" + crypto.createHmac("sha256", appSecret).update(body).digest("hex");
      const res = await fetch(`${baseUrl}/webhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-hub-signature-256": sig },
        body,
      });
      assert.equal(res.status, 200);
      assert.equal(await res.text(), "EVENT_RECEIVED");

      const messages = await storage.getRecentMessages("teacher", "237699001122", 10);
      assert.ok(messages.some((m) => m.role === "assistant" && m.content.includes("Quel est le prix de TEACHER ?")));
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  });

  it("POST /simulate/message gère le dialogue, l'escalade et la reprise via /admin", async () => {
    const sim1 = await fetch(`${baseUrl}/simulate/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: "237611223344", name: "Brice", text: "Bonjour TEACHER" }),
    });
    assert.equal(sim1.status, 200);
    const d1 = (await sim1.json()) as { status: string; replyText: string };
    assert.equal(d1.status, "replied");
    assert.ok(d1.replyText.includes("Bonjour TEACHER"));

    const simEsc = await fetch(`${baseUrl}/simulate/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: "237611223344", text: "Je veux parler à un humain" }),
    });
    const dEsc = (await simEsc.json()) as { status: string };
    assert.equal(dEsc.status, "escalated");

    // Protégé par Bearer token
    const unauth = await fetch(`${baseUrl}/admin/escalations`);
    assert.equal(unauth.status, 401);

    const escList = await fetch(`${baseUrl}/admin/escalations`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(escList.status, 200);
    const listJson = (await escList.json()) as { escalations: Array<{ contactId: string }> };
    assert.equal(listJson.escalations.length, 1);

    const resume = await fetch(`${baseUrl}/admin/conversations/237611223344/resume`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ tenantId: "teacher" }),
    });
    assert.equal(resume.status, 200);

    const simAfterResume = await fetch(`${baseUrl}/simulate/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: "237611223344", text: "Merci !" }),
    });
    const dAfter = (await simAfterResume.json()) as { status: string };
    assert.equal(dAfter.status, "replied");
  });

  it("GET /admin/cleanup et MemoryStorage.cleanupExpired purgent les anciens messages selon la rétention", async () => {
    await storage.appendMessage({
      tenantId: "teacher",
      contactId: "237699009900",
      role: "user",
      content: "Message très récent",
    });
    const internalMessages = (storage as unknown as { messages: Map<string, Array<{ createdAt: string }>> }).messages;
    internalMessages.set("teacher::237600000000", [
      {
        createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
      },
    ]);

    const unauthCleanup = await fetch(`${baseUrl}/admin/cleanup`);
    assert.equal(unauthCleanup.status, 401);

    const cleanupRes = await fetch(`${baseUrl}/admin/cleanup`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(cleanupRes.status, 200);
    const body = (await cleanupRes.json()) as {
      success: boolean;
      deletedMessages: number;
      policy: { messageDays: number };
    };
    assert.equal(body.success, true);
    assert.equal(body.policy.messageDays, 30);
    assert.equal(body.deletedMessages, 1);

    const recent = await storage.getRecentMessages("teacher", "237699009900", 10);
    assert.equal(recent.length, 1);
  });
});
