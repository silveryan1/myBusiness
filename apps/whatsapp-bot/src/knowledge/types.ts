export interface KnowledgeSection {
  id: string;
  title: string;
  keywords: string[];
  alwaysInclude?: boolean;
  content: string;
}

export interface TenantConfig {
  id: string;
  name: string;
  tagline: string;
  languages: string[];
  support: {
    whatsappDisplay: string;
    email: string;
    website?: string;
    facebook?: string;
  };
  /** ID du numéro WhatsApp Cloud API associé à ce client (optionnel en dev). */
  whatsappPhoneNumberId?: string;
  /** Identité et ton de l'assistant. */
  persona: string;
  /** Sections de connaissances structurées (injectées sélectivement dans le prompt). */
  sections: KnowledgeSection[];
  /** Réponses de repli en cas d'indisponibilité de l'IA. */
  fallbacks: {
    fr: string;
    en: string;
  };
}
