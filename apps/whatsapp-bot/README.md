# WhatsApp AI Business — Pilote TEACHER

Backend Node.js + TypeScript indépendant pour tester un assistant IA WhatsApp Business au nom de **TEACHER**, sans toucher au code ni à la base de production de TEACHER (`F:\ProfAutoClaude2`).

## Ce qui est inclus

- **Transport Meta WhatsApp Cloud API** (`src/routes/webhook.ts`, `src/whatsapp/`):
  - Validation `GET /webhook` (`hub.verify_token`)
  - Vérification HMAC-SHA256 (`X-Hub-Signature-256`) sur `POST /webhook`
  - Déduplication idempotente des messages reçus (`claimEvent`)
  - Envoi via Graph API (ou mode **dry-run** automatique si `WHATSAPP_ACCESS_TOKEN` est vide)
- **Simulateur local** (`src/routes/simulator.ts` & `src/scripts/chat-cli.ts`):
  - Testable immédiatement en local sans compte Meta configuré
- **Base de connaissances TEACHER vérifiée** (`src/knowledge/teacher.ts`):
  - Issue uniquement de l'audit en lecture seule (examens couverts, tarifs FCFA, gratuité/essai, téléchargement APK, FAQ, support)
  - Injection sélective selon le message (`src/knowledge/selector.ts`)
- **Couche IA indépendante du fournisseur** (`src/ai/`):
  - Interface `AiProvider` + implémentation `GeminiProvider` avec règles anti-hallucination et réponse de repli
- **Escalade humaine & sécurité** (`src/core/`):
  - Détection déterministe des incidents de paiement et demandes d'humain
  - Pause automatique du bot dès transfert (`human_handoff`) + reprise via `/admin/conversations/:contactId/resume`
  - Limitation de débit par contact
- **Persistance multi-entreprises** (`src/storage/`):
  - Mémoire locale par défaut en dev, PostgreSQL/Supabase (`DATABASE_URL`) en production

## Démarrage rapide (local)

1. Copier `.env.example` vers `.env` et renseigner `GEMINI_API_KEY` (si vide, le bot utilise ses réponses de repli).
2. Lancer les tests :
   ```bash
   npm test
   ```
3. Tester en discussion directe dans le terminal :
   ```bash
   npm run chat
   ```
4. Ou démarrer le serveur HTTP :
   ```bash
   npm run dev
   ```
   Puis envoyer un message simulé :
   ```powershell
   Invoke-RestMethod -Method Post -Uri "http://localhost:3002/simulate/message" -ContentType "application/json" -Body '{"from":"237690000000","name":"Junior","text":"C est combien le Pass Examen ?"}'
   ```
