# Journal des versions — Tchoply

Toutes les évolutions notables du socle commun **Tchoply** sont consignées dans ce document conformément au versionnement sémantique (`vMAJEURE.MINEURE.CORRECTIF`) et à la politique de migrations `Expand/Contract` (Doc 08 §6.3).

---

## [2.0.0] — 2026-12-29

Suite Entreprise Phase 2 complète (`ADR-0013`) : intégration des 5 grands chantiers long terme, tous activables à la carte par instance via `module_activation` (`disabled` par défaut, zéro rupture sur les instances `v1.x`).

### Modules Phase 2 Entreprise (`ADR-0013`)
- **`M20_CONTROL_PLANE` (Control Plane éditeur) :** registre de flotte des instances dédiées (`managed_instance`, `instance_rollout_job`), sondes HTTPS `/health/ready` protégées anti-SSRF, suivi de licences/expirations et cycle de vie complet de déploiements SemVer (`planned → running → succeeded / rolled_back / failed`) + écran `/control-plane`.
- **`M12_PAYMENT_GATEWAYS` (Connecteurs de paiement automatisés) :** passerelles multi-fournisseurs (`generic_webhook`, `stripe`, `paystack`, `flutterwave`, `cinetpay`, `stub`) avec stockage exclusif par référence ENV (`secretRef` / `webhookSecretRef`), génération de liens de règlement calculés sur le solde serveur, et webhooks `POST /webhooks/payments/:gatewayCode` vérifiés cryptographiquement HMAC-SHA256 (`timingSafeEqual`), contrôlant montant/devise et créant idempotemment un encaissement `verified` + écran `/paiements-en-ligne`.
- **`M13_PREDICTIVE_ANALYTICS` (ROI publicitaire & Intelligence prédictive) :** suivi des dépenses publicitaires (`ad_campaign_spend`), attribution ROAS/CAC/CPL sur paiements `verified`, prévisions de rupture stock basées sur la vélocité 30 jours du grand livre et scoring déterministe explicable 0–100 des prospects + écran `/analytique-predictive`.
- **`M11_ROUTE_OPTIMIZATION` (Optimisation algorithmique des tournées) :** moteur géodésique Haversine + balayage angulaire multi-livreurs + plus proche voisin + décroisement 2-opt itératif (`delivery_route`, `delivery_route_stop`, numérotation atomique `RTE`) avec calcul de distance économisée et ETA par arrêt + écran `/livraisons/tournees`.
- **`M18_ACCOUNTING` (Comptabilité générale & Export ERP/FEC) :** plan comptable configurable (initialisation neutre en un clic), écritures en partie double strictement équilibrées (`SUM(debit) == SUM(credit) > 0`), validation immuable (`posted`), contre-passation miroir uniquement (`reversed`), synchronisation idempotente depuis paiements/dépenses/achats, balance générale et export tabulaire ERP/FEC UTF-8 + écran `/comptabilite`.
- **`M19_EXTENSIONS` (Marketplace d’extensions & Webhooks sortants signés) :** catalogue local de connecteurs, garde anti-SSRF partagée (`url-safety.ts`), diffusion automatique depuis `DomainEventsProcessor` (BullMQ) avec signature sortante `X-Tchoply-Signature-256` et journalisation des livraisons + écran `/extensions`.
- **Socle Mobile Natif Android / iOS (`apps/mobile`, `@tchoply/mobile`) :** enveloppe **Capacitor 7** configurable par instance (`TCHOP_INSTANCE_URL`) autour de `/terrain` avec pont natif typé (Caméra, Géolocalisation GPS, Stockage préférences, Réseau, Notifications Push) et repli Web/PWA transparent.
- **Stack Docker locale autonome (`infra/compose/docker-compose.local.yml`) :** déploiement complet local (PostgreSQL 16 + Redis 7 + MinIO S3 + API + Worker + Web) sans aucun serveur distant.

### Migration Prisma ajoutée (`105` tables métier + `_prisma_migrations` = `106` tables)
8. `20261229120000_p2_enterprise_suite`

---

## [1.2.0] — 2026-12-29

Finalisation de l’autonomie opérationnelle de production (sans aucune modification de schéma PostgreSQL — 100 % rétrocompatible avec `v1.1.0`).

### Nouveautés
- **Worker BullMQ métier câblé de bout en bout (`apps/worker`) :**
  - `DomainEventsProcessor` exécute désormais le téléchargement vocal Meta anti-SSRF + transcription STT (`AiGatewayService.processVoiceMessage`), la passerelle IA contrôlée (`AiGatewayService.processInboundMessage`) sur les messages entrants non opt-out, ainsi que le routage automatique vers `AutomationsService.handleDomainEvent`.
  - Nouveau `WorkerSchedulerService` dépilant périodiquement les relances/séquences à échéance (`processDueFollowUps`), les campagnes approuvées programmées (`processScheduledApprovedCampaigns`) et la purge S3 des médias/exports expirés (`cleanupExpiredAssets`, conservation de la trace `sha256`).
- **Envoi sortant Messenger & Instagram DM (`M08_OMNICHANNEL`) :** `MetaCloudWhatsAppAdapter.sendSocialTextMessage` et routage natif dans `WhatsAppService.sendOutboundMessage` permettant aux opérateurs de répondre directement depuis `/discussions`.
- **Capture photo preuve hors-ligne sur la PWA Livreur (`/terrain`) :** sélecteur caméra/galerie (`capture="environment"`), compression JPEG client (`max 1280px`), persistance IndexedDB hors-ligne (`pendingPhoto`), puis upload S3 différé automatique avant `/api/v1/deliveries/sync` à la reconnexion.
- **Observabilité Prometheus interne & Console Outbox/DLQ (`Doc 08 §7.2`) :**
  - Endpoint `GET /metrics` au format Prometheus (explicitement bloqué `403` en externe par `Caddyfile`, accessible sur le réseau Docker interne uniquement).
  - Endpoints `GET /api/v1/admin/ops/overview`, `POST /api/v1/admin/ops/outbox/:id/retry`, `POST /api/v1/admin/ops/messages/:id/retry` et nouvel onglet **Exploitation & DLQ** dans `/administration`.

---

## [1.1.0] — 2026-12-29

Montée de version rétrocompatible (migration additive `Expand`, `ADR-0012`) ajoutant le kit d’exploitation Linux clé en main, les adaptateurs externes de production réels, les suites QA `T6` (charge) & `T4` (Playwright PWA offline) ainsi que les 4 premiers modules **Phase 2** activables par instance (`disabled` par défaut).

### Exploitation & QA
- **Kit déploiement Linux clé en main :** `infra/operations/generate_instance_env.sh`, `infra/operations/deploy_linux_instance.sh` (timers `systemd` de sauvegarde quotidienne) et répétition générale 6 étapes (`rehearse_v1_instance_deploy.mjs`).
- **Adaptateurs externes de production :**
  - `MetaCloudWhatsAppAdapter` durci (timeouts, parsing d’erreurs Meta, téléchargement média protégé anti-SSRF, synchronisation distante `POST /api/v1/whatsapp/integrations/:id/sync-templates`).
  - Adaptateurs IA multi-fournisseurs réels (`RoutingTextProviderAdapter`, `RoutingSpeechToTextAdapter`, `RoutingMediaAnalysisAdapter`) pour **Google Gemini** et **OpenAI / OpenAI-compatible** (texte + tool calling, STT vocal, vision) avec résolution sécurisée des variables serveur.
- **Suite de charge `T6` (`infra/operations/run_load_test_t6.mjs`) :** 30 utilisateurs CRUD (`p95 = 475 ms ≤ 2000 ms`), 20 confirmations stock concurrentes (`0` sur-réservation, `drift = 0`), rafale 100 webhooks HMAC (`p95 = 415,6 ms < 500 ms`), 30 flux SSE simultanés.
- **Suite E2E Playwright `T4` (`apps/web/e2e/t4-e2e.spec.ts`) :** parcours desktop, cloisonnement RBAC URL directe `403` et mode avion hors-ligne PWA (`/terrain`, IndexedDB → reconnexion → sync idempotente).

### Modules Phase 2 (`ADR-0012` — désactivés par défaut, activables via `module_activation`)
- **`M16_PROCUREMENT` (Achats & fournisseurs) :** fournisseurs, bons de commande (`PO`) et réceptions partielles/totales alimentant atomiquement le grand livre stock (`purchase_receipt`) + écran `/achats`.
- **`M05_TRANSFERS` (Multi-entrepôts & transferts inter-sites) :** transferts 2 étapes (`transfer_out` / `transfer_in`, interdiction de transférer du stock réservé, annulation compensatoire en transit) + écran `/stocks/transferts`.
- **`M17_MULTICURRENCY` (Multi-devises & taux de change) :** devises actives, taux datés et convertisseur serveur déterministe en unités mineures + écran `/devises`.
- **`M08_OMNICHANNEL` (Messenger & Instagram DM) :** webhooks HMAC Meta (`/webhooks/meta/omnichannel`), déduplication et diffusion temps réel SSE dans `/discussions` + écran `/canaux`.

### Migration Prisma ajoutée (`93` tables métier + `_prisma_migrations` = `94` tables)
7. `20261229000000_p2_procurement_transfers_multicurrency_omnichannel`

---

## [1.0.0] — 2026-12-29

Première release complète de production du socle **Tchoply** (V1 Core validé en conditions réelles + modules V1 Extended activables par instance + kit d’exploitation multi-instances).

### Socle de conception et gouvernance
- Dossier de conception complet validé : `Docs 01–08`, `Product Documentation Roadmap v1.7`, et `ADR-0001` à `ADR-0011` acceptés.
- Séparation stricte socle générique vs configuration d’instance client (`0` règle spécifique client codée en dur).

### Fonctionnalités livrées (`J0` à `J6`)
- **J0 (`EP-01`) — Fondations techniques :** monorepo TypeScript, validation d’environnement fail-fast (`@tchoply/config`), contrats OpenAPI générés (`@tchoply/api-contracts`), design system (`@tchoply/ui`), stockage objet S3 privé avec inspection des octets magiques, outbox transactionnelle et workers BullMQ/Redis, reverse proxy TLS Caddy.
- **J1 (`EP-02`–`04`) — Identité, Paramétrage, Catalogue & Stocks :** authentification scrypt + sessions PostgreSQL révocables (`ADR-0011`) + CSRF, 8 rôles standards et RBAC granulaire, paramétrage complet d’instance (`company_profile`, numérotation atomique, zones, modes de paiement, `module_activation`), catalogue multi-variantes avec masquage strict des coûts (`cost`), grand livre de stock append-only (`ADR-0009`) avec verrous `SELECT ... FOR UPDATE` et inventaires approuvés.
- **J2 (`EP-05`–`06`) — CRM & Commandes :** normalisation téléphonique par instance, détection/fusion de doublons avec priorité absolue à l’`opt-out` (`QA-WF-16`), pipeline commercial, cycle de commande atomique en 10 étapes avec révision de récapitulatif et retours post-livraison contrôlés.
- **J3 (`EP-07`–`10`) — WhatsApp, Discussions temps réel, IA & Automatisations :** webhooks Meta Cloud API vérifiés HMAC sur corps brut + déduplication (`QA-WF-10`), opt-out immédiat (`QA-WF-11`), garde-fou fenêtre 24 h / templates approuvés (`QA-WF-14`), flux temps réel SSE filtré RBAC + rattrapage REST (`ADR-0010`), reprise humaine immédiate (`control_version`, `QA-WF-12`), passerelle IA contrôlée (7 outils V1 Core + confirmation autonome désactivée par défaut, plafonds mensuels, fallback explicite), automatisations essentielles.
- **J4 (`EP-11`–`13`) — Livraisons PWA, Finances, Reporting & Portabilité :** missions de livraison et PWA hors-ligne IndexedDB avec synchronisation idempotente (`QA-WF-04..07`, `QA-WF-17`), séparation stricte paiements déclarés vs vérifiés, remises de caisse sans double inclusion (`QA-WF-08`) et écarts tracés (`QA-WF-09`), reporting filtré par rôle, imports CSV en staging atomique et exports complets de portabilité S3.
- **Gate V1 Core validée en direct :** parcours complet `E2E-CORE-01` (`11/11` contrôles passés contre PostgreSQL 16 + Redis 7 + MinIO S3) et revue visuelle navigateur des `9/9` écrans Web/PWA (`0` erreur console/API).
- **J5 (`EP-14`–`15`) — V1 Extended (désactivé par défaut, activable par instance) :** campagnes ciblées avec approbation humaine obligatoire (`QA-EXT-01`), séquences multi-étapes annulées sur réponse/commande (`QA-EXT-02`), analyse média/suggestions internes IA non autonomes (`QA-EXT-03`), devis formels avec revalidation à expiration (`QA-EXT-04`), dépenses & marges réelles avec gestion explicite des coûts inconnus (`QA-EXT-05`), exports analytiques `.xlsx`/`.pdf` cloisonnés RBAC (`QA-EXT-06`) et alertes terrain de repli configurables (`US-15.03`).
- **J6 (`EP-16`) — Durcissement OCI, Isolation, Backup/Restore & Runbook :**
  - Seed socle compilé pour exécution directe dans l’image OCI (`apps/api/dist/run-seed.js`).
  - Rendu dynamique Next.js (`force-dynamic` + `API_PUBLIC_URL`) permettant de déployer une même image `tchoply-web:v1.0.0` sur tout domaine client sans reconstruction.
  - Réseau `tchoply_egress` pour `worker` (en gardant `postgres`/`redis` isolés sur `tchoply_internal`), correctif Docker Compose HA (`!reset []`), politique CSP Caddy, réconciliation grand livre stock dans `restore_verify.sh`.
  - Preuve automatisée `9/9` d’isolation croisée double instance et de sauvegarde chiffrée `AES-256-CBC/PBKDF2` + restauration sur base vierge (`87` tables, `stock_drift=0`, RTO `37,99 s`).
  - Runbook d’onboarding et grille Go/No-Go ([docs/operations/INSTANCE_DEPLOYMENT_RUNBOOK.md](docs/operations/INSTANCE_DEPLOYMENT_RUNBOOK.md)) et workflow GitHub Actions de publication OCI GHCR ([.github/workflows/release.yml](.github/workflows/release.yml)).

### Migrations Prisma incluses (`86` tables métier + `_prisma_migrations`)
1. `20261226000000_j0_foundation`
2. `20261227000000_j1_auth_admin_catalog_stock`
3. `20261227180000_j2_crm_consent_orders_returns`
4. `20261227200000_j3_whatsapp_conversations_ai_automations`
5. `20261227210000_j4_deliveries_finances_imports_exports`
6. `20261228233000_j5_v1_extended_campaigns_quotes_expenses`

### Compatibilité de schéma
- **Version minimale de schéma compatible :** base vierge ou toute migration `J0`–`J5` (application séquentielle via `prisma migrate deploy` + `node apps/api/dist/run-seed.js`).
