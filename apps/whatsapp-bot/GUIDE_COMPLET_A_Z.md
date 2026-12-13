# Guide complet de A à Z — Assistant IA WhatsApp Business (Pilote TEACHER)

Ce document explique **de A à Z** comment fonctionne le projet, quelles sont ses **limites gratuites** actuelles, et comment **tout refaire ou maintenir vous-même** (pour TEACHER ou pour un nouveau client).

---

## 1. Vue d'ensemble de l'architecture

```text
Client WhatsApp ──▶ Meta WhatsApp Cloud API ──▶ Vercel (Express + TypeScript)
                                                       │
                          ┌────────────────────────────┼────────────────────────────┐
                          ▼                            ▼                            ▼
                 Google Gemini IA             Supabase PostgreSQL           Alerte Admin WhatsApp
             (gemini-3.5-flash-lite)     (messages 30j, états, escalades)    (si demande humaine/bug)
```

### Structure du dossier `apps/whatsapp-bot`
- `src/index.ts` : serveur Express (`createServer()`) + handler serverless Vercel par défaut + timer quotidien local.
- `src/config.ts` : chargement et validation des variables d'environnement (Meta, Gemini, Supabase, rétention, admin).
- `src/core/orchestrator.ts` : cœur métier (déduplication, garde-fou anti-doublon, limitation de débit, transfert humain, appel IA, envoi réponse).
- `src/knowledge/` : base de connaissances structurée (`teacher.ts`, `selector.ts`, `registry.ts`).
- `src/ai/gemini.ts` : intégration Gemini avec prompt strict anti-hallucination et réponse de repli hors-ligne.
- `src/whatsapp/` : vérification signature/token (`signature.ts`), parseur webhook (`parser.ts`), client Graph API (`client.ts`).
- `src/storage/` : persistance PostgreSQL (`postgres.ts`) avec purge automatique, et mémoire locale (`memory.ts`) pour les tests.
- `src/routes/` : `/webhook`, `/admin`, `/simulate` (désactivé en production).
- `supabase/schema.sql` : schéma SQL complet (`wa_processed_events`, `wa_conversations`, `wa_messages`, `wa_escalations`).
- `vercel.json` : configuration Express Vercel (`npm install --include=dev && npm run build`) et cron quotidien (`/admin/cleanup` à `03:00 UTC`).

---

## 2. Limites gratuites de chaque service (vérifiées en 2026)

| Service | Offre gratuite (sans carte bancaire) | Limites principales | Points de vigilance |
|---|---|---|---|
| **Meta WhatsApp Cloud API** | 1 000 messages de service gratuits / mois | • Messages entrants clients : **gratuits**<br>• Premiers **1 000 messages de service / mois / numéro** gratuits (réponses dans la fenêtre de **24 h** après un message client)<br>• Numéro de test Meta : **5 destinataires max** | • Au-delà de **1 000 messages de service/mois**, Meta facture chaque message au tarif utilitaire du pays (carte/paiement requis)<br>• Hors fenêtre 24 h ou modèles Marketing/Utility/Auth : payants<br>• Sans vérification d'entreprise : max 2 numéros, palier initial de 250 destinataires/24 h (messages initiés) et affichage du numéro au lieu du nom chez les inconnus |
| **Google Gemini API** (`gemini-3.5-flash-lite`) | Niveau gratuit Google AI Studio | • Quotas dynamiques par projet : **RPM** (requêtes/min), **TPM** (tokens/min), **RPD** (requêtes/jour) visibles en direct dans Google AI Studio | • Sur le niveau gratuit, Google peut utiliser les échanges pour améliorer ses produits<br>• En cas de fort trafic, activer la facturation Google Cloud augmente les quotas et active la confidentialité stricte |
| **Vercel** (Plan Hobby) | Gratuit sans carte | • **100 GB** Fast Data Transfer / mois<br>• **10 GB** Fast Origin Transfer / mois<br>• **1 000 000** invocations de fonctions / mois<br>• **1 cron job** quotidien | • Selon les CGU Vercel, le plan **Hobby** est réservé à un usage personnel/non commercial (prévoir un passage sur plan Pro ou un autre hébergeur dès montée en charge commerciale) |
| **Supabase** (Plan Free) | Gratuit sans carte | • **500 MB** base PostgreSQL<br>• **5 GB** de bande passante / mois<br>• **1 GB** de stockage fichiers<br>• **2 projets actifs** maximum | • **Pause automatique après 7 jours sans aucune requête** : notre cron quotidien `/admin/cleanup` maintient la base éveillée et purge `wa_messages` après **30 jours** |
| **GitHub** (Plan Free) | Gratuit | • Dépôts publics et privés illimités, PR et intégration continue Vercel | — |

---

## 3. Étape 1 — Préparer le projet en local

### Prérequis sur la machine
- **Node.js 18+** (avec `npm`)
- **Git**, **GitHub CLI (`gh`)** et **Vercel CLI** (`npm i -g vercel`)

### Lancer et tester en local
```bash
cd apps/whatsapp-bot
npm install
cp .env.example .env
npm test            # Vérifie compilation TypeScript + suite de tests (18 tests)
npm run chat        # Tester l'assistant en ligne de commande
npm run eval        # Évaluer la qualité des réponses IA (nécessite GEMINI_API_KEY)
npm run dev         # Démarrer le serveur local sur http://localhost:3002
```

### Adapter ou ajouter une entreprise
1. Créer ou copier `src/knowledge/<client>.ts` sur le modèle de `src/knowledge/teacher.ts`.
2. Enregistrer le client dans `src/knowledge/registry.ts` (ou avec son `whatsappPhoneNumberId`).
3. Vérifier les réponses avec `npm test` et `npm run eval`.

---

## 4. Étape 2 — Configurer Supabase (PostgreSQL)

1. Créer un compte et un projet gratuit sur `https://supabase.com` (région Europe recommandée, ex. `eu-north-1`).
2. Dans **Connect** → choisir **Session Pooler** (compatible IPv4 pour Vercel Serverless, port `5432`).
3. Copier l'URL PostgreSQL (`postgresql://postgres.<ref>:<motdepasse>@aws-0-....pooler.supabase.com:5432/postgres`). Si le mot de passe contient des caractères spéciaux, l'encoder en URL.
4. Optionnel : exécuter `supabase/schema.sql` dans le **SQL Editor** Supabase (`PostgresStorage.init()` crée aussi tables et index automatiquement au démarrage).

### Politique de purge automatique intégrée
- `wa_messages` : supprimés après **30 jours** (`MESSAGE_RETENTION_DAYS=30`)
- `wa_processed_events` : supprimés après **7 jours** (`EVENT_RETENTION_DAYS=7`)
- `wa_escalations` résolues : supprimées après **90 jours** (`ESCALATION_RETENTION_DAYS=90`)
- `wa_conversations` & escalades ouvertes : conservées.

---

## 5. Étape 3 — Configurer l'IA (Google Gemini)

1. Ouvrir `https://aistudio.google.com/`.
2. Créer une clé API (`GEMINI_API_KEY`).
3. Renseigner dans `.env` et sur Vercel :
   - `AI_PROVIDER=gemini`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `GEMINI_API_KEY=...`

---

## 6. Étape 4 — Déployer 24/7 sur Vercel

1. Se connecter et lier le projet depuis `apps/whatsapp-bot` :
   ```bash
   cd apps/whatsapp-bot
   vercel login
   vercel link --yes --project teacher-whatsapp-bot
   ```
2. Ajouter les variables d'environnement en Production (`vercel env add NOM production`) :
   - `DEFAULT_TENANT_ID` (`teacher`)
   - `ENABLE_SIMULATOR` (`false`)
   - `WHATSAPP_VERIFY_TOKEN` (chaîne secrète aléatoire)
   - `WHATSAPP_ACCESS_TOKEN` (token permanent Meta)
   - `WHATSAPP_PHONE_NUMBER_ID` (ID du numéro WhatsApp)
   - `WHATSAPP_GRAPH_VERSION` (`v23.0`)
   - `AI_PROVIDER` (`gemini`)
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (`gemini-3.5-flash-lite`)
   - `DATABASE_URL` (Session Pooler Supabase)
   - `ADMIN_TOKEN` (minimum 24 caractères aléatoires)
   - `CRON_SECRET` (même valeur ou autre secret Bearer pour `/admin/cleanup`)
   - `ADMIN_ALERT_WHATSAPP` (ex. `237690891052`)
   - `MESSAGE_RETENTION_DAYS` (`30`), `EVENT_RETENTION_DAYS` (`7`), `ESCALATION_RETENTION_DAYS` (`90`)
   - *(Note : `vercel.json` force `npm install --include=dev && npm run build` pour installer `typescript` même si `NODE_ENV=production`.)*
3. Déployer en production :
   ```bash
   vercel --prod --yes
   ```
4. Vérifier les routes publiques en HTTPS :
   - `GET https://<votre-app>.vercel.app/` → `"status": "ok"`, `"metaConfigured": true`
   - `GET https://<votre-app>.vercel.app/health` → `"persistentStorage": true`, `"aiProvider": "gemini"`
   - `GET https://<votre-app>.vercel.app/admin/cleanup` (avec header `Authorization: Bearer <ADMIN_TOKEN>`) → `"success": true`

---

## 7. Étape 5 — Configurer Meta WhatsApp Cloud API

1. **Créer l'application Meta** sur `https://developers.facebook.com/apps` (cas d'utilisation *Connecter à WhatsApp*), liée à un **Portefeuille Business**.
2. **Publier l'application** : dans *Paramètres de l'app → Général*, renseigner les URLs de confidentialité, conditions et suppression de compte, puis basculer l'app sur **Publiée** (sinon les webhooks clients ne sont pas livrés).
3. **Configurer le Webhook** (*Configuration de la production → Configurer des webhooks*) :
   - URL de rappel : `https://<votre-app>.vercel.app/webhook`
   - Vérifier le token : identique à `WHATSAPP_VERIFY_TOKEN`
   - Cliquer **Vérifier et enregistrer** et vérifier que le champ **`messages`** est **Abonné(e)**.
4. **Créer un token permanent** dans **Meta Business Suite → Paramètres → Utilisateurs système** :
   - Créer un utilisateur système (rôle **Admin**).
   - Lui attribuer **l'Application** (`Accès total`) et le **Compte WhatsApp Business** (`Accès total`).
   - Générer un token avec expiration **Jamais** et permissions : `whatsapp_business_messaging`, `whatsapp_business_management`.
5. **Enregistrer un vrai numéro de téléphone** :
   - Utiliser une SIM dédiée **qui n'a pas WhatsApp / WhatsApp Business actif sur téléphone**.
   - Dans *Enregistrez votre numéro de téléphone WhatsApp*, saisir l'indicatif (`CM +237`) et le numéro, valider par SMS ou appel, puis remplir le nom d'affichage, la catégorie, le site web et le fuseau horaire.
   - Récupérer le **`Phone Number ID`** et le **`Messaging Account ID` (WABA ID)**.
6. **Abonner le nouveau WABA à l'application** (obligatoire à chaque création de WABA) :
   ```bash
   curl -X POST "https://graph.facebook.com/v23.0/<WABA_ID>/subscribed_apps" \
     -H "Authorization: Bearer <WHATSAPP_ACCESS_TOKEN>"
   ```
   Puis mettre à jour `WHATSAPP_PHONE_NUMBER_ID` sur Vercel + `.env` et relancer `vercel --prod`.
7. **Vérification d'entreprise (facultative au démarrage, recommandée)** :
   - Fournir un justificatif officiel (NIU/DGI, RCCM, Patente, ou relevé/facture d'entreprise) dans *Étape 3. Vérification de l'entreprise* (délai Meta : **2 à 10 jours ouvrés**).
   - Si le nom légal du document diffère du nom WhatsApp, mentionner explicitement le nom légal sur le site web lié avant de soumettre.

---

## 8. Exploitation & dépannage rapide

- **Lister les escalades ouvertes** : `GET /admin/escalations?onlyOpen=true` (`Bearer <ADMIN_TOKEN>`).
- **Réactiver le bot après intervention humaine** : `POST /admin/conversations/<contactId>/resume` (`Bearer <ADMIN_TOKEN>`).
- **Forcer une purge manuelle** : `POST /admin/cleanup` (`Bearer <ADMIN_TOKEN>`).
- **Erreur Meta `131030`** : vous utilisez le numéro de test Meta vers un destinataire non ajouté dans la liste autorisée (5 max). Passer sur le vrai numéro enregistré.
- **Le bot ne répond pas alors que tout est vert** : vérifier via Graph API que le numéro est `CONNECTED` (`GET /<PHONE_ID>?fields=status,name_status`) et que le WABA est bien abonné (`GET /<WABA_ID>/subscribed_apps`).
- **Erreur 500 sur Vercel au webhook** : consulter `vercel logs --deployment <url>`.
