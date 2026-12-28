# Journal des versions — Tchoply

Toutes les évolutions notables du socle commun **Tchoply** sont consignées dans ce document conformément au versionnement sémantique (`vMAJEURE.MINEURE.CORRECTIF`) et à la politique de migrations `Expand/Contract` (Doc 08 §6.3).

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
