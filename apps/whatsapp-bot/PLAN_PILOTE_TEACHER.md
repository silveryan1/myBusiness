# Plan d'adaptation — Pilote WhatsApp AI Business avec TEACHER

Ce document adapte le plan de construction initial (qui prévoyait une boutique de téléphones fictive) pour utiliser **TEACHER** comme cas d'usage pilote réel, tout en respectant la séparation stricte entre les deux produits.

## 1. Résumé de l'audit TEACHER (lecture seule sur `F:\ProfAutoClaude2`)

- **Produit** : Application mobile Android de préparation aux examens officiels au Cameroun (`https://teacher-examens.web.app`).
- **Examens couverts (10)** : BEPC (Ordinaire, Bilingue), Probatoire, BAC (général & technique), CAP, Probatoire de BT, Brevet de Technicien (BT), GCE O-Level, GCE A-Level, TVE Intermediate Level, TVE Advanced Level.
- **Accès gratuit** : toutes les épreuves nationales et d'école avec corrigés/explications (hors-ligne après synchro), Défi du jour, classement, conseils ; essai gratuit de 3 jours (2 comptes/téléphone) puis 1 quiz personnalisé/jour (10 questions max) quand Premium est activé.
- **Formules Premium (Mobile Money MTN / Orange via Fapshi, paiement unique sans renouvellement automatique)** :
  - **Essentiel** : 2 000 FCFA / 31 jours
  - **Pass Examen** : 1 700 FCFA / mois restant jusqu'au 30 juin
  - **Complet** : 3 500 FCFA / 31 jours (inclut correction IA mode Naturel, max 30/jour et 500/30 jours)
- **Support officiel** : WhatsApp `+237 690 89 10 52` · Email `teacher.app.contact@mail.com`.

> Aucun fichier ni secret de `F:\ProfAutoClaude2` n'a été modifié ou copié.

## 2. État d'avancement par semaine

- **Semaine 1 — Cadrage & fondations** : ✅ Terminé
  - Pilote redéfini sur TEACHER
  - Audit TEACHER effectué en lecture seule
  - Backend Node.js + TypeScript créé dans un service séparé (`apps/whatsapp-bot`)
- **Semaine 2 — WhatsApp & conversation** : 🟡 Prêt en local / simulateur (en attente de Meta)
  - Webhook `GET / POST /webhook`, vérification HMAC-SHA256 et déduplication implémentés
  - Couche IA abstraite (`AiProvider` + `GeminiProvider`) implémentée
  - Prochaine étape : configurer le numéro de test Meta for Developers + URL HTTPS publique
- **Semaine 3 — Connaissances & mémoire** : ✅ Socle implémenté
  - Base structurée TEACHER + injection sélective (`selectRelevantSections`)
  - Persistance multi-entreprises (`MemoryStorage` en dev, `PostgresStorage` / Supabase prêt pour la prod)
  - Transfert humain (`human_handoff`), limiteur de débit et repli hors-ligne IA
- **Semaine 4 — Tests & pilote commercial** : 🔜 À exécuter avec un jeu de questions élèves réelles (fautes, franglais, GCE en anglais, paiements Mobile Money, hors-sujet)
