import { TenantConfig } from "../knowledge/types";

export interface EscalationMatch {
  reason: string;
  replyFr: string;
  replyEn: string;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Détection déterministe des demandes sensibles nécessitant un transfert humain.
 */
export function detectEscalation(text: string, tenant: TenantConfig): EscalationMatch | null {
  const n = normalize(text);

  const humanPatterns = [
    "parler a un humain",
    "parler avec un humain",
    "un responsable",
    "un agent",
    "conseiller",
    "service client",
    "talk to a human",
    "speak to someone",
    "human agent",
  ];
  if (humanPatterns.some((p) => n.includes(p))) {
    return {
      reason: "Demande explicite d'un interlocuteur humain",
      replyFr: `Bien sûr ! Je transmets ta conversation à un responsable de ${tenant.name} qui te répondra ici ou via ${tenant.support.whatsappDisplay} (${tenant.support.email}). L'assistant automatique se met en pause pour lui laisser la main.`,
      replyEn: `Of course! I am transferring your conversation to a ${tenant.name} team member (also reachable at ${tenant.support.whatsappDisplay} / ${tenant.support.email}). Automated replies are now paused for this chat.`,
    };
  }

  const paymentDisputePatterns = [
    "paye mais",
    "debite",
    "remboursement",
    "rembourser",
    "pas active",
    "non active",
    "compte bloque",
    "double paiement",
    "paid but",
    "refund",
    "charged twice",
  ];
  if (paymentDisputePatterns.some((p) => n.includes(p))) {
    return {
      reason: "Incident de paiement / activation Premium",
      replyFr: `Je transmets ton dossier à un responsable de ${tenant.name} pour vérification rapide. Pour accélérer le traitement, envoie-nous ici : 1) le numéro Mobile Money utilisé, 2) l'heure approximative du paiement, et 3) la formule choisie. L'assistant se met en pause pour qu'un humain prenne le relais.`,
      replyEn: `I am escalating this payment issue to a ${tenant.name} team member. Please share: 1) the Mobile Money number used, 2) approximate payment time, and 3) the selected plan. Automated replies are paused so a human can follow up.`,
    };
  }

  return null;
}
