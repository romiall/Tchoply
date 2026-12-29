# Tchoply

**Plateforme logicielle métier, modulaire et déployable en instance dédiée** — Gestion commerciale, relation client (CRM), stocks en grand livre append-only, commandes atomiques, messagerie WhatsApp Cloud API, assistant IA sous contrôle serveur, livraisons avec PWA hors-ligne, finances opérationnelles et reporting.

> *« Les conversations deviennent des opérations, et les opérations deviennent des données exploitables. »*

---

## Principes directeurs

- **Déploiement en instance dédiée (`ADR-0001`, `ADR-0008`, `ADR-0013`)** : un socle de code commun immuable (`v2.0.0`), une base PostgreSQL, un Redis, des buckets S3 privés, un domaine TLS et des secrets strictement isolés par entreprise cliente — sans fork ni abonnement SaaS mutualisé obligatoire.
- **Source unique de vérité serveur** : prix, promotions, stocks (`SUM(stock_movement) == stock_balance`, `ADR-0009`), transitions de commandes, remises de caisse et permissions RBAC sont imposés exclusivement côté backend.
- **Intelligence artificielle sous gouvernance (`ADR-0007`)** : capacités dissociées (texte, vocal, média, outils), exécution exclusive par outils serveur contrôlés, reprise humaine immédiate (`control_version`), plafonds budgétaires mensuels et fallback explicite.
- **PWA terrain résiliente hors-ligne (`ADR-0006`)** : file IndexedDB idempotente par UUID, preuves obligatoires, synchronisation différée sans double déstockage et arbitrage explicite des conflits.
- **Propriété intellectuelle & portabilité (`DEC-018`)** : le code source demeure la propriété exclusive de l’éditeur ; les données opérationnelles appartiennent à l’entreprise cliente et sont exportables à tout moment (`POST /api/v1/exports/portability`).

---

## Architecture du monorepo

```text
Tchoply/
  apps/
    api/                 # Backend NestJS 11 + Prisma 6 (PostgreSQL 16) + Swagger/OpenAPI + SSE
    worker/              # Workers BullMQ / Redis (outbox transactionnelle, WhatsApp, IA, imports/exports)
    web/                 # Back-office Web & PWA Livreur (Next.js 15 standalone dynamique multi-instances)
    mobile/              # Socle mobile natif Android / iOS Capacitor 7 encapsulant /terrain
  packages/
    config/              # Validation fail-fast Zod des variables d'environnement & expurgation secrets
    api-contracts/       # Spécification OpenAPI 3 générée + client HTTP typé
    ui/                  # Design system et composants accessibles (@tchoply/ui)
  infra/
    compose/             # Modèles Docker Compose Standard, Haute Disponibilité, Gate locale et Caddy TLS
    operations/          # Scripts de provisionnement 6 étapes, backup/restore chiffrés, upgrade, rollback et audits
  docs/
    product/             # Vision/Charter, PRD, Business Rules & Workflows, Backlog, Roadmap documentaire
    architecture/        # Architecture & Technical Design, Domain Model & Database Design
    ux/                  # Spécification UX/UI
    qa/                  # QA, Security & Deployment Plan
    operations/          # Runbook de déploiement, d'onboarding et checklist Go/No-Go (EP-16)
    adr/                 # 13 Architecture Decision Records acceptés (ADR-0001 à ADR-0013)
```

### Périmètre fonctionnel (`v2.0.0` — `105` tables métier, `29` modules)

| Niveau | Modules livrés | Activation |
| :--- | :--- | :--- |
| **V1 Core** *(15 modules)* | `M01` Identité/RBAC/Sessions PG · `M02` Paramétrage d’instance · `M03` CRM & Consentements · `M04` Catalogue & Tarifs (masquage `cost`) · `M05` Stocks grand livre & Inventaires · `M06` Commandes & Retours · `M07` Discussions temps réel SSE · `M08` WhatsApp Cloud API · `M09` Passerelle IA contrôlée · `M10` Automatisations essentielles · `M11` Livraisons & PWA hors-ligne · `M12` Finances, encaissements & remises de caisse · `M13` Reporting par rôle · `M14` Imports CSV staging & Exports portabilité · `M15` Audit append-only, Santé & Prometheus interne | Actifs par défaut à l’initialisation |
| **V1 Extended** *(4 modules)* | `M06_QUOTES` Devis formels · `M10_CAMPAIGNS` Campagnes ciblées & séquences multi-étapes · `M12_EXPENSES` Dépenses & marges réelles · `M13_EXPORTS_ADV` Exports analytiques `.xlsx`/`.pdf` cloisonnés RBAC (+ IA étendue & alertes terrain de repli) | Désactivés par défaut ; activables par instance via `module_activation` |
| **Phase 2 & Suite Entreprise** *(10 modules)* | `M16_PROCUREMENT` Achats & fournisseurs · `M05_TRANSFERS` Transferts multi-entrepôts · `M17_MULTICURRENCY` Multi-devises & taux · `M08_OMNICHANNEL` Messenger & Instagram DM · `M20_CONTROL_PLANE` Flotte d’instances dédiées · `M12_PAYMENT_GATEWAYS` Paiements en ligne & webhooks HMAC · `M13_PREDICTIVE_ANALYTICS` ROI pub, prévisions stock & scoring leads · `M11_ROUTE_OPTIMIZATION` Tournées Haversine + 2-opt · `M18_ACCOUNTING` Comptabilité partie double & export FEC · `M19_EXTENSIONS` Marketplace d’extensions & webhooks sortants signés (+ `@tchoply/mobile` Capacitor 7) | Désactivés par défaut ; activables à la carte par instance |

---

## Démarrage rapide (développement & vérification locale)

### Prérequis
- Node.js `>= 22.0.0` et npm `>= 10.0.0`
- Docker Engine + Docker Compose v2 (pour PostgreSQL 16, Redis 7 et MinIO S3 locaux)

### Installation, build et contrôles qualité

```bash
npm ci
npm run prisma:generate
npm run ci:check
```

### Déployer une instance complète localement dans Docker (sans serveur en ligne)

```bash
docker compose -f infra/compose/docker-compose.local.yml up -d --build
# Interface Web & PWA : http://127.0.0.1:3000
# API & Swagger       : http://127.0.0.1:4000/health/ready
# Console MinIO S3    : http://127.0.0.1:9001
```

### Exécuter la Gate `V1 Core` complète en conditions réelles (`E2E-CORE-01`)

```bash
docker compose -f infra/compose/docker-compose.gate.yml up -d --wait
# Appliquer migrations + seed puis lancer la vérification E2E complète :
node infra/operations/run_gate_v1_core.mjs
```

### Exécuter la preuve d’isolation double instance et sauvegarde/restauration chiffrée (`J6`)

```bash
docker compose -f infra/compose/docker-compose.gate.yml up -d --wait
node infra/operations/verify_j6_isolation_and_backup.mjs
```

---

## Déploiement en production (instance dédiée)

Consulter le guide complet : **[Runbook de déploiement, d’onboarding et d’exploitation d’instance (`EP-16`)](docs/operations/INSTANCE_DEPLOYMENT_RUNBOOK.md)**.

- **Palier Standard** (`99,0 %`, RPO `≤ 24 h`, RTO `≤ 4 h`) : `infra/compose/docker-compose.base.yml` + `infra/compose/Caddyfile`
- **Palier Haute Disponibilité** (`99,5 %`, RPO `≤ 15 min`, RTO `≤ 1 h`) : `infra/compose/docker-compose.base.yml` + `infra/compose/docker-compose.ha.override.yml`
- **Scripts d’exploitation (`infra/operations/`)** : `provision_instance.sh`, `smoke_instance.sh`, `backup_instance.sh`, `restore_verify.sh`, `upgrade_instance.sh`, `rollback_instance.sh`.

---

## Dossier de conception et de gouvernance (`docs/`)

| # | Document | Chemin |
| :-: | :--- | :--- |
| 01 | Product Vision & Product Charter (`v1.3`) | [docs/product/PRODUCT_VISION_AND_CHARTER.md](docs/product/PRODUCT_VISION_AND_CHARTER.md) |
| 02 | Product Requirements Document (`v1.4`) | [docs/product/PRD.md](docs/product/PRD.md) |
| 03 | Architecture & Technical Design Document (`v0.4`) | [docs/architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md](docs/architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md) |
| 04 | Domain Model & Database Design (`v0.4`) | [docs/architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md](docs/architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md) |
| 05 | Business Rules & Workflow Specifications (`v0.3`) | [docs/product/BUSINESS_RULES_AND_WORKFLOWS.md](docs/product/BUSINESS_RULES_AND_WORKFLOWS.md) |
| 06 | UX/UI Specification (`v0.3`) | [docs/ux/UX_UI_SPECIFICATION.md](docs/ux/UX_UI_SPECIFICATION.md) |
| 07 | Product Backlog & Implementation Roadmap (`v1.1`) | [docs/product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md](docs/product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md) |
| 08 | QA, Security & Deployment Plan (`v1.0`) | [docs/qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md](docs/qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) |
| — | Runbook d’exploitation & Go/No-Go (`EP-16`) | [docs/operations/INSTANCE_DEPLOYMENT_RUNBOOK.md](docs/operations/INSTANCE_DEPLOYMENT_RUNBOOK.md) |
| — | Architecture Decision Records (`ADR-0001` à `ADR-0011`) | [docs/adr/](docs/adr/) |
