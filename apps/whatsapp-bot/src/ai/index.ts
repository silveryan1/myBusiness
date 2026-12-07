import { AppConfig } from "../config";
import { GeminiProvider } from "./gemini";
import { AiProvider } from "./provider";

export function createAiProvider(config: AppConfig): AiProvider {
  // Prêt à brancher d'autres fournisseurs (OpenAI, Claude, etc.) sans toucher à l'orchestrateur.
  switch (config.ai.provider.toLowerCase()) {
    case "gemini":
    default:
      return new GeminiProvider(config.ai.geminiApiKey, config.ai.geminiModel);
  }
}

export type { AiProvider, AiReplyRequest, AiReplyResponse } from "./provider";
