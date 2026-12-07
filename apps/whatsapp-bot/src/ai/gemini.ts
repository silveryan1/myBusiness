import { GoogleGenerativeAI } from "@google/generative-ai";
import { logger } from "../logger";
import { AiProvider, AiReplyRequest, AiReplyResponse } from "./provider";

function detectLikelyEnglish(text: string): boolean {
  const lower = text.toLowerCase();
  const enHints = ["hello", "hi ", "how much", "price", "download", "gce", "help", "payment", "please", "thank"];
  const frHints = ["bonjour", "salut", "combien", "prix", "télécharger", "payer", "aide", "merci", "épreuve", "svp"];
  const enScore = enHints.filter((w) => lower.includes(w)).length;
  const frScore = frHints.filter((w) => lower.includes(w)).length;
  return enScore > frScore;
}

function toWhatsAppFormatting(text: string): string {
  return text.replace(/\*\*([^*\n]+)\*\*/g, "*$1*").trim();
}

function parseEscalationTag(rawText: string): { cleanText: string; escalateReason?: string } {
  const match = rawText.match(/\[ESCALATE:\s*([^\]]+)\]/i);
  if (!match) {
    return { cleanText: toWhatsAppFormatting(rawText) };
  }
  const cleanText = toWhatsAppFormatting(rawText.replace(match[0], ""));
  return {
    cleanText,
    escalateReason: match[1].trim(),
  };
}

export function buildSystemPrompt(req: AiReplyRequest): string {
  return [
    req.tenant.persona,
    "",
    "RÈGLES STRICTES DE VÉRITÉ ET DE QUALITÉ :",
    "1. Réponds uniquement à partir des INFORMATIONS AUTORITATIVES ci-dessous. N'invente JAMAIS de prix, promotions, remises, dates d'examens, fonctionnalités (ex: version iOS/Play Store si non confirmée), délais garantis ou témoignages.",
    "2. Si une information demandée ne figure pas dans le contexte autoritatif, dis clairement que tu ne disposes pas de cette information vérifiée et propose de transmettre à un responsable humain.",
    "3. Comprends le langage courant, les fautes d'orthographe, les abréviations WhatsApp (ex: 'cmb', 'bjr', 'ya koi') et réponds dans la langue du client (français ou anglais).",
    "4. Garde le fil de la conversation avec l'historique fourni. Si la demande est ambiguë (ex: 'c'est combien ?' sans préciser la formule ou l'examen), pose une question courte et claire.",
    "5. Ne prétends jamais être un humain. Si on te demande si tu es un robot ou une IA, réponds honnêtement que tu es l'assistant automatisé de " + req.tenant.name + ".",
    "6. Format WhatsApp : messages courts, aérés, lisibles sur téléphone (3 à 6 lignes max sauf liste demandée). Pour mettre en gras sur WhatsApp, utilise un seul astérisque (*mot*), jamais deux (**mot**).",
    "7. ESCALADE HUMAINE : si le client signale un paiement effectué non activé, un bug bloquant, une erreur dans un corrigé, ou demande à parler à un humain/responsable, écris une réponse rassurante demandant les détails utiles puis ajoute exactement à la toute fin de ta réponse : [ESCALATE: motif court].",
    "",
    "INFORMATIONS AUTORITATIVES :",
    req.knowledgeContext,
  ].join("\n");
}

export class GeminiProvider implements AiProvider {
  readonly name = "gemini";
  private readonly apiKey: string;
  private readonly modelName: string;
  private readonly client: GoogleGenerativeAI | null;

  constructor(apiKey: string, modelName: string) {
    this.apiKey = apiKey.trim();
    this.modelName = modelName;
    this.client = this.apiKey ? new GoogleGenerativeAI(this.apiKey) : null;
  }

  async generateReply(req: AiReplyRequest): Promise<AiReplyResponse> {
    const isEn = detectLikelyEnglish(req.userMessage);
    const fallback = isEn ? req.tenant.fallbacks.en : req.tenant.fallbacks.fr;

    if (!this.client) {
      logger.warn("GEMINI_API_KEY absent — réponse de repli utilisée");
      return { text: fallback, usedFallback: true };
    }

    try {
      const model = this.client.getGenerativeModel({
        model: this.modelName,
        systemInstruction: buildSystemPrompt(req),
      });

      const historyBlock = req.history
        .slice(-8)
        .map((m) => `${m.role === "user" ? "Client" : "Assistant"}: ${m.content}`)
        .join("\n");

      const prompt = [
        req.contactName ? `Nom du contact : ${req.contactName}` : "",
        historyBlock ? `Historique récent :\n${historyBlock}` : "",
        `Nouveau message client : ${req.userMessage}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const result = await model.generateContent(prompt);
      const raw = result.response.text().trim();
      if (!raw) {
        return { text: fallback, usedFallback: true };
      }
      const parsed = parseEscalationTag(raw);
      return {
        text: parsed.cleanText || fallback,
        usedFallback: false,
        escalateReason: parsed.escalateReason,
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error("Gemini generation failed", { error: message, model: this.modelName });
      return { text: fallback, usedFallback: true };
    }
  }

  async healthCheck(): Promise<boolean> {
    if (!this.client) return false;
    try {
      const model = this.client.getGenerativeModel({ model: this.modelName });
      await model.generateContent("OK");
      return true;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn("Gemini healthCheck failed", { error: message, model: this.modelName });
      return false;
    }
  }
}
