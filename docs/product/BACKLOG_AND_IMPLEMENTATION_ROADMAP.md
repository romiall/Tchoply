# TCHOPLY — 07. Product Backlog & Implementation Roadmap

| Attribut | Valeur |
| :--- | :--- |
| **Produit** | **Tchoply** |
| **Document** | 07 — Product Backlog & Implementation Roadmap |
| **Version** | 1.1 |
| **Statut** | Validé — Feuille de route d'exécution officielle |
| **Date** | 26 décembre 2026 |
| **Niveau documentaire** | Niveaux 2 & 3 — Planification produit et exécution technique |
| **Vision produit** | [Product Vision & Product Charter v1.3](./PRODUCT_VISION_AND_CHARTER.md) |
| **Spécifications fonctionnelles** | [PRD v1.4 validé](./PRD.md) |
| **Architecture** | [Architecture & Technical Design Document v0.4 validé](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md) |
| **Modèle de données** | [Domain Model & Database Design v0.4 validé](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md) |
| **Comportements métier** | [Business Rules & Workflow Specifications v0.3 validé](./BUSINESS_RULES_AND_WORKFLOWS.md) |
| **Expérience utilisateur** | [UX/UI Specification v0.3 validé](../ux/UX_UI_SPECIFICATION.md) |
| **Qualité & Exploitation** | [QA, Security & Deployment Plan v1.0 validé](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) |
| **Cadre documentaire** | [Product Documentation Roadmap v1.7](./PRODUCT_DOCUMENTATION_ROADMAP.md) |
| **ADR applicables** | `ADR-0001` à `ADR-0011` (`docs/adr/`, tous acceptés) |

---

## 1. Objet, portée et règles d'exécution

### 1.1. Objectif du document

Ce document transforme les spécifications des Phases 01 à 06 en un **backlog d'exécution structuré** et une **feuille de route d'implémentation incrémentale** exploitables par l'équipe d'ingénierie et par des agents IA de développement.

Il définit :

- Le découpage en **modules applicatifs**, **épics**, **user stories** et **tâches techniques**.
- Les **priorités**, **dépendances** et la **traçabilité complète** vers les 182 exigences (`FR-*` / `NFR-*`) du PRD v1.4 et les 11 ADR acceptés.
- L'ordre strict de livraison : validation intégrale du **V1 Core (`EP-01` à `EP-13`)** et franchissement de sa **porte de sortie** avant l'ouverture des lots **V1 Extended (`EP-14` et `EP-15`)**.
- La séparation nette entre le **socle produit Tchoply** (générique, versionné, zéro branche client) et les **lots d'onboarding / déploiement d'une instance cliente (`EP-16`)**.
- Les **jalons vérifiables (`J0` à `J6`)**, leurs critères d'acceptation et la gestion des risques planning.

### 1.2. Conventions d'identification et de priorisation

| Préfixe | Signification | Exemple |
| :--- | :--- | :--- |
| `M00`–`M15` | Modules applicatifs et socle (alignés avec Architecture v0.4 §6) | `M05` (Stocks) |
| `EP-01`–`EP-16` | Épics fonctionnels, techniques ou d'onboarding d'instance | `EP-06` (Commandes) |
| `US-XX.YY` | User story rattachée à l'épic `EP-XX` | `US-06.02` |
| `[DB]` `[BE]` `[WK]` `[FE]` `[PWA]` `[INFRA]` `[QA]` | Couche technique concernée par une tâche | `[BE]` API NestJS |

Les priorités reprennent la convention du PRD (`MUST`, `SHOULD`, `COULD`) et les niveaux du Charter (`V1 Core`, `V1 Extended`, `Instance`). Les tailles indicatives (`S`, `M`, `L`, `XL`) représentent une complexité relative d'ingénierie, sans figer de dates calendaires contractuelles.

### 1.3. Definition of Ready (DoR) et Definition of Done (DoD) d'une story

Une user story est **prête à démarrer (DoR)** lorsque :
- ses exigences PRD (`FR-*`/`NFR-*`), entités (Doc 04), transitions (Doc 05) et états UX (Doc 06) sont identifiés sans ambiguïté ;
- ses dépendances amont sont terminées ou isolées derrière un contrat d'interface stable ;
- les décisions `DEC-*` bloquantes pour son jalon sont confirmées (voir §9.2).

Une user story est **terminée (DoD)** uniquement lorsque :
1. le code respecte les frontières modulaires du monolithe NestJS / Next.js (`ADR-0002`, `ADR-0003`) sans aucune valeur client codée en dur ;
2. les migrations Prisma/PostgreSQL associées sont versionnées, réversibles ou documentées (`ADR-0004`) ;
3. le contrat OpenAPI (`packages/api-contracts`) est régénéré et typé de bout en bout ;
4. les contrôles RBAC côté serveur, l'idempotence (si écriture critique) et l'audit log sont vérifiés ;
5. les tests automatisés attendus (unitaires, intégration transactionnelle/permissions et E2E critiques) passent en CI ;
6. les états d'interface (chargement, vide, erreur métier, accès refusé, synchronisation) sont vérifiés conformément à UX/UI v0.3 ;
7. aucun secret n'est journalisé ni exposé au client.

---

## 2. Cartographie maîtresse : Modules, Épics, PRD, ADR et Jalons

| Épic | Intitulé | Module(s) | Périmètre | Priorité | Exigences PRD couvertes | ADR liés | Jalon | Taille |
| :---: | :--- | :--- | :---: | :---: | :--- | :--- | :---: | :---: |
| **EP-01** | Socle Monorepo, CI, Persistance, S3 & Cycle de vie d'instance | `M00` Infra & Socle | **V1 Core** | MUST | `NFR-PERF-002`, `NFR-REL-001`, `NFR-REL-003`, `NFR-SEC-002..004`, `NFR-MNT-001..008`, `NFR-BCK-001..004`, `NFR-OBS-001..004` | `0001`–`0005`, `0007`, `0008` | `J0` | XL |
| **EP-02** | Authentification, Sessions PostgreSQL, RBAC & Administration d'instance | `M01`, `M02`, `M15` | **V1 Core** | MUST | `FR-AUTH-001..004`, `FR-ADM-001..005`, `NFR-SEC-001`, `005`, `006`, `NFR-UX-001`, `002`, `004`, `005` | `0001`, `0003`, `0004`, `0011` | `J1` | L |
| **EP-03** | Catalogue Produits, Variantes & Tarification Serveur | `M04` | **V1 Core** | MUST | `FR-CAT-001..007`, `NFR-PERF-001` | `0004`, `0007` | `J1` | M |
| **EP-04** | Stocks Append-Only, Emplacements & Inventaires | `M05` | **V1 Core** | MUST | `FR-STK-001..012`, `NFR-REL-004` | `0004`, `0009` | `J1` | L |
| **EP-05** | CRM, Contacts, Opportunités & Fusion Contrôlée | `M03` | **V1 Core** | MUST | `FR-CRM-001..008` | `0004` | `J2` | L |
| **EP-06** | Gestion Commerciale, Commandes, Confirmation Atomique & Retours | `M06` | **V1 Core** | MUST | `FR-CMD-001..010`, `FR-CMD-011` *(brouillon)*, `NFR-REL-003`, `004` | `0004`, `0005`, `0009` | `J2` | XL |
| **EP-07** | Connecteur WhatsApp Cloud API, Médias & Consentement | `M08` | **V1 Core** | MUST | `FR-WHA-001..012`, `NFR-REL-002`, `003`, `NFR-SEC-008` | `0005`, `0007` | `J3` | L |
| **EP-08** | Espace Discussions, Temps Réel SSE & Reprise Humaine Immédiate | `M07` | **V1 Core** | MUST | `FR-CONV-001..009`, `NFR-UX-001`, `002`, `004` | `0003`, `0005`, `0010`, `0011` | `J3` | L |
| **EP-09** | Passerelle IA, Outils Métier Contrôlés & Gouvernance Coûts | `M09` | **V1 Core** | MUST / SHOULD | `FR-IA-001..022`, `NFR-IA-001..004`, `NFR-REL-002` | `0005`, `0007`, `0010` | `J3` | XL |
| **EP-10** | Automatisations Commerciales Essentielles & Notifications | `M10` | **V1 Core** | MUST | `FR-AUTO-001..008`, `NFR-REL-003` | `0005`, `0007` | `J3` | M |
| **EP-11** | Livraisons Back-Office & PWA Livreur Hors-Ligne | `M11` | **V1 Core** | MUST | `FR-LIV-001..010`, `NFR-UX-003`, `NFR-OFF-001..005` | `0006`, `0007`, `0009`, `0011` | `J4` | XL |
| **EP-12** | Finances Opérationnelles, Caisse Livreurs & Remises | `M12` | **V1 Core** | MUST | `FR-FIN-001..009`, `NFR-REL-004` | `0004`, `0006`, `0011` | `J4` | L |
| **EP-13** | Reporting Essentiel, Imports Génériques & Portabilité | `M13`, `M14` | **V1 Core** | MUST | `FR-REP-001..004`, `FR-IMP-001..006`, `NFR-DATA-001..004`, `NFR-SEC-007`, `NFR-PERF-003` | `0004`, `0005`, `0007` | `J4` | L |
| **EP-14** | Campagnes Ciblées, Automatisations Avancées, IA Étendue & Devis | `M06`, `M09`, `M10` | **V1 Extended** | MUST / COULD | `FR-AUTO-009`, `FR-IA-011`, `FR-IA-023`, `FR-CMD-011` *(devis formel)* | `0005`, `0007` | `J5` | L |
| **EP-15** | Finances Enrichies, Exports Analytiques & Extensions Terrain | `M11`, `M12`, `M13`, `M14` | **V1 Extended** | SHOULD | `FR-FIN-010`, `FR-FIN-011`, `FR-REP-005`, `FR-IMP-007` | `0005`, `0006`, `0007` | `J5` | M |
| **EP-16** | Onboarding, Migration Externe & Déploiement d'une Instance Cliente | Hors socle *(Exploitation)* | **Instance** | MUST | `NFR-REL-001`, `NFR-MNT-004..008`, `NFR-BCK-001..004`, `NFR-SEC-002` | `0001`, `0008` | `J6` | M |

> **Hors backlog V1 (Phase 2 — Charter §7.3 & PRD §12) :** comptabilité générale réglementaire, achats/fournisseurs avancés, multi-entrepôts complexe, optimisation algorithmique des tournées, apps mobiles natives, IA prédictive, analyse avancée Meta Ads, connecteurs API Mobile Money / paiement automatique, connecteurs ERP tiers, multi-pays/multi-devises consolidé, marketplace d'extensions et portail centralisé avancé de gestion de parc.

---

## 3. Backlog détaillé — V1 Core (`EP-01` à `EP-13`)

### EP-01 — Socle Monorepo, CI, Persistance, S3 & Cycle de vie d'instance (`J0`)

**Objectif :** Construire les fondations techniques reproductibles du monorepo `tchoply/` avant la moindre fonctionnalité métier.  
**Dépendances :** Aucune (point de départ).  
**ADR :** `ADR-0001`, `ADR-0002`, `ADR-0003`, `ADR-0004`, `ADR-0005`, `ADR-0007`, `ADR-0008`.

#### `US-01.01` — Monorepo `tchoply/`, contrats OpenAPI et pipeline CI `[MUST | V1 Core | M]`
*En tant qu'équipe d'ingénierie, je dispose d'un monorepo TypeScript structuré avec contrats API générés et contrôles CI automatisés afin de garantir l'isolation des modules et la qualité dès le premier commit.*
- **Exigences :** `NFR-MNT-001`, `NFR-MNT-003`, `NFR-MNT-008`.
- **Tâches techniques :**
  - `[INFRA]` Initialiser Git et le workspace monorepo `tchoply/` (`apps/web`, `apps/api`, `apps/worker`, `packages/api-contracts`, `packages/ui`, `packages/config`, `infra/compose`, `infra/operations`).
  - `[BE]` Configurer NestJS (modules isolés, validation stricte DTO, génération OpenAPI `/api/v1`, gestionnaire d'erreurs à codes stables et corrélation).
  - `[FE]` Configurer Next.js + React + TypeScript, tokens initiaux du Design System (UX §7) et client typé généré depuis `packages/api-contracts`.
  - `[INFRA]` Configurer `packages/config` (validation stricte des variables d'environnement au démarrage, fail-fast si secret absent) et pipeline CI (lint, typecheck, tests unitaires, build OCI).
- **Critères de validation :**
  - Les trois apps (`web`, `api`, `worker`) démarrent en local avec un schéma de config validé.
  - Les types TypeScript front-end sont régénérés automatiquement depuis OpenAPI sans duplication manuelle.
  - La CI rejette toute erreur de type, violation de frontière de module ou échec de test.

#### `US-01.02` — Socle PostgreSQL/Prisma, Redis/BullMQ, Outbox, Idempotence et Observabilité `[MUST | V1 Core | L]`
*En tant que système métier, je dispose d'une couche de persistance transactionnelle, d'une file asynchrone fiable, d'une outbox transactionnelle et d'un moteur d'idempotence afin d'éviter toute perte d'événement ou doublon.*
- **Exigences :** `NFR-PERF-002`, `NFR-REL-003`, `NFR-OBS-001..004`.
- **Tâches techniques :**
  - `[DB]` Créer les tables socles `outbox_event`, `idempotency_record`, `audit_event` et la structure de migrations Prisma versionnées (stratégie expand/contract).
  - `[BE]` Implémenter le service transactionnel d'outbox (écriture atomique dans la transaction métier), l'enveloppe d'idempotence (même clé + même empreinte → résultat initial ; payload différent → refus `409`) et le service d'audit expurgeant les secrets.
  - `[WK]` Configurer Redis + BullMQ dans `apps/worker`, dispatcher d'outbox, backoff exponentiel borné et file d'échec permanent consultable (`DLQ`).
  - `[BE]` Mettre en place les logs JSON structurés (date UTC, niveau, `correlationId`, module, statut), endpoints `/health/live` et `/health/ready` (PostgreSQL, Redis, S3).
- **Critères de validation :**
  - Une coupure simulée de Redis pendant une écriture PostgreSQL conserve l'événement dans `outbox_event`, puis le worker le publie au retour de Redis.
  - Deux requêtes identiques portant la même clé d'idempotence retournent un résultat unique ; un payload modifié avec la même clé est rejeté.
  - Aucun secret ni mot de passe n'apparaît dans les logs JSON.

#### `US-01.03` — Adaptateur stockage objet privé S3 et gestion des médias `[MUST | V1 Core | M]`
*En tant que système, je stocke photos produits, médias WhatsApp et preuves terrain dans un stockage objet privé par instance afin de séparer les binaires de PostgreSQL et contrôler chaque accès.*
- **Exigences :** `NFR-SEC-002`, `NFR-SEC-003`, `FR-WHA-010`.
- **Tâches techniques :**
  - `[DB]` Créer la table `media_asset` (clé objet opaque, type MIME, taille, empreinte SHA-256, état, politique de rétention).
  - `[BE]` Implémenter l'interface interne `MediaStorageAdapter` et son adaptateur compatible S3 (validation MIME/extension/taille, compression image configurable, URLs signées temporaires).
  - `[BE]` Exposer `/api/v1/media/*` vérifiant les permissions de la ressource rattachée avant toute délivrance d'URL.
- **Critères de validation :**
  - Un fichier non autorisé (extension ou taille hors limite) est rejeté avant écriture objet.
  - Aucun objet S3 n'est accessible publiquement sans autorisation API préalable.

#### `US-01.04` — Packaging OCI, Docker Compose dédié, Provisionnement, Sauvegardes & Rollback `[MUST | V1 Core | L]`
*En tant qu'exploitant, je peux provisionner, mettre à jour, sauvegarder, restaurer et revenir en arrière sur une instance dédiée Tchoply de manière reproductible, conformément au palier de disponibilité et RPO/RTO retenu.*
- **Exigences :** `NFR-REL-001`, `NFR-SEC-002`, `NFR-SEC-004`, `NFR-MNT-003..007`, `NFR-BCK-001..004`.
- **Tâches techniques :**
  - `[INFRA]` Rédiger les Dockerfiles multi-stages OCI (`web`, `api`, `worker`), le template `infra/compose/` (réseaux privés PostgreSQL/Redis, reverse proxy TLS, limites de taille/débit) et le script de provisionnement en 6 étapes (Architecture §15.2).
  - `[INFRA]` Écrire les scripts `infra/operations/` : sauvegarde chiffrée PostgreSQL + manifeste S3 externalisée, restauration d'essai vérifiée, procédure de montée de version (sauvegarde préalable → migration → smoke tests) et rollback vers release compatible.
  - `[QA]` Tester le provisionnement complet d'une instance vierge, la montée de version et la restauration sur un environnement de test.
- **Critères de validation :**
  - Une instance vierge démarre en suivant les 6 étapes documentées sans édition manuelle de code.
  - Une sauvegarde chiffrée est restaurée avec succès sur une base vide et passe les contrôles de santé.
  - PostgreSQL et Redis ne sont exposés sur aucune interface publique.

---

### EP-02 — Authentification, Sessions PostgreSQL, RBAC & Administration d'instance (`J1`)

**Objectif :** Sécuriser l'accès à l'instance et permettre toute la configuration métier sans intervention développeur.  
**Dépendances :** `EP-01`.  
**ADR :** `ADR-0001`, `ADR-0003`, `ADR-0004`, `ADR-0011`.

#### `US-02.01` — Authentification, Sessions PostgreSQL (`user_session`) et Protection CSRF `[MUST | V1 Core | M]`
*En tant qu'utilisateur, je me connecte à mon instance Tchoply avec mes identifiants personnels et mes sessions peuvent expirer ou être révoquées immédiatement.*
- **Exigences :** `FR-AUTH-001`, `FR-AUTH-004`, `NFR-SEC-003`, `006`.
- **Tâches techniques :**
  - `[DB]` Créer les tables `user` (hachage mot de passe adaptatif Argon2/bcrypt) et `user_session` (jeton haché, expiration, révocation, motif, contexte appareil) (`ADR-0011`).
  - `[BE]` Implémenter `/api/v1/auth/login`, `/logout`, `/me`, `/csrf`, `/sessions/revoke` avec cookies `HttpOnly`/`Secure`/`SameSite=Lax`, protection CSRF sur toutes les mutations, rate limiting et messages d'erreur neutres.
  - `[BE]` Implémenter le cache de lecture Redis optionnel invalidé immédiatement sur révocation ou désactivation.
- **Critères de validation :**
  - Un utilisateur désactivé ne peut plus ouvrir de session et ses sessions existantes sont rejetées immédiatement (même après redémarrage Redis).
  - Une requête mutative sans jeton CSRF valide est refusée.
  - L'erreur de connexion ne révèle jamais si l'identifiant existe.

#### `US-02.02` — Utilisateurs, Rôles configurables et Contrôle RBAC Serveur `[MUST | V1 Core | L]`
*En tant qu'administrateur, je gère les comptes, les rôles et les permissions granulaires par module et portée de données, avec un jeu initial de 8 rôles standards modifiables.*
- **Exigences :** `FR-AUTH-002`, `FR-AUTH-003`, `NFR-SEC-001`, `005`.
- **Tâches techniques :**
  - `[DB]` Créer `role`, `permission`, `user_role`, `role_permission` + seed idempotent des 8 rôles standards et de la matrice cible initiale (PRD §4.3).
  - `[BE]` Implémenter les Guards/Decorators NestJS appliquant les 10 familles de permissions (`view`, `create`, `update`, `delete/archive`, `assign`, `validate`, `cancel`, `export`, `manage`, `approve`) et le filtrage de portée (`all` vs `assigned_only`).
  - `[BE]` Exposer `/api/v1/admin/users` et `/api/v1/admin/roles` avec journalisation `audit_event` sur chaque changement critique et révocation/rafraîchissement des sessions impactées.
- **Critères de validation :**
  - Toute route protégée appelée sans permission retourne `403` côté serveur même si l'interface est contournée.
  - La modification d'une permission d'un rôle prend effet sans redéploiement ni modification de code.
  - Un livreur ne peut accéder à aucune route CRM, catalogue complet ou finances globales.

#### `US-02.03` — Référentiels de configuration métier par instance `[MUST | V1 Core | M]`
*En tant qu'administrateur, je paramètre l'identité, les règles régionales, les zones de livraison, les modes de paiement, les modules activés et les formats de numérotation de mon entreprise sans toucher au code.*
- **Exigences :** `FR-ADM-001..004`, `NFR-MNT-002`.
- **Tâches techniques :**
  - `[DB]` Créer `company_profile`, `instance_setting`, `module_activation`, `numbering_rule`, `delivery_zone`, `payment_method`, `pipeline_stage`, `delivery_status_definition`, `proof_requirement`.
  - `[BE]` Implémenter `/api/v1/settings/*` avec validation typée, historique d'audit, préservation des données lors de la désactivation d'un module, et garde-fou interdisant de désactiver les contrôles de sécurité/intégrité.
  - `[BE]` Créer le générateur atomique de numérotation (`numbering_rule`) verrouillé en transaction PostgreSQL (aucun `MAX()+1`).
- **Critères de validation :**
  - Le préfixe de commande, la devise (code ISO + exposant), l'indicatif pays, les zones/frais et les modes de paiement sont entièrement configurables.
  - Désactiver un module masque ses routes/écrans sans supprimer les données historiques.

#### `US-02.04` — Shell Back-Office (`AppShell`), Connexion, Écrans Administration & Journal d'Audit `[MUST | V1 Core | M]`
*En tant qu'utilisateur, j'accède à une interface responsive adaptée à mon rôle et à l'identité visuelle de mon entreprise ; en tant qu'administrateur ou dirigeant, je consulte le journal d'audit.*
- **Exigences :** `FR-ADM-005`, `NFR-UX-001`, `002`, `004`, `005`.
- **Tâches techniques :**
  - `[FE]` Construire les composants socles dans `packages/ui` (`AppShell`, `PageHeader`, `DataTable`, `FilterBar`, `StatusBadge`, `PermissionGate`, `ConfirmDialog`, `ReasonField`, `EmptyState`, `Toast`/`InlineAlert`).
  - `[FE]` Implémenter `/login` (sans sélecteur multi-clients), la navigation adaptative par rôle et par `module_activation`, les pages `/administration/*` (profil, utilisateurs/rôles, paramètres métier) et la vue `/administration/audit` filtrable.
- **Critères de validation :**
  - Les menus masquent les modules désactivés ou interdits ; l'accès direct par URL retourne une page d'accès refusé sans fuite de données.
  - L'accent de marque d'instance respecte les contrastes sans altérer les couleurs sémantiques (UX §7.1).

---

### EP-03 — Catalogue Produits, Variantes & Tarification Serveur (`J1`)

**Objectif :** Fournir un référentiel produits autonome dont le backend est l'unique autorité tarifaire.  
**Dépendances :** `EP-01`, `EP-02`.  
**ADR :** `ADR-0004`, `ADR-0007`.

#### `US-03.01` — Catégories, Produits, Variantes stockables et Médias `[MUST | V1 Core | M]`
*En tant que gestionnaire catalogue, je crée, modifie, organise et archive des produits et variantes avec attributs configurables et images.*
- **Exigences :** `FR-CAT-001`, `FR-CAT-002`, `FR-CAT-004`.
- **Tâches techniques :**
  - `[DB]` Créer `product_category`, `product`, `product_variant` (avec variante par défaut automatique si produit simple et unicité SKU par instance), `product_media`.
  - `[BE]` Exposer `/api/v1/catalog/categories` et `/api/v1/catalog/products` (pagination, filtres, validation JSONB des attributs configurés, archivage sans suppression physique).
- **Critères de validation :**
  - Deux variantes ne peuvent pas partager le même SKU dans une instance.
  - Un produit archivé reste lisible dans les commandes existantes mais ne peut plus être ajouté à une nouvelle commande.

#### `US-03.02` — Tarifs versionnés, Promotions encadrées et Cloisonnement des coûts `[MUST | V1 Core | M]`
*En tant que responsable autorisé, je gère les prix de vente, promotions bornées dans le temps et prix de coût côté serveur avec historique complet.*
- **Exigences :** `FR-CAT-003`, `FR-CAT-007`.
- **Tâches techniques :**
  - `[DB]` Créer `product_price` (type `sale | promo | cost`, montant entier en unités mineures, devise, période `valid_from`/`valid_to`, contrainte de non-chevauchement par variante/type).
  - `[BE]` Implémenter le service serveur de résolution tarifaire (`PricingService`) : priorité au prix promotionnel actif valide à l'horodatage UTC, masquage strict des prix `cost` aux rôles sans permission financière/coût, et audit de toute modification de prix.
- **Critères de validation :**
  - Aucun prix promotionnel expiré ou futur n'est appliqué ; deux promotions simultanées sur une même variante sont rejetées.
  - Un commercial ou un livreur ne reçoit jamais le champ `cost` dans les réponses API.

#### `US-03.03` — Interfaces Catalogue et Recherche Produits `[MUST | V1 Core | S]`
*En tant que commercial ou gestionnaire, je recherche rapidement des produits par nom, SKU ou catégorie et consulte leurs informations et disponibilités indicatives.*
- **Exigences :** `FR-CAT-005`, `FR-CAT-006`, `NFR-PERF-001`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/catalogue` (liste paginée/cartes mobile, filtres, badge actif/archivé, disponibilité indicative) et la fiche détail/édition produit, variantes, tarifs et galerie médias (`UX §5.4`).
- **Critères de validation :**
  - Les champs de coût sont masqués aux rôles non autorisés ; le temps de recherche serveur respecte la cible `NFR-PERF-001`.

---

### EP-04 — Stocks Append-Only, Emplacements & Inventaires (`J1`)

**Objectif :** Garantir une gestion de stock anti-double-vente, auditable et reconstructible depuis un journal append-only.  
**Dépendances :** `EP-02`, `EP-03`.  
**ADR :** `ADR-0004`, `ADR-0009`.

#### `US-04.01` — Emplacements, Journal append-only et Projection transactionnelle `[MUST | V1 Core | L]`
*En tant que gestionnaire de stock, chaque entrée ou sortie est historisée dans un journal immuable et les quantités physique, réservée et disponible sont toujours exactes.*
- **Exigences :** `FR-STK-001`, `002`, `003`, `007`, `009`.
- **Tâches techniques :**
  - `[DB]` Créer `stock_location`, `stock_balance` (unicité variante/emplacement, version optimiste), `stock_movement` (append-only, `delta_physical`, `delta_reserved`, motif, acteur, clé d'idempotence source).
  - `[BE]` Implémenter `StockLedgerService` interdisant toute écriture directe sur `stock_balance` hors mouvement dans la même transaction PostgreSQL, plus commande de vérification/reconstruction de projection.
  - `[BE]` Exposer `/api/v1/stocks/balances`, `/movements`, `/entries`, `/exits` avec contrôle d'unité indivisible/décimale.
- **Critères de validation :**
  - Toute entrée ou sortie crée simultanément un `stock_movement` et met à jour `stock_balance` dans la même transaction.
  - Le recalcul depuis `stock_movement` correspond exactement à `stock_balance`.

#### `US-04.02` — Réservations atomiques anti-double-vente, Libération, Déstockage & Dérogation `[MUST | V1 Core | L]`
*En tant que système commercial, je verrouille et réserve le stock atomiquement à la confirmation d'une commande afin qu'aucune unité ne puisse être vendue deux fois simultanément.*
- **Exigences :** `FR-STK-004`, `005`, `010`, `012`, `NFR-REL-004`.
- **Tâches techniques :**
  - `[DB]` Créer `stock_reservation` et `reservation_line` (unicité allocation active par commande/ligne/variante/emplacement, marqueurs de dérogation et approbateur).
  - `[BE]` Implémenter `reserveForOrder` (verrouillage `SELECT ... FOR UPDATE` dans un ordre déterministe de `(variant_id, location_id)` pour éviter les deadlocks), `releaseReservation`, `consumeReservationOnDelivery` (delta physique négatif + delta réservé négatif atomique) et contrôle de dérogation hors stock (motif + permission dédiée + audit).
  - `[QA]` Écrire les tests automatisés de concurrence simultanée (2 transactions concurrentes sur la dernière unité → exactement 1 succès, 1 refus propre sans réservation partielle).
- **Critères de validation :**
  - Deux confirmations concurrentes sur la dernière unité n'aboutissent jamais à une sur-réservation.
  - Le déstockage définitif à la livraison ne peut jamais s'exécuter deux fois pour la même livraison.
  - Une dérogation hors stock est impossible sans activation instance + permission + motif.

#### `US-04.03` — Inventaires, Ajustements, Pertes et Alertes de seuil `[MUST | V1 Core | M]`
*En tant que gestionnaire de stock, je réalise des inventaires validés, j'enregistre pertes ou ajustements motivés et je reçois des alertes de seuil minimal.*
- **Exigences :** `FR-STK-006`, `008`, `011`.
- **Tâches techniques :**
  - `[DB]` Créer `inventory_count` (`draft → submitted → approved | rejected`) et `inventory_count_line`.
  - `[BE]` Implémenter les cas d'usage inventaire (écriture des mouvements `adjustment` uniquement après approbation), déclaration de `loss` avec motif obligatoire, et calcul/émission d'alertes sous seuil configuré.
- **Critères de validation :**
  - Un inventaire soumis mais non validé ne modifie pas `stock_balance`.
  - Un produit passant sous son seuil génère une alerte visible dans le module Stocks et le tableau de bord.

#### `US-04.04` — Interfaces Stocks, Mouvements, Alertes et Inventaires `[MUST | V1 Core | M]`
*En tant que gestionnaire de stock, je consulte clairement stock physique, réservé et disponible par emplacement et je saisis des mouvements tracés.*
- **Exigences :** `FR-STK-001..008`, `NFR-UX-001`, `004`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/stocks` (disponibilités séparées en 3 colonnes distinctes, journal des mouvements filtrable, vue alertes, formulaires dédiés d'entrée/sortie/perte/ajustement/inventaire avec motif obligatoire et aperçu d'effet — UX §5.4).
- **Critères de validation :**
  - Aucune quantité de stock n'est éditable « en ligne » comme un simple champ texte ; chaque ajustement passe par un formulaire motivé.

---

### EP-05 — CRM, Contacts, Opportunités & Fusion Contrôlée (`J2`)

**Objectif :** Centraliser prospects, clients, pipeline, affectations et historique sans doublons destructifs.  
**Dépendances :** `EP-02`.  
**ADR :** `ADR-0004`.

#### `US-05.01` — Fiches Contacts, Multi-identités normalisées et Sources d'acquisition `[MUST | V1 Core | M]`
*En tant que commercial, je crée et retrouve chaque prospect ou client par son numéro normalisé sans dupliquer sa fiche à chaque interaction.*
- **Exigences :** `FR-CRM-001`, `FR-CRM-002`, `FR-CRM-008`.
- **Tâches techniques :**
  - `[DB]` Créer `contact`, `contact_identity` (normalisation E.164 basée sur l'indicatif pays configuré de l'instance), `acquisition_source`, `contact_source_event`, `contact_note`, `contact_tag`.
  - `[BE]` Exposer `/api/v1/contacts` (recherche full-text/téléphone normalisé, filtres par portée RBAC, création/rattachement automatique appelé par les canaux entrants).
- **Critères de validation :**
  - Un numéro saisi avec ou sans indicatif pays configuré se normalise de manière identique et retrouve la fiche existante.
  - Les notes internes ne sont jamais exposées à un canal client.

#### `US-05.02` — Opportunités, Pipeline configurable, Affectations et Relances individuelles `[MUST | V1 Core | M]`
*En tant que responsable ou agent commercial, je qualifie les prospects dans le pipeline, j'affecte les dossiers et je programme des relances individuelles.*
- **Exigences :** `FR-CRM-004`, `005`, `006`, `007`.
- **Tâches techniques :**
  - `[DB]` Créer `opportunity`, `opportunity_stage_history`, `contact_assignment_history`, `follow_up`.
  - `[BE]` Implémenter les transitions de pipeline validées contre `pipeline_stage`, l'historisation des affectations et la chronologie unifiée d'un contact (`ActivityTimeline`).
- **Critères de validation :**
  - Tous les changements d'étape et d'affectation sont historisés en append-only.
  - Un commercial à portée restreinte ne consulte que les contacts/opportunités qui lui sont affectés.

#### `US-05.03` — Détection des doublons et Fusion contrôlée avec priorité `opt-out` `[MUST | V1 Core | M]`
*En tant qu'utilisateur autorisé, je rapproche et fusionne deux fiches doublons sans perdre d'historique ni réactiver un consentement marketing révoqué.*
- **Exigences :** `FR-CRM-003`.
- **Tâches techniques :**
  - `[DB]` Créer `contact_merge`.
  - `[BE]` Implémenter la détection de correspondances probables et le cas d'usage transactionnel de fusion : transfert des identités comme alias, rattachement des conversations/commandes/opportunités/notes, et règle de **priorité absolue à l'`opt-out`** sur `communication_consent` (Doc 05 §10.1).
- **Critères de validation :**
  - Si l'un des deux contacts fusionnés est en `opt-out`, le contact résultant conserve obligatoirement `opt-out` et enregistre un `consent_event`.
  - Aucune commande ou conversation n'est perdue ni orpheline après fusion.

#### `US-05.04` — Interfaces CRM (Liste Contacts, Fiche Contact, Pipeline & Fusion) `[MUST | V1 Core | M]`
*En tant qu'équipe commerciale, je gère contacts, pipeline et rapprochements de doublons dans des vues claires et responsives.*
- **Exigences :** `FR-CRM-001..008`, `NFR-UX-001`, `002`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/commercial/contacts`, fiche contact complète (`ActivityTimeline`, consentement/opt-out visible, commandes liées), `/commercial/pipeline` et flux de rapprochement/fusion avec aperçu avant confirmation (UX §5.3).
- **Critères de validation :**
  - L'écran de fusion présente explicitement les données conservées et l'état de consentement résultant avant confirmation.

---

### EP-06 — Gestion Commerciale, Commandes, Confirmation Atomique & Retours (`J2`)

**Objectif :** Transformer chaque besoin qualifié en commande validée côté serveur, cohérente avec les tarifs et les stocks, jusqu'au traitement des annulations et retours.  
**Dépendances :** `EP-03`, `EP-04`, `EP-05`.  
**ADR :** `ADR-0004`, `ADR-0005`, `ADR-0009`.

#### `US-06.01` — Brouillons, Calcul serveur et Récapitulatif versionné `[MUST | V1 Core | M]`
*En tant que commercial (ou via l'assistant IA), je prépare un brouillon de commande dont tous les prix, remises et frais sont calculés par le serveur, puis je produis un récapitulatif versionné pour confirmation.*
- **Exigences :** `FR-CMD-001`, `002`, `003`, `011` *(pré-commande/brouillon)*.
- **Tâches techniques :**
  - `[DB]` Créer `sales_order` (9 codes canoniques `order_status` : `draft`, `awaiting_confirmation`, `confirmed`, `preparing`, `ready`, `in_delivery`, `delivery_issue`, `delivered`, `cancelled` + `return_status: none | partial | full`), `order_line`, `order_transition`.
  - `[BE]` Implémenter `/api/v1/orders` (création/édition `draft`, passage `awaiting_confirmation` avec incrément de révision de récapitulatif, recalcul systématique serveur des prix/promos/frais de zone et plafonds de remise par rôle).
- **Critères de validation :**
  - Toute modification après présentation invalide la révision précédente du récapitulatif.
  - Les montants envoyés par le front-end sont ignorés au profit du calcul serveur.

#### `US-06.02` — Confirmation atomique idempotente et Réservation de stock `[MUST | V1 Core | L]`
*En tant qu'utilisateur autorisé, je confirme une commande de manière atomique : tarifs relus, stock réservé sous verrou, numéro séquentiel attribué et événements publiés dans l'outbox.*
- **Exigences :** `FR-CMD-004`, `005`, `006`, `009`, `010`, `NFR-REL-003`, `004`.
- **Tâches techniques :**
  - `[BE]` Implémenter `/api/v1/orders/{id}/confirm` en une seule transaction PostgreSQL suivant les 10 étapes de Domain Model §8.1 et Workflows §4.3 (déduplication, relecture prix/frais/statut produit non archivé, verrouillage stock, attribution numéro atomique `numbering_rule`, écriture snapshots, réservation stock, passage `confirmed`, transition + audit + outbox).
  - `[QA]` Tests d'intégration : changement de prix entre récapitulatif et confirmation, produit archivé entre-temps, double-clic idempotent, rupture concurrente sur dernière unité.
- **Critères de validation :**
  - Un échec de contrôle stock ou tarif annule toute la transaction : aucun numéro confirmé ni réservation partielle n'est créé.
  - Deux appels identiques avec la même clé d'idempotence ne créent ni double numéro ni double réservation.

#### `US-06.03` — Modifications post-confirmation, Préparation, Annulation & Retours post-livraison `[MUST | V1 Core | L]`
*En tant que commercial ou gestionnaire de stock, je fais progresser la commande (`preparing` → `ready`), j'ajuste ou j'annule avant livraison avec recalcul de réservation, et je traite un retour post-livraison sans altérer l'historique.*
- **Exigences :** `FR-CMD-007`, `008`, `009`, `FR-STK-005`, `011`.
- **Tâches techniques :**
  - `[DB]` Créer `order_return` (`requested | inspected | restocked | rejected`) et `order_return_line`.
  - `[BE]` Implémenter les transitions `confirmed → preparing → ready`, la modification post-confirmation avant sortie (delta stock atomique + nouvelle révision snapshot), l'annulation avant sortie (libération réservation unique), le refus d'annulation simple après `delivered`, et `/api/v1/orders/{id}/returns` (contrôle qualité → remise en stock par mouvement positif + mise à jour `return_status`).
- **Critères de validation :**
  - Annuler une commande confirmée libère exactement une fois ses réservations sans modifier le stock physique.
  - Annuler une commande déjà `delivered` est refusé ; un retour validé génère un mouvement compensatoire positif après inspection.

#### `US-06.04` — Interfaces Commandes, Éditeur Récapitulatif et Retours `[MUST | V1 Core | M]`
*En tant qu'utilisateur autorisé, je consulte la liste des commandes, je prépare et confirme un récapitulatif en toute sécurité et je suis son cycle complet (stock, livraison, paiements, retours, historique).*
- **Exigences :** `FR-CMD-001..010`, `NFR-UX-001`, `004`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/commandes`, éditeur Brouillon/Récapitulatif (bouton confirmation protégé contre double-clic, affichage ligne par ligne des ruptures de stock), `/commandes/:id` (6 sections : Résumé, Articles/Prix, Stock, Livraison, Paiements, Historique) et `/commandes/retours` (UX §5.5).
- **Critères de validation :**
  - Une rupture de stock à la confirmation met en évidence les lignes concernées sans perdre les saisies.

---

### EP-07 — Connecteur WhatsApp Cloud API, Médias & Consentement (`J3`)

**Objectif :** Connecter chaque instance à son propre compte WhatsApp Business Platform officiel de manière authentifiée, idempotente et conforme aux règles Meta.  
**Dépendances :** `EP-01`, `EP-02`, `EP-05`.  
**ADR :** `ADR-0005`, `ADR-0007`.

#### `US-07.01` — Configuration canal, Webhook signé Meta et Inbox idempotente `[MUST | V1 Core | M]`
*En tant qu'administrateur, je connecte le numéro WhatsApp Cloud API de mon entreprise et Tchoply ingère chaque webhook Meta de manière authentifiée et sans doublon.*
- **Exigences :** `FR-WHA-001`, `002`, `005`, `009`, `NFR-SEC-008`, `NFR-REL-003`.
- **Tâches techniques :**
  - `[DB]` Créer `channel_integration` (référence secret hors table) et `webhook_inbox` (unicité par intégration et ID événement/message externe).
  - `[BE]` Implémenter `WhatsAppCloudAdapter` et `/webhooks/meta/whatsapp` : challenge GET, vérification signature HMAC sur corps brut, limites de taille, persistance `webhook_inbox` + `outbox_event` avant réponse `200 OK`.
- **Critères de validation :**
  - Une requête webhook non signée ou altérée est rejetée (`401`/`403`) sans écriture métier.
  - Rejouer le même payload webhook 3 fois produit exactement 1 message métier.

#### `US-07.02` — Normalisation messages, Rattachement contact, Attribution Meta et Médias `[MUST | V1 Core | L]`
*En tant que commercial, chaque message entrant (texte, image, note vocale, document) crée ou retrouve le contact, capture la source publicitaire si présente et rend le média consultable en sécurité.*
- **Exigences :** `FR-WHA-002`, `010`, `012`, `FR-CRM-002`.
- **Tâches techniques :**
  - `[DB]` Créer `message`, `message_media`, `message_status_event`.
  - `[WK]` Traiter les webhooks entrants en worker : normalisation, rattachement/création contact + conversation, capture du `referral` publicitaire Meta dans `contact_source_event`, téléchargement asynchrone des médias Meta vers S3 privé (`US-01.03`) avec contrôle type/taille.
- **Critères de validation :**
  - Une note vocale ou une photo reçue via WhatsApp est enregistrée en S3 privé et rattachée à la bonne conversation.
  - La référence publicitaire *Click-to-WhatsApp* est enregistrée automatiquement lorsqu'elle est transmise par Meta.

#### `US-07.03` — Envoi sortant contrôlé, Fenêtre 24h, Templates et Statuts Meta `[MUST | V1 Core | L]`
*En tant qu'utilisateur ou automatisation, j'envoie des messages autorisés via WhatsApp en respectant strictement la fenêtre de 24h et les templates pré-approuvés.*
- **Exigences :** `FR-WHA-003`, `004`, `006`, `007`, `008`, `NFR-REL-002`.
- **Tâches techniques :**
  - `[DB]` Créer `message_template`.
  - `[BE]` `[WK]` Implémenter la file d'envoi sortant idempotente : vérification pré-envoi de la fenêtre de 24h depuis le dernier message entrant, validation du statut `approved` du template hors fenêtre, reprise bornée sur erreur transitoire, remontée claire des erreurs de politique Meta et mise à jour des statuts `sent/delivered/read/failed` sur webhook.
- **Critères de validation :**
  - Un message texte libre tenté au-delà de la fenêtre de 24h est bloqué côté serveur avec un code d'erreur explicite (aucune substitution silencieuse).
  - Une indisponibilité de Meta met le message en échec/retry visible sans bloquer le CRM, les commandes ou le stock.

#### `US-07.04` — Consentement et Opt-Out immédiat `[MUST | V1 Core | M]`
*En tant que plateforme conforme, j'enregistre et j'applique immédiatement les désinscriptions (opt-out) pour bloquer toute relance ou communication marketing non autorisée.*
- **Exigences :** `FR-WHA-011`, `FR-AUTO-008`.
- **Tâches techniques :**
  - `[DB]` Créer `communication_consent` (unicité contact/canal/finalité) et `consent_event` (append-only).
  - `[BE]` `[WK]` Détecter et enregistrer les demandes d'opt-out (commandes configurées ou action opérateur), annuler immédiatement les relances/envois marketing en file et bloquer tout futur envoi marketing pour ce contact.
- **Critères de validation :**
  - Dès qu'un contact passe en `opt-out`, toute relance marketing en file passe en `skipped`/`cancelled` et aucun envoi marketing ne part.

---

### EP-08 — Espace Discussions, Temps Réel SSE & Reprise Humaine Immédiate (`J3`)

**Objectif :** Offrir une boîte de réception centralisée en quasi-temps réel où la prise en charge humaine prime instantanément sur l'IA.  
**Dépendances :** `EP-02`, `EP-05`, `EP-06`, `EP-07`.  
**ADR :** `ADR-0003`, `ADR-0005`, `ADR-0010`, `ADR-0011`.

#### `US-08.01` — Modèle Conversationnel, Affectation, Priorité et Notes Internes `[MUST | V1 Core | M]`
*En tant que commercial, je gère mes conversations avec deux dimensions séparées (cycle + contrôle IA/humain), priorité, affectation et notes internes.*
- **Exigences :** `FR-CONV-001..004`, `009`.
- **Tâches techniques :**
  - `[DB]` Créer `conversation` (`cycle`: `new|open|waiting|resolved|closed`, `control_mode`: `ai_active|human_active|ai_paused`, `control_version`, `priority`), `conversation_assignment_history`, `conversation_event`, `conversation_note`.
  - `[BE]` Exposer `/api/v1/conversations/*` avec filtres (non lues, statut, affectation, priorité, mode IA/humain) et portée RBAC.
- **Critères de validation :**
  - Une `conversation_note` est stockée séparément de `message` et ne déclenche jamais d'envoi WhatsApp.
  - Résoudre ou fermer une conversation ne réactive jamais l'IA implicitement.

#### `US-08.02` — Pause IA, Reprise Humaine Immédiate et Réactivation Explicite `[MUST | V1 Core | M]`
*En tant que commercial, je prends la main en un clic et toute réponse IA en cours de génération est immédiatement bloquée.*
- **Exigences :** `FR-CONV-005`, `006`, `007`.
- **Tâches techniques :**
  - `[BE]` Implémenter `/api/v1/conversations/{id}/takeover`, `/pause-ai` et `/resume-ai` : incrément atomique de `control_version`, annulation des jobs IA non démarrés en file et garde-fou pré-envoi dans le worker comparant `control_version` et `control_mode` avant transmission à Meta.
  - `[QA]` Test d'intégration simulant une reprise humaine pendant une génération IA lente → réponse IA annulée et marquée `cancelled_by_takeover`, 0 message IA envoyé.
- **Critères de validation :**
  - Aucune réponse IA calculée sur une ancienne version de contrôle n'est envoyée après un clic de reprise humaine.
  - La réactivation de l'IA exige une action explicite autorisée et ne rejoue pas d'anciens jobs.

#### `US-08.03` — Flux Temps Réel SSE filtré RBAC avec rattrapage REST `[MUST | V1 Core | M]`
*En tant qu'opérateur connecté, je vois arriver en direct les nouveaux messages, statuts Meta, prises de main et alertes de mon périmètre, même après une coupure réseau.*
- **Exigences :** `NFR-PERF-001`, `NFR-OFF-001`, `NFR-SEC-001`.
- **Tâches techniques :**
  - `[BE]` Implémenter `/api/v1/events/stream` (SSE) alimenté par Redis Pub/Sub, authentifié via `user_session`, filtrant strictement les événements par droits RBAC de l'utilisateur et supportant `Last-Event-ID` + endpoint de rattrapage REST (`ADR-0010`).
  - `[FE]` Implémenter le client `EventSource` avec indicateur d'état temps réel, rattrapage automatique à la reconnexion et repli polling borné si SSE est coupé par un proxy réseau.
- **Critères de validation :**
  - Un commercial ne reçoit dans son flux SSE aucun événement de conversation hors de sa portée autorisée.
  - Après une coupure réseau simulée de 30 secondes, tous les messages reçus pendant la coupure apparaissent à la reconnexion sans doublon.

#### `US-08.04` — Interface Boîte de Réception *Discussions* (Desktop 3 zones & Mobile) `[MUST | V1 Core | L]`
*En tant que commercial, je traite conversations, médias/vocaux, notes internes, reprise humaine et préparation de commande depuis un seul écran ergonomique.*
- **Exigences :** `FR-CONV-001..009`, `NFR-UX-001`, `002`, `004`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/discussions` et `/discussions/:id` : 3 panneaux desktop (File filtrable, Fil actif + composeur texte/média/template avec contrôle fenêtre 24h, Contexte contact + commandes) et vues successives + drawer mobile.
  - `[FE]` Intégrer les composants `MessageBubble`, `ConversationComposer`, `AIControl` (badges distincts cycle vs mode IA/humain), lecteur audio + affichage transcription/fallback vocal, et action directe **« Préparer une commande »** pré-liée au contact et à la conversation (UX §5.2).
- **Critères de validation :**
  - Les notes internes se distinguent visuellement (libellé, icône, couleur) et le bouton d'envoi client est bloqué sur un template non approuvé ou hors fenêtre 24h.

---

### EP-09 — Passerelle IA, Outils Métier Contrôlés & Gouvernance Coûts (`J3`)

**Objectif :** Connecter un assistant IA indépendant du fournisseur aux données métier réelles via des outils serveur contrôlés, avec plafonds budgétaires et fallbacks fiables.  
**Dépendances :** `EP-03`, `EP-04`, `EP-05`, `EP-06`, `EP-07`, `EP-08`.  
**ADR :** `ADR-0005`, `ADR-0007`, `ADR-0010`.

#### `US-09.01` — Passerelle IA découplée, Configuration par capacité et Profils de consignes `[MUST | V1 Core | M]`
*En tant qu'administrateur, je configure les fournisseurs, modèles, consignes métier, ton et FAQ par instance et j'active ou désactive chaque capacité indépendamment.*
- **Exigences :** `FR-IA-018`, `NFR-IA-004`.
- **Tâches techniques :**
  - `[DB]` Créer `ai_configuration` (par catégorie `text | voice | media | tools`, fournisseur/modèle primaire et fallback, plafonds, seuils, référence secret hors table) et `ai_prompt_profile` (instructions, ton, FAQ, règles d'escalade, actions autorisées, versionnées).
  - `[BE]` Concevoir `AiGateway` et les interfaces `TextProviderAdapter`, `SpeechToTextAdapter`, `MediaAnalysisAdapter` isolant totalement les SDK externes des services domaine (`ADR-0007`).
- **Critères de validation :**
  - Désactiver une capacité empêche immédiatement tout appel fournisseur correspondant.
  - Remplacer un adaptateur fournisseur n'exige aucune modification des services Commande, Stock ou CRM.

#### `US-09.02` — Compréhension textuelle et Outils métier contrôlés côté serveur `[MUST | V1 Core | XL]`
*En tant que prospect sur WhatsApp, l'assistant comprend ma demande, consulte les vrais produits, prix, frais et stocks, qualifie mon besoin, prépare un brouillon de commande ou transfère vers un conseiller humain.*
- **Exigences :** `FR-IA-001..006`, `FR-IA-013..017`.
- **Tâches techniques :**
  - `[WK]` `[BE]` Implémenter le pipeline conversationnel textuel et le registre strict des outils serveur autorisés : `search_products`, `check_stock`, `calculate_delivery_fee`, `prepare_order_draft`, `propose_contact_qualification`, `suggest_follow_up`, `escalate_to_human`, ainsi que l'outil optionnel activable par instance `confirm_order_from_customer_approval` (lié à la révision exacte du récapitulatif approuvé par le client ou à un bouton interactif WhatsApp, exécutant la transaction atomique complète de Workflows §4.3).
  - `[BE]` Imposer que chaque outil invoque exclusivement les services domaine existants avec vérification des permissions, refus d'écriture critique directe (prix, remise exceptionnelle, dérogation hors stock, validation financière) et vérification de `control_version` avant toute réponse.
- **Critères de validation :**
  - L'IA ne peut pas modifier un prix, créer une commande confirmée sans passer par la transaction serveur ni contourner un blocage hors stock.
  - Toute demande ambiguë, litige ou demande explicite d'un humain déclenche `escalate_to_human` et passe la conversation en attente humaine visible.

#### `US-09.03` — Traitement vocal conditionné fournisseur et Fallbacks multimodaux `[SHOULD / MUST | V1 Core | M]`
*En tant que système, j'identifie les médias vocaux et images reçus, je transcris les notes vocales lorsque le fournisseur et l'instance l'activent, et j'applique un fallback explicite dans le cas contraire.*
- **Exigences :** `FR-IA-007..010`, `FR-IA-012` *(note : `FR-IA-008` est conditionné fournisseur / `DEC-004`)*.
- **Tâches techniques :**
  - `[WK]` Implémenter l'identification du type de média entrant (`voice`, `image`, `document`), l'appel conditionnel à `SpeechToTextAdapter` (si activé et supporté) puis réinjection du texte transcrit dans le pipeline `US-09.02` avec stockage de la transcription rattachée au message.
  - `[WK]` Implémenter les fallbacks déterministes (`FR-IA-009`, `FR-IA-012`) : si la transcription ou l'analyse média est désactivée, non supportée ou en échec, enregistrer le statut `fallback`, prévenir le client ou transférer proprement vers un humain sans inventer de contenu.
- **Critères de validation :**
  - Avec transcription désactivée ou fournisseur vocal en panne, la note vocale reste lisible par l'humain et un fallback contrôlé est déclenché.
  - Avec transcription activée et fournisseur valide, la note vocale est transcrite, affichée dans Discussions et exploitée pour répondre ou préparer un brouillon.

#### `US-09.04` — Journalisation IA, Plafonds budgétaires, Dégradation contrôlée et UI Admin IA `[MUST | V1 Core | M]`
*En tant qu'administrateur ou dirigeant, je suis les consommations et coûts IA par catégorie, je configure des plafonds budgétaires et j'édite les consignes sans risque de bloquer les ventes manuelles.*
- **Exigences :** `FR-IA-016`, `019..022`, `NFR-IA-001..003`.
- **Tâches techniques :**
  - `[DB]` Créer `ai_interaction` et `ai_tool_call` (catégorie, profil prompt, fournisseur/modèle, état, tokens/durée/coût mesurable, arguments expurgés).
  - `[BE]` Implémenter le contrôle de plafond pré-appel : alerte administrateur sur seuil, bascule automatique en mode dégradé / reprise humaine à 100 % du plafond, et continuité intégrale des opérations manuelles si le fournisseur IA tombe.
  - `[FE]` Implémenter l'écran `/administration/ia` (activation par capacité, choix fournisseur/modèle primaire & fallback sans secret, éditeur versionné `ai_prompt_profile`, tableau de consommation et jauges de plafond — UX §5.10).
- **Critères de validation :**
  - Atteindre le plafond budgétaire bloque les nouveaux appels IA, émet une alerte administrateur et bascule les conversations vers la file humaine sans erreur sur les modules manuels.

---

### EP-10 — Automatisations Commerciales Essentielles & Notifications (`J3`)

**Objectif :** Automatiser les notifications transactionnelles clés et les relances individuelles simples de façon traçable et respectueuse des règles Meta.  
**Dépendances :** `EP-06`, `EP-07`, `EP-08`.  
**ADR :** `ADR-0005`, `ADR-0007`.

#### `US-10.01` — Moteur d'automatisations événementielles et catalogue borné d'actions `[MUST | V1 Core | M]`
*En tant que responsable autorisé, j'active ou je suspends des règles événementielles contrôlées dont chaque exécution est idempotente et historisée.*
- **Exigences :** `FR-AUTO-001..003`, `005..007`, `NFR-REL-003`.
- **Tâches techniques :**
  - `[DB]` Créer `automation_definition` (événement, conditions versionnées, action du catalogue borné, état actif/pause) et `automation_execution` (unicité définition/version/événement/action, incluant le statut `skipped`).
  - `[BE]` Exposer `/api/v1/automations/*` (gestion des règles événementielles actif/pause, consultation de l'historique d'exécution et filtres d'erreurs).
  - `[WK]` Consommer les événements métier d'outbox (`order.confirmed`, `order.cancelled`, `mission.in_transit`, `mission.delivered`, `mission.failed`, etc.), évaluer les conditions et exécuter l'action de façon idempotente sans boucles de retry infinies.
- **Critères de validation :**
  - Rejouer le même événement métier ne déclenche pas deux notifications identiques.
  - Une règle suspendue ne produit plus d'exécution.

#### `US-10.02` — Notifications de cycle commande/livraison et Relances individuelles revalidées `[MUST | V1 Core | M]`
*En tant que commercial, les clients reçoivent les notifications autorisées de suivi et les relances individuelles programmées sont automatiquement annulées si le client répond ou se désinscrit.*
- **Exigences :** `FR-AUTO-004`, `008`, `FR-CRM-007`.
- **Tâches techniques :**
  - `[WK]` Implémenter le job planifié de relance individuelle appliquant les 7 préconditions pré-envoi de Workflows §7.3 (règle active, pas déjà convertie en commande, pas de réponse client ni prise en main humaine intervenue, pas d'`opt-out`, respect fenêtre/template Meta, plages horaires/cadence, idempotence) ; marquer `skipped` avec raison si une condition échoue.
  - `[WK]` Annuler automatiquement les relances en attente de la même séquence dès réception d'un message client entrant.
- **Critères de validation :**
  - Si un client répond ou envoie un opt-out avant l'échéance d'une relance planifiée, la relance passe en `skipped`/`cancelled` et ne part pas.
  - L'échec d'une notification après confirmation de commande n'annule jamais la commande.

#### `US-10.03` — Interface Automatisations essentielles et Historique d'exécution `[MUST | V1 Core | S]`
*En tant que responsable commercial ou administrateur, je visualise l'état des règles actives, les relances individuelles et les erreurs d'exécution.*
- **Exigences :** `FR-AUTO-005`, `006`, `007`, `NFR-UX-004`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/automatisations` (règles événementielles actif/pause, liste des relances individuelles, journal des exécutions `envoyé / ignoré + raison / échec temporaire / échec définitif` — UX §5.9).
- **Critères de validation :**
  - Chaque échec ou relance ignorée affiche clairement sa cause lisible (ex. opt-out, hors fenêtre 24h, client ayant déjà répondu).

---

### EP-11 — Livraisons Back-Office & PWA Livreur Hors-Ligne (`J4`)

**Objectif :** Coordonner la préparation et l'exécution des missions terrain avec une PWA utilisable en connectivité instable ou hors-ligne et validée par le serveur.  
**Dépendances :** `EP-02`, `EP-04`, `EP-06`, `EP-10`.  
**ADR :** `ADR-0006`, `ADR-0007`, `ADR-0009`, `ADR-0011`.

#### `US-11.01` — Missions Back-Office, 8 statuts canoniques, Affectation et Incidents `[MUST | V1 Core | L]`
*En tant que responsable logistique, je crée et affecte les missions de livraison, je suis leurs 8 statuts canoniques, leurs preuves et leurs incidents sans libérer indûment le stock.*
- **Exigences :** `FR-LIV-001`, `002`, `004`, `005`, `006`.
- **Tâches techniques :**
  - `[DB]` Créer `delivery_mission` (8 codes canoniques `planned`, `assigned`, `in_transit`, `arrived`, `delivered`, `failed`, `rescheduled`, `cancelled`, `version`), `delivery_mission_line` (quantité planifiée/remise/refusée), `mission_assignment_history`, `mission_transition`, `delivery_proof`, `delivery_incident`.
  - `[BE]` Exposer `/api/v1/deliveries/missions/*` (création depuis commande éligible, affectation/réaffectation avec motif et historique, transitions contrôlées, règle par défaut de maintien de réservation stock sur `failed`/`rescheduled` — `ADR-0009`).
- **Critères de validation :**
  - Une commande annulée ou déjà entièrement livrée ne peut pas recevoir de nouvelle mission active.
  - Passer une mission en `failed` ou `rescheduled` passe la commande en `delivery_issue` et maintient la réservation active par défaut.

#### `US-11.02` — API de Synchronisation Terrain par lot idempotent et Gestion des Conflits `[MUST | V1 Core | L]`
*En tant que serveur, je traite de manière atomique et idempotente les opérations saisies hors-ligne par la PWA livreur, je déstocke une seule fois à `delivered` et je détecte tout conflit de révision.*
- **Exigences :** `FR-LIV-004`, `005`, `007`, `009`, `010`, `NFR-REL-003`, `004`, `NFR-OFF-003..005`.
- **Tâches techniques :**
  - `[BE]` Implémenter `/api/v1/deliveries/sync` suivant Domain Model §8.2 : traitement atomique indépendant par opération du lot (UUID local), vérification session non révoquée (`ADR-0011`), affectation courante, révision de mission, présence des preuves obligatoires configurées (`proof_requirement`), consommation atomique de réservation + sortie physique stock à `delivered`, création d'un paiement en état `declared` si montant saisi, et retour détaillé par opération (`confirmed | already_processed | rejected | conflict`).
  - `[QA]` Tests de rejeu de lot, preuve manquante, mission réaffectée avant sync (conflit sans écrasement), et révocation de session avant sync.
- **Critères de validation :**
  - Rejouer un lot contenant une transition `delivered` ne déclenche jamais une seconde sortie de stock ni une seconde déclaration d'encaissement.
  - Si la mission a été réaffectée ou annulée côté back-office, le serveur retourne `conflict` et conserve la déclaration locale pour arbitrage humain.

#### `US-11.03` — PWA Livreur Hors-Ligne (Service Worker, IndexedDB, Preuves & Sync) `[MUST | V1 Core | XL]`
*En tant que livreur sur smartphone, je consulte mes missions assignées, j'enregistre statuts, preuves, incidents et encaissements même sans réseau, et je vois clairement ce qui est synchronisé ou en attente.*
- **Exigences :** `FR-LIV-003`, `004`, `005`, `006`, `007`, `008`, `009`, `NFR-UX-003`, `NFR-OFF-001..005`.
- **Tâches techniques :**
  - `[PWA]` Configurer le Service Worker (cache shell) et IndexedDB (données minimales des missions affectées, file d'opérations munies d'UUID locaux et blobs de preuves compressés ; zéro secret stocké — `ADR-0006`).
  - `[PWA]` Construire le shell dédié `/terrain/missions` (`Aujourd'hui`, `À venir`, `Terminées`), fiche mission compacte (appel direct, checklist `ProofCapture` photo/code/signature, bouton action principale, saisie « Déclarer un encaissement », motif incident) et `/terrain/synchronisation` (`SyncIndicator` : Synchronisé / En attente / Échec temporaire / Conflit).
  - `[PWA]` Implémenter la reprise automatique à la reconnexion et à l'ouverture de l'app (indépendante des restrictions arrière-plan Android), et la continuité de file sur expiration simple de session vs blocage/isolation sur révocation (`ADR-0011`).
- **Critères de validation :**
  - Couper le réseau, capturer une preuve photo + encaissement + passage livré → l'opération s'affiche **En attente de synchronisation** (jamais *Confirmée*), survit au rechargement du navigateur, puis se synchronise une seule fois au retour réseau.
  - Le livreur ne voit ni les stocks globaux, ni les marges, ni les missions d'autres livreurs.

#### `US-11.04` — Écrans Livraisons Back-Office et Résolution des Conflits `[MUST | V1 Core | M]`
*En tant que responsable logistique, je pilote l'ensemble des missions, je consulte les preuves reçues et je résous les incidents ou conflits de synchronisation terrain.*
- **Exigences :** `FR-LIV-001`, `002`, `005`, `006`, `010`, `NFR-UX-004`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/livraisons/missions` (vue groupée par statut, filtres livreur/zone/période, badges de conflit/sync) et `/livraisons/missions/:id` (historique affectations, réaffectation motivée, visionneuse sécurisée de preuves, résolution d'incidents et conflits offline — UX §5.6).
- **Critères de validation :**
  - Une déclaration terrain non encore confirmée ou en conflit est clairement distinguée d'une livraison confirmée.

---

### EP-12 — Finances Opérationnelles, Caisse Livreurs & Remises (`J4`)

**Objectif :** Tracer de manière irréfutable encaissements déclarés, paiements vérifiés, remboursements, remises de caisse et écarts sans jamais modifier l'historique financier.  
**Dépendances :** `EP-02`, `EP-06`, `EP-11`.  
**ADR :** `ADR-0004`, `ADR-0006`, `ADR-0011`.

#### `US-12.01` — Paiements déclarés vs vérifiés, Paiements partiels et Remboursements `[MUST | V1 Core | M]`
*En tant que comptable ou responsable financier, je distingue les encaissements déclarés des paiements vérifiés, je calcule le restant dû côté serveur et j'enregistre toute correction ou remboursement par écriture compensatoire.*
- **Exigences :** `FR-FIN-001..005`, `009`, `NFR-REL-004`.
- **Tâches techniques :**
  - `[DB]` Créer `payment` (`declared | verified | rejected | compensated`), `payment_transition`, `refund`.
  - `[BE]` Exposer `/api/v1/payments/*` : déclaration idempotente avec devise snapshot de commande et mode configuré (`payment_method`), vérification/rejet avec motif, calcul serveur du restant dû basé exclusivement sur les paiements `verified` et `refund` validés, et interdiction de suppression physique ou de montant négatif.
- **Critères de validation :**
  - Un paiement `declared` par un livreur n'est jamais compté comme paiement validé tant qu'un utilisateur autorisé ne l'a pas passé à `verified`.
  - Une correction post-validation crée une écriture compensatoire liée à l'opération initiale.

#### `US-12.02` — Remises de caisse, Séparation des tâches et Gestion des Écarts `[MUST | V1 Core | L]`
*En tant que livreur ou comptable, je soumets et je contrôle les remises de caisse avec protection contre le double rapprochement et suivi tracé de tout écart.*
- **Exigences :** `FR-FIN-006`, `007`, `008`, `009`.
- **Tâches techniques :**
  - `[DB]` Créer `cash_remittance`, `remittance_line` et `cash_discrepancy` (`open | resolved`, montant attendu/constaté, écart, motif, résolution et preuve).
  - `[BE]` Exposer `/api/v1/cash/remittances/*` : calcul serveur du total attendu non modifiable silencieusement, verrouillage transactionnel des paiements alloués (interdiction d'allouer un paiement au-delà de son montant ou dans deux remises), contrôle de séparation des tâches (validateur distinct du déclarant si configuré) et enregistrement/clôture des écarts sans modifier les paiements client.
- **Critères de validation :**
  - Un livreur ne peut pas valider sa propre remise lorsque la séparation des tâches est activée.
  - Les encaissements d'une remise validée ne peuvent plus être inclus dans une seconde remise.
  - Un écart crée un `cash_discrepancy` audité sans altérer le solde payé par le client.

#### `US-12.03` — Interfaces Finances Back-Office et Onglet PWA *Ma caisse / Remises* `[MUST | V1 Core | M]`
*En tant que comptable, je contrôle paiements, remises et écarts dans des zones visuellement séparées ; en tant que livreur, je soumets mes remises depuis la PWA.*
- **Exigences :** `FR-FIN-001..009`, `NFR-UX-001`, `005`.
- **Tâches techniques :**
  - `[FE]` Implémenter `/finances/encaissements`, `/finances/remises` (comparaison côte à côte attendu vs déclaré vs constaté, dialogue de validation ou d'écart motivé) et `/finances/ecarts` (`MoneyValue` distinguant toujours dû/déclaré/vérifié/écart — UX §5.8).
  - `[PWA]` Implémenter `/terrain/remises` dans la PWA livreur (encaissements non remis, total attendu serveur, formulaire de soumission sans bouton de validation finale — UX §5.7).
- **Critères de validation :**
  - Aucun montant financier global n'est visible aux rôles sans permission financière.

---

### EP-13 — Reporting Essentiel, Imports Génériques & Portabilité (`J4`)

**Objectif :** Fournir des tableaux de bord fiables par rôle, permettre l'onboarding autonome des données par import générique et garantir la portabilité intégrale des données client.  
**Dépendances :** `EP-02` à `EP-12`.  
**ADR :** `ADR-0004`, `ADR-0005`, `ADR-0007`.

#### `US-13.01` — Tableaux de bord opérationnels essentiels et Vue Rapports par rôle `[MUST | V1 Core | L]`
*En tant que dirigeant ou responsable de pôle, je consulte des indicateurs fiables, datés, filtrables par période et calculés directement sur les données métier autorisées.*
- **Exigences :** `FR-REP-001..004`, `NFR-PERF-001`, `003`.
- **Tâches techniques :**
  - `[BE]` Exposer `/api/v1/reports/dashboard` et `/api/v1/reports/*` avec agrégations indexées PostgreSQL (commercial, équipes, stocks, livraisons, finances opérationnelles, consommation IA) filtrées par portée RBAC et sans jamais mélanger CA confirmé, paiements déclarés et paiements vérifiés.
  - `[FE]` Implémenter `/dashboard` (variantes adaptées aux rôles Dirigeant, Commercial, Stock, Logistique, Comptable, Admin — UX §4) et `/rapports` (filtres période/emplacement/utilisateur, date de calcul et définition de chaque mesure — UX §5.11).
- **Critères de validation :**
  - Les montants du tableau de bord correspondent exactement aux commandes confirmées et paiements vérifiés en base.
  - Pendant le chargement, l'interface n'affiche jamais de `0` provisoire comme s'il s'agissait d'une valeur confirmée.

#### `US-13.02` — Moteur d'import générique CSV/Excel (Staging, Prévisualisation, Rapport) `[MUST | V1 Core | L]`
*En tant qu'administrateur, j'importe contacts, catalogue et stocks initiaux depuis un fichier CSV/Excel via un flux guidé avec prévisualisation, détection d'erreurs/doublons et rapport détaillé.*
- **Exigences :** `FR-IMP-001..004`, `006`.
- **Tâches techniques :**
  - `[DB]` Créer `import_batch` et `import_row` (`created → previewed → validated → processing → completed | completed_with_rejections | failed | cancelled`).
  - `[BE]` `[WK]` Implémenter `/api/v1/imports/*` : upload sécurisé, mapping de colonnes configurable, validation staging (formats, SKU uniques, numéros normalisés), détection de doublons, application transactionnelle par ligne valide (stock initial enregistré comme mouvement `initial_entry`), et génération du rapport d'exécution — zéro logique spécifique à un logiciel externe.
  - `[FE]` Implémenter l'assistant 5 étapes dans `/imports-exports` (UX §5.12).
- **Critères de validation :**
  - Un fichier contenant des lignes valides et invalides signale chaque erreur en prévisualisation et n'écrit aucune demi-entité.
  - Le rapport final distingue précisément lignes intégrées, ignorées et rejetées avec motif.

#### `US-13.03` — Export structuré de portabilité des données de l'instance `[MUST | V1 Core | M]`
*En tant que dirigeant ou administrateur autorisé, je peux exporter l'ensemble des données métier de mon instance dans un format ouvert et documenté afin de conserver la pleine maîtrise de mes données.*
- **Exigences :** `FR-IMP-005`, `NFR-DATA-001..004`, `NFR-SEC-007`.
- **Tâches techniques :**
  - `[DB]` Créer `export_job`.
  - `[BE]` `[WK]` Implémenter `/api/v1/exports/portability` : génération asynchrone d'une archive structurée (CSV/JSON documentés préservant identifiants métier, relations et historiques + manifeste des médias autorisés), stockée temporairement en S3 privé, avec double vérification des permissions (à la création et au téléchargement) et journalisation audit.
  - `[FE]` Intégrer l'onglet **Exports et portabilité** dans `/imports-exports` avec suivi d'état de job et téléchargement temporaire (UX §5.12).
- **Critères de validation :**
  - L'export contient exclusivement les données de l'instance autorisée et reste directement exploitable hors de Tchoply.

---

## 4. Porte de validation du V1 Core (Gate obligatoire avant V1 Extended)

Conformément au Charter v1.3 (§7), au PRD v1.4 (§10) et à la Roadmap v1.7, **aucun lot V1 Extended (`EP-14` / `EP-15`) n'est ouvert en livraison production avant validation complète de la porte V1 Core** :

| Axe | Critères vérifiables de franchissement | Référence |
| :--- | :--- | :--- |
| **Parcours E2E complet** | Un message WhatsApp entrant aboutit à un contact, une qualification (IA ou humaine), une commande confirmée avec réservation atomique, une préparation, une livraison PWA (avec coupure réseau simulée), une déclaration d'encaissement, une remise validée et un indicateur cohérent au tableau de bord. | PRD §10.1 |
| **18 scénarios métier** | Les 18 scénarios de recette de Business Rules & Workflows v0.3 §13 (concurrence dernier article, changement de prix, annulation/libération, livraison idempotente, conflit offline, preuve manquante, déclaration vs vérification, double remise impossible, écart tracé, double webhook, opt-out en file, reprise humaine pendant génération IA, refus valeur IA inventée, template manquant, échec notification post-confirmation, fusion avec priorité opt-out, révocation livreur offline, approbation inventaire) passent à 100 %. | Workflows §13 |
| **12 critères UX/UI** | Les 12 critères de recette de UX/UI Specification v0.3 §10 (permissions/URL directe, Discussions 3 zones/mobile, notes internes, pause IA, récapitulatif, erreurs stock ligne à ligne, états PWA, capture preuves, séparation financière, résolution conflits/écarts, accessibilité clavier/contraste, formats d'instance) sont validés. | UX/UI §10 |
| **Sécurité & Isolation** | Contrôles RBAC API vérifiés sur chaque module, zéro secret exposé, signature webhooks Meta vérifiée, test d'isolation entre deux instances déployées (DB, Redis, S3, logs, webhooks). | PRD §10.3 |
| **Exploitation & Cycle de vie** | Provisionnement vierge reproductible en 6 étapes exécuté, migrations versionnées testées, sauvegarde chiffrée et restauration complète vérifiées, procédure de rollback testée. | PRD §10.4 |

---

## 5. Backlog détaillé — V1 Extended (`EP-14` et `EP-15`)

Ces lots sont construits sur les mêmes modules et activables par instance via `module_activation` (zéro branche client).

### EP-14 — Campagnes Ciblées, Automatisations Avancées, IA Étendue & Devis (`J5`)

**Dépendances :** Franchissement de la **Gate V1 Core** (`EP-06`, `EP-07`, `EP-08`, `EP-09`, `EP-10`).  
**ADR :** `ADR-0005`, `ADR-0007`.

#### `US-14.01` — Campagnes ciblées de réactivation encadrées `[MUST | V1 Extended | L]`
*En tant que responsable commercial autorisé, je segmente une audience, je sélectionne un template Meta approuvé et je soumets une campagne à validation humaine obligatoire avant un envoi cadencé respectant l'opt-out.*
- **Exigences :** `FR-AUTO-009`, `FR-WHA-007`, `011`, `DEC-006`.
- **Tâches techniques :**
  - `[DB]` Créer `campaign` et `campaign_recipient` (`draft → audience_ready → pending_approval → approved → sending → completed | paused | cancelled`).
  - `[BE]` `[WK]` Implémenter `/api/v1/campaigns/*` : prévisualisation d'audience/exclusions, validation humaine explicite (invalidée si modification de l'audience ou du template), recontrôle individuel de l'opt-out et des limites Meta juste avant chaque envoi, throttling et suivi des statuts fournisseur.
  - `[FE]` Ajouter l'espace Campagnes (création, approbation distincte de l'enregistrement, suivi des statuts réels — UX §5.9).
- **Critères de validation :**
  - Impossible de lancer l'envoi d'une campagne sans approbation humaine enregistrée.
  - Toute désinscription survenue entre l'approbation et l'envoi bloque le destinataire concerné.

#### `US-14.02` — Séquences de relance multi-étapes et Paramétrage avancé de workflows `[SHOULD | V1 Extended | M]`
*En tant que responsable commercial, je configure des séquences conditionnelles multi-étapes qui s'interrompent automatiquement dès réponse ou conversion.*
- **Exigences :** Charter §7.2, PRD §3.2 & §5.9.
- **Tâches techniques :**
  - `[BE]` `[WK]` Étendre `automation_definition` pour supporter les étapes enchaînées à délais configurables, conditions combinées et garde-fous de fréquence maximale par contact.
  - `[FE]` Enrichir `/automatisations` avec l'éditeur de séquences et métriques d'exécution par étape.
- **Critères de validation :**
  - Une conversion ou réponse entrante à l'étape 1 annule immédiatement les étapes 2..N.

#### `US-14.03` — Analyse avancée des conversations, Analyse d'images conditionnée & Assistance interne IA `[COULD | V1 Extended | M]`
*En tant qu'équipe commerciale, je bénéficie de la classification automatique des prospects à relancer, de résumés/suggestions internes (toujours validés par un humain) et, si le fournisseur le permet, de l'analyse sémantique d'images.*
- **Exigences :** `FR-IA-011`, `FR-IA-023`, `DEC-005`.
- **Tâches techniques :**
  - `[WK]` Implémenter `MediaAnalysisAdapter` (activable par instance, fallback humain si désactivé/non supporté) et les tâches de classification des conversations sans commande.
  - `[BE]` `[FE]` Ajouter les suggestions internes IA (résumé de fil, brouillon de réponse ou de relance) marquées explicitement **Suggestion** dans Discussions, sans jamais envoyer au client sans clic opérateur.
- **Critères de validation :**
  - Aucune suggestion interne n'est transmise au client sans validation explicite de l'opérateur.

#### `US-14.04` — Cycle formel de Devis dédié `[SHOULD | V1 Extended | M]`
*En tant que commercial, j'émets des devis formels numérotés avec date de validité et je les convertis en commande soumise aux contrôles serveur courants.*
- **Exigences :** `FR-CMD-011`.
- **Tâches techniques :**
  - `[DB]` Créer `quote` et `quote_line` avec `numbering_rule` dédié.
  - `[BE]` `[FE]` Implémenter création, expiration, révision et conversion en brouillon/commande (avec relecture obligatoire des prix/stocks courants si expiré).
- **Critères de validation :**
  - Un devis expiré ne peut pas être converti avec d'anciens tarifs sans revalidation autorisée.

---

### EP-15 — Finances Enrichies, Exports Analytiques & Extensions Terrain (`J5`)

**Dépendances :** Franchissement de la **Gate V1 Core** (`EP-11`, `EP-12`, `EP-13`).  
**ADR :** `ADR-0005`, `ADR-0006`, `ADR-0007`.

#### `US-15.01` — Dépenses opérationnelles et Calcul des marges `[SHOULD | V1 Extended | M]`
*En tant que dirigeant ou comptable, j'enregistre les dépenses opérationnelles catégorisées et je suis les marges brutes et le résultat net opérationnel par produit et par période.*
- **Exigences :** `FR-FIN-010`, `FR-FIN-011`, `DEC-007`.
- **Tâches techniques :**
  - `[DB]` Créer `expense` (catégorie configurable, justificatif `media_asset`, état `draft | validated | compensated`).
  - `[BE]` Calculer les marges à partir des snapshots `order_line` et des coûts d'achat disponibles (un coût manquant remonte une marge « inconnue », jamais `0` — Domain Model §5.8), cloisonnées strictement aux rôles financiers/direction.
  - `[FE]` Ajouter l'onglet Dépenses dans `/finances` et la vue Marges dans `/rapports`.
- **Critères de validation :**
  - Un produit sans coût d'achat renseigné est signalé « marge inconnue » et ne fausse pas la marge globale.

#### `US-15.02` — Exports analytiques multi-formats (Excel / PDF) `[SHOULD | V1 Extended | M]`
*En tant que responsable autorisé, je génère des exports Excel et PDF filtrés (ventes, stocks, livraisons, finances) en traitement asynchrone.*
- **Exigences :** `FR-REP-005`, `FR-IMP-007`, `DEC-008`.
- **Tâches techniques :**
  - `[WK]` Étendre `export_job` avec des générateurs XLSX et PDF respectant les formats régionaux d'instance (devise, fuseau, date) et le filtrage RBAC strict.
  - `[FE]` Intégrer les actions d'export dans `/rapports` avec suivi de statut et lien temporaire S3.
- **Critères de validation :**
  - Un export lancé par un commercial ne contient jamais de colonnes de coûts ou de marges ni les commandes hors de son périmètre.

#### `US-15.03` — Fonctions complémentaires terrain et Notifications de secours `[SHOULD | V1 Extended | M]`
*En tant que responsable logistique, je peux activer un canal de notification de secours configurable pour les missions urgentes lorsque les notifications navigateur mobiles sont restreintes.*
- **Exigences :** `DEC-009`, `DEC-011`, Charter §7.2.
- **Tâches techniques :**
  - `[BE]` `[WK]` Ajouter la règle configurable de notification de secours vers l'agent terrain (ex. alerte interne via canal connecté) sur affectation urgente et étendre les actions offline validées si confirmé par les tests terrain.
- **Critères de validation :**
  - La notification de secours est activable/désactivable par instance sans dépendre des notifications push navigateur.

---

## 6. Séparation Socle Tchoply vs Lots d'Onboarding d'une Instance Cliente (`EP-16` — `J6`)

Conformément aux principes directeurs du Charter v1.3 (§4.2, §4.4, §5.4) et à l'exigence d'anonymisation complète, **aucune tâche propre à une entreprise cliente ne doit être intégrée dans le code du socle Tchoply**.

| Dimension | Socle Produit Tchoply (`EP-01` à `EP-15`) | Projet d'Onboarding / Déploiement d'Instance (`EP-16`) |
| :--- | :--- | :--- |
| **Code & Versionnement** | Code unique versionné (`tchoply/`), images OCI immuables, zéro branche client. | Sélection d'une release OCI signée et du fichier d'environnement/secrets dédié. |
| **Infrastructure & Domaines** | Templates `infra/compose/` et scripts génériques `infra/operations/`. | Allocation serveur/VPS, DNS, TLS, bucket S3 dédié, coffre secrets et destination de sauvegarde propres au client. |
| **Meta WhatsApp & IA** | Adaptateurs génériques (`WhatsAppCloudAdapter`, `AiGateway`) et gestion templates/plafonds. | Création/vérification du compte Meta Business du client, rattachement du numéro dédié, soumission des templates client, création des clés API IA propres au client. |
| **Paramétrage métier** | Écrans et API de configuration (`EP-02`). | Saisie des paramètres client : logo, devise, indicatif, préfixe commande, zones/frais, modes de paiement, rôles, consignes IA/FAQ, preuves obligatoires. |
| **Activation de modules** | Feature flags `module_activation` (`V1 Core` + options `V1 Extended`). | Activation sélective des modules retenus par l'offre commerciale de l'instance (ex. activation vocal/campagnes/marges/exports sans fork). |
| **Migration depuis outil historique** | Module générique d'import CSV/Excel (`US-13.02`) avec prévisualisation et rapport. | Extraction des fichiers du logiciel historique du client, nettoyage/normalisation hors socle vers le format CSV/Excel générique, contrôle de cohérence et bascule. |
| **Validation & Adoption** | Suites de tests automatisés et cahier de recette générique (Doc 08). | Recette sur les terminaux mobiles réels du client, test de restauration sur l'instance de production, formation par profil et mise en ligne. |

### Stories opérationnelles détaillées de `EP-16` (exécutées à chaque nouveau déploiement client)

#### `US-16.01` — Préparation environnement, domaine, S3, secrets et comptes tiers `[MUST | Instance | S]`
*En tant qu'exploitant, je prépare l'environnement dédié du client (hébergement selon le palier retenu, DNS/TLS, stockage objet S3, sauvegarde externalisée et démarches comptes Meta Business/IA) en amont pour ne pas bloquer le déploiement.*
- **Exigences :** `NFR-REL-001`, `NFR-SEC-002`, `NFR-BCK-001`, `NFR-BCK-004`.
- **Tâches techniques :**
  - `[INFRA]` Provisionner serveur/VPS (Palier Standard) ou services managés (Palier HA), DNS, certificats TLS, bucket S3 privé dédié, destination de sauvegarde chiffrée et coffre de secrets propre à l'instance.
  - `[INFRA]` Accompagner la vérification du compte Meta Business du client, le rattachement du numéro WhatsApp dédié, la soumission des templates et la création des clés API IA propres au client (piste lancée dès `J0`).
- **Critères de validation :**
  - Tous les secrets, domaines et comptes externes sont isolés et rattachés à l'instance cliente ; aucun compte partagé entre deux clients.

#### `US-16.02` — Provisionnement en 6 étapes et paramétrage métier complet `[MUST | Instance | S]`
*En tant qu'exploitant, j'installe une release OCI signée de Tchoply en suivant le runbook en 6 étapes puis je configure l'ensemble des référentiels métier du client sans aucune modification de code.*
- **Exigences :** `NFR-MNT-004..008`, `FR-ADM-001..004`.
- **Tâches techniques :**
  - `[INFRA]` Exécuter les 6 étapes de provisionnement (Architecture §15.2 et Doc 08 §6.2) : déploiement OCI Compose, migrations Prisma, seed RBAC initial, contrôle `/health/ready`.
  - `[QA]` Paramétrer profil entreprise, devise, indicatif, préfixes de commande, zones/frais, modes de paiement, rôles, `module_activation`, consignes IA/plafonds et preuves de livraison obligatoires.
- **Critères de validation :**
  - L'instance passe 100 % des smoke tests automatisés et de la vérification d'isolation (Doc 08 §6.1–6.2).

#### `US-16.03` — Préparation, nettoyage et import initial des données client `[MUST | Instance | M]`
*En tant qu'équipe d'onboarding, je nettoie et convertis les fichiers issus du logiciel historique du client vers le format CSV/Excel générique de Tchoply afin d'injecter catalogue, stocks initiaux et contacts sans corrompre la base.*
- **Exigences :** `FR-IMP-001..004`, `FR-IMP-006`, `DEC-017`.
- **Tâches techniques :**
  - `[INFRA]` Auditer les exports source hors socle, normaliser les numéros, SKU, catégories et stocks de départ via un script ponctuel d'instance (hors code Tchoply).
  - `[QA]` Exécuter l'assistant 5 étapes `US-13.02` (prévisualisation, résolution des rejets/doublons, contrôle conjoint quantités/tarifs/fiches clés).
- **Critères de validation :**
  - Le rapport d'import est archivé, les totaux de stock et tarifs importés concordent à 100 % avec le contrôle conjoint client.

#### `US-16.04` — Recette terrain, test de restauration, formation et bascule production `[MUST | Instance | M]`
*En tant que responsable de déploiement, je valide la plateforme sur les terminaux mobiles réels du client, je teste une restauration complète de sauvegarde et je forme chaque profil avant l'ouverture en production.*
- **Exigences :** `NFR-BCK-002`, `NFR-BCK-003`, `NFR-OFF-001..005`, `DEC-018`.
- **Tâches techniques :**
  - `[QA]` Exécuter la checklist Go/No-Go de mise en production (Doc 08 §8), y compris tests hors-ligne PWA sur téléphones réels, vérification Meta/IA, sauvegarde chiffrée et restauration sur base de test.
  - `[QA]` Réaliser les sessions de formation par rôle (direction, commerciaux, stock, logistique, livreurs, comptabilité) avec guides pratiques, vérifier l'alignement contractuel PI (`DEC-018`) et prononcer la bascule.
- **Critères de validation :**
  - PV de recette signé sur 100 % des vérifications obligatoires et restauration d'essai prouvée avant bascule.

---

## 7. Feuille de route d'implémentation incrémentale et dépendances

### 7.1. Graphe de dépendances et chemin critique

```mermaid
flowchart TD
    J0["J0 — Socle Monorepo, CI, DB, S3 & Infra Compose (EP-01)"]
    J1["J1 — Auth/Sessions, RBAC, Admin, Catalogue & Stocks (EP-02, EP-03, EP-04)"]
    J2["J2 — CRM, Fusion Opt-out, Commandes Atomiques & Retours (EP-05, EP-06)"]
    J3["J3 — WhatsApp API, Discussions SSE, IA Contrôlée & Automatisations (EP-07, EP-08, EP-09, EP-10)"]
    J4["J4 — Livraisons, PWA Hors-Ligne, Finances/Caisse, Reporting & Imports (EP-11, EP-12, EP-13)"]
    GATE{{"GATE V1 CORE — Validation 100 % des critères de sortie"}}
    J5["J5 — V1 Extended activable (EP-14, EP-15)"]
    J6["J6 — Provisionnement, Migration & Mise en production d'instance (EP-16)"]
    EXT["Piste parallèle dès J0 : Prérequis externes (Meta Business, templates, fournisseurs IA, hébergement)"]

    J0 --> J1
    J1 --> J2
    J2 --> J3
    J2 --> J4
    J3 --> GATE
    J4 --> GATE
    GATE --> J5
    GATE --> J6
    J5 -. activation optionnelle par instance .-> J6
    EXT -. prérequis .-> J3
    EXT -. prérequis .-> J6
```

> **Parallélisation possible :** dès validation de `J2` (CRM + Commandes + Stocks), une équipe ou des agents IA peuvent développer en parallèle `J3` (WhatsApp / Discussions / IA / Automatisations) et `J4` (Livraisons / PWA / Caisse / Reporting / Imports), puis converger sur la **Gate V1 Core**.

### 7.2. Plan de jalons incrémentaux et critères d'acceptation

| Jalon | Épics inclus | Séquence indicative* | Livrables démontrables | Critères vérifiables d'acceptation du jalon |
| :---: | :--- | :---: | :--- | :--- |
| **J0 — Fondations** | `EP-01` | Itération 1 | Monorepo `tchoply/`, CI verte, PostgreSQL/Prisma, Redis/BullMQ, outbox, idempotence, adaptateur S3, Compose + scripts provisionnement/backup/restore. | Provisionnement local/staging reproductible ; outbox survit à une coupure Redis ; test sauvegarde + restauration réussi ; zéro secret exposé. |
| **J1 — Socle Métier** | `EP-02`, `EP-03`, `EP-04` | Itérations 2–3 | Connexion/sessions PostgreSQL, 8 rôles RBAC configurables, paramètres d'instance, catalogue/promos serveur, journal de stock append-only et inventaires. | Test automatisé de concurrence stock (2 réservations sur dernière unité → 1 succès, 1 refus) ; révocation de session immédiate ; masquage coûts aux rôles non habilités. |
| **J2 — Vente & CRM** | `EP-05`, `EP-06` | Itérations 4–5 | Contacts normalisés, pipeline, fusion avec priorité `opt-out`, brouillons/récapitulatifs, confirmation atomique avec numérotation séquentielle, annulations et retours. | Confirmation commande atomique vérifiée sur changement de prix et produit archivé ; annulation libère 1 seule fois la réservation ; retour contrôlé crée un mouvement compensatoire. |
| **J3 — Conversationnel & IA** | `EP-07`, `EP-08`, `EP-09`, `EP-10` | Itérations 6–8 | Webhooks Meta signés/idempotents, médias privés, opt-out, Discussions 3 zones temps réel SSE, pause IA instantanée, passerelle IA + 7 outils serveur + plafonds/fallbacks, notifications & relances individuelles. | Rejeu webhook sans doublon ; reprise humaine bloque une réponse IA en cours de génération ; IA ne peut contourner ni prix ni stock ni permissions ; opt-out annule une relance en file ; plafond IA dégrade sans bloquer les ventes manuelles. |
| **J4 — Terrain, Caisse & Pilotage** | `EP-11`, `EP-12`, `EP-13` | Itérations 9–11 | Missions 8 statuts, PWA livreur hors-ligne (IndexedDB + preuves + conflits + remise caisse), paiements déclarés/vérifiés, remises & écarts, tableaux de bord par rôle, import CSV/Excel 5 étapes et export portabilité. | Test hors-ligne complet (coupure réseau → livraison + preuve + encaissement → reconnexion → 1 seule sortie stock) ; détection conflit sur réaffectation ; double remise impossible ; import sans demi-entité ; export portabilité vérifié. |
| **Gate V1 Core** | Consolidation QA | Itération 12 | Recette complète bout en bout, tests d'isolation entre 2 instances, audit sécurité, documentation exploitant. | **100 % des 18 scénarios métier, 12 critères UX/UI et critères PRD §10 validés.** Feu vert formel pour V1 Extended et mise en production. |
| **J5 — V1 Extended** | `EP-14`, `EP-15` | Itérations 13–14 | Campagnes ciblées validées humainement, séquences avancées, analyse d'images/assistance interne IA, devis formels, dépenses/marges, exports Excel/PDF et notifications de secours terrain. | Approbation humaine obligatoire et opt-out revérifié sur campagne ; marge « inconnue » si coût manquant ; exports filtrés RBAC. |
| **J6 — Mise en production Instance** | `EP-16` | Par déploiement | Provisionnement en 6 étapes sur environnement client dédié, paramétrage, migration initiale par import générique, recette terrain réelle et formation. | 9+ vérifications de mise en production signées sur l'instance dédiée, sauvegarde externalisée + restauration testées, équipe formée. |

*\*Séquencement indicatif en itérations de 2 semaines pour une équipe réduite (1 à 2 développeurs full-stack assistés d'agents IA). Les durées réelles dépendent de la vélocité constatée et de la taille d'équipe, et seront ajustées au démarrage.*

---

## 8. Matrice de traçabilité complète PRD v1.4 → Épics → Jalons

Cette matrice garantit que **100 % des 182 exigences du PRD v1.4** sont allouées au backlog et directement portées par au moins une user story (`182 / 182`).

| Groupe PRD | Quantité | Exigences | Épic(s) | Jalon(s) |
| :--- | :---: | :--- | :--- | :---: |
| **Authentification** | 4 | `FR-AUTH-001` à `FR-AUTH-004` | `EP-02` | `J1` |
| **Administration** | 5 | `FR-ADM-001` à `FR-ADM-005` | `EP-02` | `J1` |
| **CRM** | 8 | `FR-CRM-001` à `FR-CRM-008` | `EP-05`, `EP-07` (`002`) | `J2`, `J3` |
| **Catalogue** | 7 | `FR-CAT-001` à `FR-CAT-007` | `EP-03` | `J1` |
| **Stocks** | 12 | `FR-STK-001` à `FR-STK-012` | `EP-04`, `EP-06` (`005`, `011`) | `J1`, `J2` |
| **Commandes** | 11 | `FR-CMD-001` à `FR-CMD-010`, `FR-CMD-011` *(brouillon / devis)* | `EP-06` *(Core)*, `EP-14` *(devis Extended)* | `J2`, `J5` |
| **WhatsApp** | 12 | `FR-WHA-001` à `FR-WHA-012` | `EP-07` | `J3` |
| **Conversations** | 9 | `FR-CONV-001` à `FR-CONV-009` | `EP-08` | `J3` |
| **Intelligence Artificielle** | 23 | `FR-IA-001..010`, `012..022` *(Core/Cond.)* ; `FR-IA-011`, `023` *(Extended)* | `EP-09` *(Core)*, `EP-14` *(Extended)* | `J3`, `J5` |
| **Automatisations** | 9 | `FR-AUTO-001..008` *(Core)* ; `FR-AUTO-009` *(Extended)* | `EP-10` *(Core)*, `EP-14` *(Extended)* | `J3`, `J5` |
| **Livraisons** | 10 | `FR-LIV-001` à `FR-LIV-010` | `EP-11` | `J4` |
| **Finances** | 11 | `FR-FIN-001..009` *(Core)* ; `FR-FIN-010`, `011` *(Extended)* | `EP-12` *(Core)*, `EP-15` *(Extended)* | `J4`, `J5` |
| **Reporting** | 5 | `FR-REP-001..004` *(Core)* ; `FR-REP-005` *(Extended)* | `EP-13` *(Core)*, `EP-15` *(Extended)* | `J4`, `J5` |
| **Imports / Exports** | 7 | `FR-IMP-001..006` *(Core)* ; `FR-IMP-007` *(Extended)* | `EP-13` *(Core)*, `EP-15` *(Extended)* | `J4`, `J5` |
| **NFR Performance** | 3 | `NFR-PERF-001` à `NFR-PERF-003` | `EP-01`, `EP-03`, `EP-08`, `EP-13` | `J0`–`J4` |
| **NFR Fiabilité** | 4 | `NFR-REL-001` *(Infra/Instance)* ; `NFR-REL-002` à `NFR-REL-004` | `EP-01`, `EP-04`, `EP-06`, `EP-07`, `EP-11`, `EP-12`, `EP-16` | `J0`–`J4`, `J6` |
| **NFR Sécurité** | 8 | `NFR-SEC-001` à `NFR-SEC-008` | `EP-01`, `EP-02`, `EP-07`, `EP-13`, `EP-16` | `J0`–`J4`, `J6` |
| **NFR UX** | 5 | `NFR-UX-001` à `NFR-UX-005` | `EP-02`, `EP-08`, `EP-11` *(et tous les écrans)* | `J1`–`J4` |
| **NFR Hors-ligne** | 5 | `NFR-OFF-001` à `NFR-OFF-005` | `EP-08`, `EP-11` | `J3`, `J4` |
| **NFR Maintenabilité & Cycle de vie** | 8 | `NFR-MNT-001` à `NFR-MNT-008` | `EP-01`, `EP-02`, `EP-16` | `J0`, `J1`, `J6` |
| **NFR Sauvegarde & Restauration** | 4 | `NFR-BCK-001` à `NFR-BCK-004` | `EP-01`, `EP-16` | `J0`, `J6` |
| **NFR Observabilité** | 4 | `NFR-OBS-001` à `NFR-OBS-004` | `EP-01` *(transversal)* | `J0`–`J4` |
| **NFR Coûts IA** | 4 | `NFR-IA-001` à `NFR-IA-004` | `EP-09` | `J3` |
| **NFR Portabilité** | 4 | `NFR-DATA-001` à `NFR-DATA-004` | `EP-13` | `J4` |
| **TOTAL** | **182** | **133 `FR-*` + 49 `NFR-*`** | **16 Épics** | **`J0` à `J6`** |

---

## 9. Risques d'exécution et calendrier d'arbitrage des décisions ouvertes

### 9.1. Risques majeurs de planning et mesures d'atténuation

| Risque | Impact | Probabilité | Mesure d'atténuation intégrée au plan |
| :--- | :---: | :---: | :--- |
| **Délais de validation Meta Business et templates WhatsApp** | Élevé (bloque recette `J3`/`J6`) | Élevée | Lancer les démarches administratives Meta dès `J0` en piste parallèle ; développer `EP-07` avec un environnement sandbox/mock signé en attendant la validation production. |
| **Bugs de concurrence stock ou doublons offline découverts tardivement** | Critique | Moyenne | Rendre les tests automatisés de concurrence (`EP-04`), idempotence (`EP-01`, `EP-06`, `EP-07`) et conflits PWA (`EP-11`) bloquants dès leur jalon respectif (jamais repoussés en fin de projet). |
| **Restrictions d'exécution arrière-plan Android sur la PWA** | Moyen | Élevée | Déclencher la synchronisation à la reconnexion **et** à l'ouverture/retour au premier plan (`US-11.03`) ; prévoir le canal de secours configurable (`US-15.03`) ; tester sur appareils réels avant la Gate V1 Core. |
| **Dérapage de périmètre (mélange V1 Core / V1 Extended ou demandes spécifiques)** | Élevé | Élevée | Appliquer la Gate V1 Core (§4), isoler les options derrière `module_activation` et maintenir toute personnalisation client dans `EP-16` (configuration / mapping externe). |
| **Coût ou qualité insuffisante d'un fournisseur IA / STT vocal** | Moyen | Moyenne | Couche d'abstraction `AiGateway` (`ADR-0007`), plafonds budgétaires et fallbacks humains dès `J3` ; benchmark comparatif des fournisseurs avant l'entrée en `J3` (`DEC-012`). |
| **Données historiques client hétérogènes à l'onboarding** | Moyen | Élevée | Ne jamais polluer `US-13.02` par de la logique métier propriétaire ; auditer et nettoyer les exports source en amont dans `EP-16` avant bascule. |

### 9.2. Échéancier limite d'arbitrage des décisions PRD (`DEC-001` à `DEC-018`)

Les arbitrages socle préalables à `J0`/`J1` sont désormais **actés** dans le PRD v1.4 (`DEC-001`–`003`, `DEC-010`, `DEC-013`–`016`). Les décisions restantes relèvent exclusivement du choix de fournisseurs tiers ou du paramétrage d'un déploiement client donné :

| Statut / Jalon limite | Décisions concernées | Implications |
| :--- | :--- | :--- |
| **Actés socle (prêts pour `J0`–`J1`)** | `DEC-001`–`002` (8 presets RBAC configurables), `DEC-003` (multi-emplacement actif avec 1 défaut), `DEC-010` (PWA standard sans APK), `DEC-013` (`p95 ≤ 2 s`), `DEC-014`–`015` (2 paliers SLA & RPO/RTO Standard/HA), `DEC-016` (variantes 1 niveau + défaut). | Aucun blocage pour démarrer `J0`, `J1` et `J2`. |
| **Avant `J0` (exploitation)** | Sélection du fournisseur d'hébergement & S3 initial et choix du palier (Standard vs HA) pour le staging. | Nécessaire pour provisionner le staging dès la fin de `J0`. |
| **Avant `J3`** | Choix des fournisseurs IA texte/vocal/image (`DEC-012`), engagement vocal d'instance (`DEC-004`) et usage image (`DEC-005`). | Conditionne les adaptateurs fournisseurs réels (la passerelle et les mocks restent développables). |
| **Avant `J4`** | Affinage des extensions offline (`DEC-009`), règles de livraison partielle (Workflows §12) et format source d'import client (`DEC-017`). | Conditionne la recette terrain PWA et la préparation d'import `US-16.03`. |
| **Avant `J5` / `J6`** | Activation par instance des modules Extended : campagnes (`DEC-006`), dépenses/marges (`DEC-007`), exports Excel/PDF (`DEC-008`), notifications de secours (`DEC-011`) ; mise en conformité contractuelle PI (`DEC-018`). | Conditionne l'ouverture commerciale conforme au Charter v1.3. |

---

## 10. Lien avec le Document 08 et historique des versions

### 10.1. Articulation avec le Document 08 ([`QA_SECURITY_AND_DEPLOYMENT_PLAN.md`](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md))

Le Document 08 (`v1.0`) traduit directement ce backlog en :
- suite de tests automatisés rattachée à chaque jalon (`J0` à `J5`) ;
- protocole de recette de la **Gate V1 Core** (18 scénarios métier + 12 critères UX/UI + 9 vérifications obligatoires + tests de sécurité/isolation) ;
- plan de tests de gouvernance IA (plafonds, fallback, refus d'écriture critique, `confirm_order_from_customer_approval`) ;
- runbook détaillé de provisionnement, mise à jour, rollback, sauvegarde et restauration pour `EP-01` et `EP-16`.

### 10.2. Historique des versions

| Version | Date | Changements |
| :---: | :--- | :--- |
| **1.0** | 22 décembre 2026 | Création initiale du Product Backlog & Implementation Roadmap de **Tchoply** : découpage en 16 épics (`EP-01` à `EP-13` V1 Core, `EP-14` à `EP-15` V1 Extended, `EP-16` Onboarding d'instance), 59 user stories (48 V1 Core, 7 V1 Extended, 4 Onboarding d'instance) et tâches techniques par couche, porte de sortie V1 Core, jalons `J0` à `J6`, matrice de traçabilité complète des 182 exigences du PRD v1.3, gestion des risques et calendrier d'arbitrage `DEC-001` à `DEC-018`. |
| **1.1** | 26 décembre 2026 | Corrections d'audit : réaffectation de `NFR-REL-001` de `EP-13` vers `EP-01` (`US-01.04`) et `EP-16` (`US-16.01`) portant la couverture directe US à `182 / 182` ; ajout de l'outil optionnel `confirm_order_from_customer_approval` dans `US-09.02` ; mention explicite de `/api/v1/automations/*` et du statut `skipped` dans `US-10.01` ; rédaction complète des 4 stories `US-16.01`–`US-16.04` ; mise à jour de §9.2 avec les arbitrages socle actés et lien direct vers le Doc 08 (`v1.0`). |

**Statut : validé (v1.1) — feuille de route d'exécution officielle (validé le 26 décembre 2026).**
