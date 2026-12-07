import { TenantConfig } from "./types";

/**
 * Base de connaissances officielle de TEACHER (auditée en lecture seule sur le projet TEACHER).
 * Aucun secret ni donnée personnelle d'utilisateur n'est inclus ici.
 */
export const TEACHER_TENANT: TenantConfig = {
  id: "teacher",
  name: "TEACHER",
  tagline: "Application mobile de préparation aux examens au Cameroun",
  languages: ["fr", "en"],
  support: {
    whatsappDisplay: "+237 690 89 10 52",
    email: "teacher.app.contact@mail.com",
    website: "https://teacher-examens.web.app",
    facebook: "https://www.facebook.com/1365838339939707",
  },
  persona:
    "Tu es l'assistant WhatsApp officiel de TEACHER (application camerounaise de préparation aux examens). Tu accueilles les élèves, parents et enseignants avec chaleur, clarté et simplicité, en français ou en anglais selon la langue du message.",
  sections: [
    {
      id: "identity",
      title: "Présentation et accès",
      alwaysInclude: true,
      keywords: ["bonjour", "salut", "c'est quoi", "teacher", "application", "appli", "télécharger", "download", "apk", "play store", "iphone", "ios", "android", "lien"],
      content: [
        "- Nom : TEACHER (application mobile Android de révision et préparation aux examens officiels au Cameroun).",
        "- Téléchargement : disponible en APK Android via https://teacher-examens.web.app (pas encore sur Google Play Store ; aucune version iOS confirmée pour le moment).",
        "- Page Facebook officielle : https://www.facebook.com/1365838339939707",
        "- Support officiel : WhatsApp +237 690 89 10 52 | Email teacher.app.contact@mail.com",
      ].join("\n"),
    },
    {
      id: "exams",
      title: "Examens et matières couverts",
      alwaysInclude: true,
      keywords: ["examen", "bepc", "probatoire", "bac", "baccalauréat", "cap", "bt", "gce", "tve", "série", "matière", "maths", "anglais", "français", "physique", "svt", "épreuve", "corrigé"],
      content: [
        "- 10 examens officiels couverts (sous-systèmes francophone et anglophone) :",
        "  • Francophone : BEPC (Ordinaire, Bilingue), Probatoire, BAC (général et technique), CAP, Probatoire de BT, Brevet de Technicien (BT).",
        "  • Anglophone : GCE O-Level, GCE A-Level, TVE Intermediate Level, TVE Advanced Level.",
        "- Contenu : vraies épreuves des sessions passées (nationales et d'école) avec corrigés détaillés, explications, classement par matière, année et chapitre.",
        "- Mode hors-ligne : après ouverture de l'Accueil avec connexion internet, les épreuves téléchargées restent disponibles sans internet.",
      ].join("\n"),
    },
    {
      id: "free_features",
      title: "Ce qui est gratuit",
      keywords: ["gratuit", "free", "essai", "trial", "payer", "obligatoire", "défi", "classement", "conseils", "hors ligne", "offline", "quota"],
      content: [
        "- Gratuit pour tous (sans abonnement) : lecture de toutes les épreuves nationales et d'école avec corrigés et explications, Défi du jour et classement quotidien, conseils de réussite, profil et historique.",
        "- Essai gratuit : 3 jours d'essai (limité à 2 comptes par téléphone).",
        "- Après l'essai (lorsque le mode Premium est activé côté serveur) : 1 quiz personnalisé gratuit par jour (10 questions maximum). Note : durant certaines phases bêta/test serveur, l'accès peut être temporairement ouvert gratuitement.",
      ].join("\n"),
    },
    {
      id: "pricing_payment",
      title: "Tarifs Premium et paiement Mobile Money",
      keywords: ["prix", "tarif", "coût", "combien", "cmb", "abonnement", "premium", "essentiel", "pass", "complet", "fcfa", "payer", "paiement", "mtn", "orange", "momo", "mobile money", "fapshi", "ia", "naturel"],
      content: [
        "- Formules Premium (paiement unique sans renouvellement automatique, via MTN Mobile Money ou Orange Money, numéro camerounais à 9 chiffres 6XXXXXXXX) :",
        "  1. Essentiel — 2 000 FCFA pour 31 jours : quiz QCM illimités (personnalisés, par chapitre, recommandations, épreuves en quiz), examens blancs chronométrés, indice de préparation, chapitres les plus tombés, plan et fiches de révision, historique et analyse des erreurs.",
        "  2. Pass Examen — 1 700 FCFA par mois restant jusqu'à la fin de la session d'examen (30 juin) : tout l'Essentiel en un seul paiement (15 % moins cher que le mensuel ; s'il reste moins de 15 jours avant le 30 juin, couvre l'année suivante ; les jours déjà payés ou d'essai ne sont pas refacturés).",
        "  3. Complet — 3 500 FCFA pour 31 jours : tout l'Essentiel + correction en direct par l'IA en mode Naturel (l'élève rédige sa réponse ou prend une photo de sa copie/schéma), jusqu'à 30 corrections par jour et 500 corrections sur 30 jours.",
      ].join("\n"),
    },
    {
      id: "faq_support",
      title: "Aide et résolution de problèmes",
      keywords: ["problème", "bug", "marche pas", "activé", "activation", "payé", "mot de passe", "oublie", "oublié", "compte", "connexion", "erreur", "faux", "faute", "corrigé", "aide", "humain", "responsable"],
      content: [
        "- Épreuves manquantes ou non à jour : vérifier internet puis ouvrir l'Accueil pour synchroniser automatiquement.",
        "- Payé mais Premium non activé : l'activation prend normalement moins d'une minute après confirmation sur le téléphone ; rouvrir la page Premium. Si le blocage persiste, récupérer l'heure du paiement et le numéro utilisé puis transférer à un responsable.",
        "- Erreur signalée dans une épreuve ou un corrigé : demander la matière, l'année et le numéro de la question pour correction par l'équipe.",
        "- Mot de passe oublié : toucher « Mot de passe oublié » sur l'écran de connexion pour recevoir un lien par e-mail.",
      ].join("\n"),
    },
  ],
  fallbacks: {
    fr: "Bonjour ! 👋 Merci d'avoir écrit à TEACHER. Pour télécharger l'application Android : https://teacher-examens.web.app. Notre assistant IA rencontre un souci temporaire, mais notre support reste joignable au +237 690 89 10 52 ou à teacher.app.contact@mail.com. Quelle est ta question ?",
    en: "Hello! 👋 Thanks for messaging TEACHER. You can download the Android app at https://teacher-examens.web.app. Our AI assistant is temporarily unavailable, but support is available at +237 690 89 10 52 or teacher.app.contact@mail.com. How can we help you?",
  },
};
