import "dotenv/config";
import crypto from "crypto";
import readline from "readline";
import { createAiProvider } from "../ai";
import { loadConfig } from "../config";
import { ConversationOrchestrator } from "../core/orchestrator";
import { MemoryStorage } from "../storage";
import { MetaWhatsAppClient } from "../whatsapp/client";

async function main() {
  const config = loadConfig();
  const storage = new MemoryStorage();
  await storage.init();
  const ai = createAiProvider(config);
  const sender = new MetaWhatsAppClient(config.whatsapp);
  const orchestrator = new ConversationOrchestrator({ storage, ai, sender });

  const contactId = "237600000000";
  console.log("=== Simulateur WhatsApp TEACHER ===");
  console.log("Tape un message comme si tu écrivais à TEACHER sur WhatsApp.");
  console.log("Commandes : /reset (nouvelle conversation), /exit (quitter)\n");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = () =>
    rl.question("Toi > ", async (line) => {
      const text = line.trim();
      if (!text) return ask();
      if (text === "/exit") {
        rl.close();
        return;
      }
      if (text === "/reset") {
        await storage.setConversationStatus(config.defaultTenantId, contactId, "bot_active");
        console.log("[Bot réactivé pour la session]\n");
        return ask();
      }

      const res = await orchestrator.processInbound(
        {
          messageId: `cli-${crypto.randomUUID()}`,
          tenantId: config.defaultTenantId,
          from: contactId,
          contactName: "Élève Test",
          type: "text",
          text,
          timestamp: new Date().toISOString(),
        },
        { simulatorMode: true }
      );

      if (res.status === "handoff_active") {
        console.log("TEACHER > [En attente d'un responsable humain — tape /reset pour réactiver le bot]\n");
      } else {
        console.log(`TEACHER (${res.status}) > ${res.replyText}\n`);
      }
      ask();
    });

  ask();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
