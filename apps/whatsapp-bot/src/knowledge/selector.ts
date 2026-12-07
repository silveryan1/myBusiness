import { KnowledgeSection, TenantConfig } from "./types";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Sélectionne uniquement les sections pertinentes pour la question posée
 * afin de limiter la taille du prompt et éviter le bruit contextuel.
 */
export function selectRelevantSections(
  tenant: TenantConfig,
  userMessage: string,
  recentHistoryText = ""
): KnowledgeSection[] {
  const haystack = normalize(`${userMessage} ${recentHistoryText}`);
  const selected: KnowledgeSection[] = [];

  for (const section of tenant.sections) {
    if (section.alwaysInclude) {
      selected.push(section);
      continue;
    }
    const matched = section.keywords.some((kw) => haystack.includes(normalize(kw)));
    if (matched) {
      selected.push(section);
    }
  }

  // Si aucune section optionnelle n'a matché (message très court/ambigu), on garde
  // les sections cœur + tarifs/gratuit pour pouvoir répondre utilement sans inventer.
  if (selected.every((s) => s.alwaysInclude)) {
    for (const section of tenant.sections) {
      if (!section.alwaysInclude && (section.id === "free_features" || section.id === "pricing_payment")) {
        selected.push(section);
      }
    }
  }

  return selected;
}

export function formatKnowledgeContext(tenant: TenantConfig, sections: KnowledgeSection[]): string {
  const body = sections.map((s) => `### ${s.title}\n${s.content}`).join("\n\n");
  return `ENTREPRISE : ${tenant.name} — ${tenant.tagline}\n${body}`;
}
