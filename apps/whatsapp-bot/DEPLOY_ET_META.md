# Déploiement Cloud (Render / Railway) & Meta WhatsApp Cloud API

Ce guide permet de connecter le bot **TEACHER** à un vrai numéro WhatsApp de test gratuit Meta, sans toucher au projet TEACHER (`F:\ProfAutoClaude2`).

---

## 1. Déployer le backend (Render gratuit sans carte bancaire, ou Railway)

### Option A — Render (Free Web Service, sans carte bancaire)
1. Ouvre [render.com](https://render.com) → **New + > Web Service** → connecte `silveryan1/myBusiness`.
2. Paramètres :
   - **Root Directory** : `apps/whatsapp-bot`
   - **Runtime** : `Node`
   - **Build Command** : `npm install && npm run build`
   - **Start Command** : `npm start`
   - **Health Check Path** : `/health`
   - **Instance Type** : `Free`
3. Ajoute les mêmes variables d'environnement que ci-dessous (avec ta `DATABASE_URL` Supabase).

### Option B — Railway
1. Dans ton projet Railway, crée un nouveau service depuis ce dépôt GitHub en définissant :
   - **Root Directory** : `apps/whatsapp-bot`
2. Ajoute (ou réutilise) un service **PostgreSQL** dans Railway et récupère son `DATABASE_URL` (ou utilise une base Supabase gratuite sans carte bancaire).
3. Configure ces variables d'environnement :
   - `NODE_ENV=production`
   - `DEFAULT_TENANT_ID=teacher`
   - `ENABLE_SIMULATOR=false`
   - `DATABASE_URL=...`
   - `AI_PROVIDER=gemini`
   - `GEMINI_API_KEY=...`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `ADMIN_TOKEN=` *(chaîne aléatoire d'au moins 24 caractères)*
   - `WHATSAPP_VERIFY_TOKEN=` *(secret aléatoire que tu choisis, ex. `teacher_wa_verify_2026_secret`)*
   - `WHATSAPP_APP_SECRET=` *(App Secret de ton app Meta)*
   - `WHATSAPP_ACCESS_TOKEN=` *(Token WhatsApp Cloud API)*
   - `WHATSAPP_PHONE_NUMBER_ID=` *(Phone Number ID du numéro de test Meta)*
   - `WHATSAPP_GRAPH_VERSION=v23.0`
4. Vérifie que le serveur répond sur :
   ```text
   GET https://<TON-DOMAINE-RAILWAY>/health
   ```

---

## 2. Configurer Meta for Developers (numéro de test gratuit)

1. Ouvre **Meta for Developers** → sélectionne ton app (ou crée une app de type *Business*).
2. Ajoute le produit **WhatsApp** → onglet **API Setup**.
3. Meta te fournit un **numéro de test** avec :
   - `Phone number ID` → copie dans `WHATSAPP_PHONE_NUMBER_ID`
   - `Temporary access token` (valable 24h pour les tests ; ensuite créer un *System User Token* permanent) → copie dans `WHATSAPP_ACCESS_TOKEN`
4. Dans la section **To** (*Manage phone number list*), ajoute ton propre numéro WhatsApp camerounais (ex. `+237 6...`) et valide le code reçu sur WhatsApp.
5. Dans **Paramètres de l'app > Général**, récupère l'**App Secret** → copie dans `WHATSAPP_APP_SECRET`.

---

## 3. Brancher le Webhook WhatsApp

1. Dans Meta → **WhatsApp > Configuration > Webhook** :
   - **Callback URL** : `https://<TON-DOMAINE-RAILWAY>/webhook`
   - **Verify token** : exactement la même valeur que `WHATSAPP_VERIFY_TOKEN`
2. Clique sur **Verify and save**.
3. Dans **Webhook fields**, clique sur **Manage** et abonne-toi au champ **`messages`**.
4. **Important** : vérifie que le compte WhatsApp Business (WABA) est bien abonné à ton app (sinon Meta affiche les webhooks uniquement dans sa console sans les envoyer à ton serveur) :
   ```bash
   curl -X POST "https://graph.facebook.com/v23.0/<WABA_ID>/subscribed_apps" \
     -H "Authorization: Bearer <WHATSAPP_ACCESS_TOKEN>"
   ```

---

## 4. Tester depuis ton téléphone

Envoie un message WhatsApp depuis ton téléphone vers le **numéro de test Meta** (ex. *"Bonjour TEACHER, c'est combien Pass Examen ?"*).

Pour consulter les escalades ou réactiver le bot après un transfert humain :
```bash
curl -H "Authorization: Bearer <ADMIN_TOKEN>" https://<TON-DOMAINE-RAILWAY>/admin/escalations
curl -X POST -H "Authorization: Bearer <ADMIN_TOKEN>" -H "Content-Type: application/json" -d '{"tenantId":"teacher"}' https://<TON-DOMAINE-RAILWAY>/admin/conversations/<NUMERO_CLIENT>/resume
```
