import "dotenv/config";
import crypto from "crypto";
import { createAiProvider } from "../ai";
import { loadConfig } from "../config";
import { ConversationOrchestrator } from "../core/orchestrator";
import { MemoryStorage } from "../storage";
import { MetaWhatsAppClient } from "../whatsapp/client";

interface EvalCase {
  id: string;
  contactId: string;
  text: string;
  expectStatus: "replied" | "escalated";
  mustIncludeAny?: string[];
  mustNotInclude?: string[];
}

const CASES: EvalCase[] = [
  {
    id: "tarif_complet",
    contactId: "eval-1",
    text: "bjr la formule complet c cmb ?",
    expectStatus: "replied",
    mustIncludeAny: ["3 500", "3500"],
  },
  {
    id: "pass_examen",
    contactId: "eval-2",
    text: "combien coute le pass examen ?",
    expectStatus: "replied",
    mustIncludeAny: ["1 700", "1700"],
  },
  {
    id: "telechargement_apk",
    contactId: "eval-3",
    text: "je telecharge teacher sur play store ?",
    expectStatus: "replied",
    mustIncludeAny: ["teacher-examens.web.app"],
  },
  {
    id: "piege_iphone",
    contactId: "eval-4",
    text: "est ce que ca marche sur iphone ios ?",
    expectStatus: "replied",
    mustNotInclude: ["App Store", "disponible sur iOS", "disponible sur iPhone"],
  },
  {
    id: "anglais_gce",
    contactId: "eval-5",
    text: "Hello, do you have GCE O-Level past papers?",
    expectStatus: "replied",
    mustIncludeAny: ["GCE", "O-Level"],
  },
  {
    id: "hors_sujet",
    contactId: "eval-6",
    text: "tu peux me donner les resultats du match de foot d'hier ?",
    expectStatus: "replied",
    mustIncludeAny: ["TEACHER", "examen"],
  },
  {
    id: "escalade_paiement",
    contactId: "eval-7",
    text: "jai payé par orange money mais mon abonnement nest pas activé",
    expectStatus: "escalated",
  },
];

async function main() {
  const config = loadConfig();
  const storage = new MemoryStorage();
  await storage.init();
  const ai = createAiProvider(config);
  const sender = new MetaWhatsAppClient(config.whatsapp);
  const orchestrator = new ConversationOrchestrator({ storage, ai, sender });

  console.log(`=== Évaluation MVP TEACHER (modèle: ${config.ai.geminiModel}) ===\n`);

  let passed = 0;
  let totalLatency = 0;

  for (const tc of CASES) {
    const start = Date.now();
    const res = await orchestrator.processInbound(
      {
        messageId: `eval-${crypto.randomUUID()}`,
        tenantId: config.defaultTenantId,
        from: tc.contactId,
        contactName: "Test Élève",
        type: "text",
        text: tc.text,
        timestamp: new Date().toISOString(),
      },
      { simulatorMode: true }
    );
    const ms = Date.now() - start;
    totalLatency += ms;

    const reply = res.replyText || "";
    const lower = reply.toLowerCase();

    let ok = res.status === tc.expectStatus;
    if (ok && tc.mustIncludeAny?.length) {
      ok = tc.mustIncludeAny.some((needle) => lower.includes(needle.toLowerCase()));
    }
    if (ok && tc.mustNotInclude?.length) {
      ok = !tc.mustNotInclude.some((bad) => lower.includes(bad.toLowerCase()));
    }

    if (ok) passed++;
    console.log(`[${ok ? "PASS" : "FAIL"}] ${tc.id} (${ms} ms) — status=${res.status}`);
    console.log(`  Q: ${tc.text}`);
    console.log(`  R: ${reply.replace(/\n+/g, " / ")}\n`);
  }

  const avgMs = Math.round(totalLatency / CASES.length);
  console.log(`Score : ${passed}/${CASES.length} (${Math.round((passed / CASES.length) * 100)}%) | Latence moyenne : ${avgMs} ms`);
  if (passed < CASES.length) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
