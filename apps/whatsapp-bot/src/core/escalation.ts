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
      replyFr: `Bien sûr ! Je transmets ta demande à un responsable de ${tenant.name} qui te répondra via ${tenant.support.whatsappDisplay} (${tenant.support.email}). Je reste disponible ici si tu as d'autres questions.`,
      replyEn: `Of course! I am forwarding your request to a ${tenant.name} team member (reachable at ${tenant.support.whatsappDisplay} / ${tenant.support.email}). I remain available here if you have any other questions.`,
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
      replyFr: `Je transmets ton dossier à un responsable de ${tenant.name} pour vérification rapide. Pour accélérer le traitement, contacte aussi ${tenant.support.whatsappDisplay} avec : 1) le numéro Mobile Money utilisé, 2) l'heure approximative du paiement, et 3) la formule choisie.`,
      replyEn: `I am escalating this payment issue to a ${tenant.name} team member. For faster resolution, also reach out to ${tenant.support.whatsappDisplay} with: 1) the Mobile Money number used, 2) approximate payment time, and 3) the selected plan.`,
    };
  }

  return null;
}
