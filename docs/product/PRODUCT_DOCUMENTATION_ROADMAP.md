# TCHOPLY — Product Documentation Roadmap

| Attribut | Valeur |
| :--- | :--- |
| **Produit** | **Tchoply** |
| **Version** | 1.6 |
| **Statut** | Actif — Cadre directeur de la documentation (Consolidé v1.6) |
| **Date de création** | 20 décembre 2026 |
| **Date de mise à jour** | 26 décembre 2026 |
| **Document parent** | [PRODUCT_VISION_AND_CHARTER.md](./PRODUCT_VISION_AND_CHARTER.md) *(v1.3)* |

---

## 1. Discipline documentaire : les 3 niveaux de séparation

Afin d'éviter toute dérive de périmètre, toute contradiction entre décisions métier et choix techniques, ou tout codage en dur d'un besoin client particulier, la documentation de **Tchoply** respecte une séparation stricte entre trois niveaux :

1. **Niveau 1 — Vision produit** *(ce que Tchoply doit devenir)* : identité, mission, positionnement, modèle de déploiement dédié, principes directeurs, gouvernance et hors-périmètre.
2. **Niveau 2 — Spécifications produit** *(ce que Tchoply doit faire)* : exigences fonctionnelles, parcours utilisateurs, règles métier, automates d'états, permissions, interfaces UX/UI et priorisation produit.
3. **Niveau 3 — Spécifications techniques & opérationnelles** *(comment Tchoply est construit, testé et exploité)* : architecture logicielle, choix de stack, schéma de base de données, contrats d'API, stratégie d'instance dédiée, sécurité, QA et déploiement.

### Séparation Socle produit vs Configuration client vs Cas pilote

Toute documentation produite doit explicitement distinguer :
- **Socle produit Tchoply** (`docs/`) : générique, réutilisable, sans référence codée en dur à un secteur ou à un client particulier.
- **Configuration d'instance client** : paramètres d'entreprise (nom, logo, devise, préfixe de commande, zones de livraison, modes de paiement, rôles, consignes IA, modèles Meta).
- **Documents commerciaux / projets pilotes** : documents propres à un client, utilisés comme **source de validation terrain** sans jamais dicter des règles codées en dur dans le socle.

---

## 2. Vue d'ensemble et ordre de production

| # | Document | Niveau | Chemin cible | Dépendances directes | Statut |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **1** | **Product Vision & Product Charter** | Niveau 1 — Vision | [`docs/product/PRODUCT_VISION_AND_CHARTER.md`](./PRODUCT_VISION_AND_CHARTER.md) | Aucune (document fondateur) | **validé** *(v1.3)* |
| **2** | **Product Requirements Document (PRD)** | Niveau 2 — Produit | [`docs/product/PRD.md`](./PRD.md) | Doc 1 *(+ intrants terrain génériques)* | **en cours** *(v1.4 consolidé — prêt pour validation)* |
| **3** | **Architecture & Technical Design Document** | Niveau 3 — Technique | [`docs/architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md`](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md) | Doc 1, Doc 2 | **en cours** *(v0.4 consolidé — prêt pour validation)* |
| **4** | **Domain Model & Database Design** | Niveau 3 — Technique | [`docs/architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md`](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md) | Doc 2, Doc 3 | **en cours** *(v0.4 consolidé — prêt pour validation)* |
| **5** | **Business Rules & Workflow Specifications** | Niveau 2 — Produit | [`docs/product/BUSINESS_RULES_AND_WORKFLOWS.md`](./BUSINESS_RULES_AND_WORKFLOWS.md) | Doc 2, Doc 3, Doc 4 | **en cours** *(v0.3 consolidé — prêt pour validation)* |
| **6** | **UX/UI Specification** | Niveau 2 — Produit | [`docs/ux/UX_UI_SPECIFICATION.md`](../ux/UX_UI_SPECIFICATION.md) | Doc 2, Doc 5 | **en cours** *(v0.3 consolidé — prêt pour validation)* |
| **7** | **Product Backlog & Implementation Roadmap** | Niveaux 2 & 3 | [`docs/product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md`](./BACKLOG_AND_IMPLEMENTATION_ROADMAP.md) | Doc 2, Doc 3, Doc 4, Doc 5, Doc 6 | **en cours** *(v1.1 consolidé — prêt pour validation)* |
| **8** | **QA, Security & Deployment Plan** | Niveau 3 — Opérations | [`docs/qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md`](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) | Doc 2, Doc 3, Doc 4, Doc 5, Doc 6, Doc 7 | **en cours** *(v1.0 consolidé — prêt pour validation)* |

### Registre transversal complémentaire

- **Architecture Decision Records (ADR)** (`docs/adr/ADR-XXXX-*.md`) — **Statut : actif et accepté** (`ADR-0001` à `ADR-0011`). Requis par la règle 10 de gouvernance du Charter : toute décision technique ou arbitrage structurant y est enregistré, justifié et daté.

> **Règle de séquence et statuts autorisés :** Les statuts documentaires officiels sont exclusivement `à produire`, `en cours`, `validé` et `à réviser`. Les dépendances forment un graphe strictement acyclique (`1 → 2 → 3 → 4 → 5 → 6 → 7 → 8`). L'ensemble des 8 documents du dossier de conception (Documents 1 à 8 et `ADR-0001` à `ADR-0011`) est désormais produit, harmonisé et prêt pour validation finale du propriétaire du produit avant le démarrage du jalon `J0`.

---

## 3. Fiches détaillées des 8 documents

### 1. Product Vision & Product Charter
- **Chemin :** [`docs/product/PRODUCT_VISION_AND_CHARTER.md`](./PRODUCT_VISION_AND_CHARTER.md)
- **Statut :** `validé` *(v1.3)*
- **Dépendances :** Aucune (référence racine).
- **Objectif :** Poser officiellement l'identité, la vision stratégique, le modèle de déploiement en instance dédiée, le cycle de vie des instances clientes, les piliers fonctionnels, la gouvernance de l'IA, la propriété intellectuelle du socle et les règles de gouvernance de Tchoply.
- **Contenu attendu :**
  - Présentation, problème fondamental, vision, mission et proposition de valeur.
  - Positionnement stratégique, cibles prioritaires et utilisateurs types.
  - Principes directeurs (source unique de vérité, instance dédiée, modularité, configuration avant spécifique, IA sous contrôle, fiabilité, UX terrain).
  - Modèle de déploiement dédié, **propriété intellectuelle & modèle de licence (§5.3)** et **cycle de vie des instances clientes (§5.4)**.
  - Piliers fonctionnels dont les **4 catégories de capacités IA (§6.6)** et leur **gouvernance technique (§8.2)**.
  - Découpage du périmètre en **V1 Core / V1 Extended / Phase 2**, chevauchements à affiner et prise en compte des besoins terrain (§7).
  - Intégrations clés, modèle économique, indicateurs de réussite, risques, principes d'architecture et gouvernance produit.

---

### 2. Product Requirements Document (PRD)
- **Chemin :** [`docs/product/PRD.md`](./PRD.md)
- **Statut :** `en cours` *(v1.4 consolidé — prêt pour validation finale)*
- **Dépendances :**
  - Document 1 — Product Vision & Product Charter (`validé` v1.3).
  - Intrants métier de validation terrain issus d'un cas d'usage pilote anonymisé, systématiquement généralisés en fonctionnalités configurables.
- **Objectif :** Traduire la vision Tchoply v1.3 en exigences fonctionnelles et non fonctionnelles précises, mesurables et sans ambiguïté, en structurant explicitement **V1 Core**, **V1 Extended** et **Phase 2**, ainsi que la séparation **socle produit / paramètres d'instance**.
- **Contenu attendu :**
  - Classification consolidée **V1 Core / V1 Extended / Phase 2**, arbitrage des chevauchements identifiés dans le Charter §7.4 et réconciliation avec le périmètre terrain retenu.
  - **Critères de sortie explicites du V1 Core** *(Definition of Done du noyau opérationnel complet avant passage au V1 Extended)*.
  - Personas, matrice cible des rôles et permissions configurables (RBAC + presets standards).
  - Exigences fonctionnelles (user stories / capacités + critères d'acceptation vérifiables) par module V1 Core puis V1 Extended : Authentification/Admin/RBAC, CRM, Catalogue & Stocks, Commandes, WhatsApp Cloud API, Conversations & reprise humaine, Assistant IA, Automatisations essentielles vs avancées & campagnes de réactivation, Livraisons & PWA mobile, Suivi opérationnel des encaissements & finances, Reporting essentiel vs avancé & Imports CSV/Excel.
  - Qualification détaillée des **4 catégories de capacités IA** (texte, vocal, images/médias, actions métier contrôlées) en capacités **obligatoires**, **optionnelles** et **conditionnées par les fournisseurs externes**, avec règles d'activation/désactivation par instance.
  - Catalogue complet des paramètres configurables par instance (identité, devise, préfixe commande, zones/frais, modes de paiement, templates Meta, modules actifs, capacités et plafonds IA, règles de preuve).
  - Exigences non fonctionnelles (performance, disponibilité, mode hors-ligne, idempotence, sécurité, conformité Meta, observabilité, maîtrise des coûts IA, portabilité des données client).
  - Indicateurs de succès quantitatifs et arbitrages majeurs consignés en ADR si structurants.

---

### 3. Architecture & Technical Design Document
- **Chemin :** [`docs/architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md`](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md)
- **Statut :** `en cours` *(v0.4 consolidé — prêt pour validation finale)*
- **Dépendances :**
  - Document 1 — Product Vision & Product Charter.
  - Document 2 — Product Requirements Document (PRD).
- **Objectif :** Définir l'architecture logicielle et technique complète du socle **monolithe modulaire** déployable en instances dédiées indépendantes, détailler le **cycle de vie complet des instances clientes** et concevoir la gouvernance technique des intégrations externes (WhatsApp, IA, stockage).
- **Contenu attendu :**
  - Choix de la stack technique (backend, frontend web, PWA/stockage local hors-ligne, base relationnelle, file asynchrone/workers, stockage médias, infrastructure) + **ADR associés** (`docs/adr/`).
  - Découpage en modules applicatifs internes, frontières de responsabilité et communication interne (événements domaine, files de tâches).
  - **Architecture du cycle de vie des instances clientes** (conforme au Charter §5.4) :
    - Socle commun versionné (code source unique, versionnement sémantique, migrations DB versionnées, documentation commune).
    - Isolation complète par instance (environnement applicatif, base de données, secrets et variables d'environnement, domaine, intégrations, paramètres métier, sauvegardes).
    - Processus reproductible de **provisionnement** en 6 étapes (préparation, déploiement, initialisation DB, configuration entreprise, connexion services externes, vérification).
    - Stratégie de **mises à jour** (déploiement nouvelle version du socle, migrations DB, contrôle de compatibilité, sauvegardes préalables, procédure de rollback, gestion des instances en décalage de version).
    - Stratégie de **personnalisation par configuration** sans branches de code client (et cadre de documentation d'éventuelles exceptions justifiées).
  - Couches d'abstraction et gouvernance des intégrations externes :
    - Connecteur WhatsApp Cloud API (webhooks, idempotence, fenêtre 24h, templates, statuts, retry).
    - **Couche d'abstraction IA** : multi-fournisseurs et modèles configurables par catégorie (texte, vocal, médias), routage, suivi des consommations, plafonds budgétaires, journalisation des interactions, gestion des erreurs/indisponibilités, mécanismes de **fallback**, activation/désactivation par instance et exécution exclusive d'outils métier contrôlés côté serveur.
    - Stockage objet/médias (compression, rétention/nettoyage) et extensibilité pour connecteurs futurs (paiements, Facebook/Instagram).
  - Architecture hors-ligne de la PWA terrain (file de synchronisation locale, gestion des conflits, idempotence).
  - Contrats d'API principaux, authentification/autorisation, journalisation, observabilité et sauvegardes.

---

### 4. Domain Model & Database Design
- **Chemin :** [`docs/architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md`](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md)
- **Statut :** `en cours` *(v0.4 consolidé — prêt pour validation finale)*
- **Dépendances :**
  - Document 2 — Product Requirements Document (PRD).
  - Document 3 — Architecture & Technical Design Document.
- **Objectif :** Spécifier le modèle conceptuel du domaine métier et le schéma relationnel de référence par instance, en modélisant rigoureusement les **configurations propres à chaque instance**, la cohérence transactionnelle, la traçabilité IA et l'évolutivité sans refonte.
- **Contenu attendu :**
  - Dictionnaire des entités métier et diagramme entité-relation (ERD) :
    - **Configuration et gouvernance d'instance** (profil entreprise, identité visuelle, devise, formats de séquence, zones/frais de livraison, modes de paiement, feature flags de modules V1 Core/Extended, activation des capacités IA, fournisseurs/modèles configurés, plafonds budgétaires IA, templates Meta, règles d'automatisation).
    - Utilisateurs, rôles configurables, permissions et journal d'audit.
    - Contacts/Prospects/Clients, catalogue/produits/variantes/attributs configurables, emplacements/stocks/mouvements/réservations, commandes/lignes/frais.
    - Conversations, messages (texte, vocal, images/médias), statuts de transcription/analyse, sources d'acquisition, consignes IA et **journaux d'interactions & consommations IA**.
    - Automatisations, relances, campagnes ciblées, consentements/opt-out, missions de livraison/preuves/sync logs, encaissements/remises de caisse/écarts/dépenses.
  - Contraintes d'intégrité forte : clés uniques, clés d'idempotence (webhooks WhatsApp, sync hors-ligne), séquences paramétrables de commande, verrous transactionnels anti-double vente.
  - Règles de modélisation du stock (stock physique vs stock réservé vs stock disponible ; support mono ou multi-emplacements simples).
  - Stratégie d'indexation, d'archivage, d'**export complet des données client (portabilité)** et de **versionnement des migrations de base de données** compatible avec les mises à jour et rollbacks multi-instances.

---

### 5. Business Rules & Workflow Specifications
- **Chemin :** [`docs/product/BUSINESS_RULES_AND_WORKFLOWS.md`](./BUSINESS_RULES_AND_WORKFLOWS.md)
- **Statut :** `en cours` *(v0.3 consolidé — prêt pour validation finale)*
- **Dépendances :**
  - Document 2 — Product Requirements Document (PRD).
  - Document 3 — Architecture & Technical Design Document.
  - Document 4 — Domain Model & Database Design.
- **Objectif :** Formaliser de manière déterministe toutes les règles métier critiques, les machines à états backend et l'**encadrement strict des actions de l'IA** (y compris face aux erreurs fournisseurs, plafonds budgétaires et opérations hors-ligne).
- **Contenu attendu :**
  - Machines à états complètes et transitions autorisées :
    - Cycle de vie d'une commande (création, confirmation, préparation, affectation, livraison, clôture, annulation, retour).
    - Cycle de vie d'une mission de livraison (statuts terrain, échec, report, preuves obligatoires).
    - Cycle de vie d'une conversation et arbitrage IA / Humain (pause IA instantanée, transfert, réactivation).
    - Cycle de vie financier d'une commande et d'une remise de caisse (encaissement déclaré, solde agent terrain, validation, gestion des écarts).
  - Règles de stock transactionnelles (réservation atomique, déstockage définitif, libération sur annulation/retour, exception hors-stock soumise à permission admin).
  - **Encadrement strict des actions de l'IA et matrice de gouvernance (IA / Automatisation / Serveur / Humain)** :
    - Workflows autorisés pour chacune des 4 catégories IA (texte, vocal, images/médias, actions métier : recherche produits, consultation stocks, calcul frais, préparation commandes, qualification contacts, préparation relances, transfert humain).
    - Interdiction formelle de modification directe des données critiques sans contrôle serveur (prix, stock, droits, validations).
    - Comportements de **fallback** en cas d'indisponibilité d'un fournisseur IA, de capacité vocale/multimodale non supportée ou désactivée sur l'instance, ou d'atteinte du plafond budgétaire.
  - Règles de conformité WhatsApp / Meta (calcul de la fenêtre de 24h, catégories Service/Utility/Marketing, blocage automatique en cas d'opt-out, validation humaine obligatoire des campagnes, contrôle de cadence).
  - Gestion des cas limites et pannes : double webhook, double soumission hors-ligne, changement de prix entre devis IA et validation, perte de réseau, écart de caisse.

---

### 6. UX/UI Specification
- **Chemin :** [`docs/ux/UX_UI_SPECIFICATION.md`](../ux/UX_UI_SPECIFICATION.md)
- **Statut :** `en cours` *(v0.3 consolidé — prêt pour validation finale)*
- **Dépendances :**
  - Document 2 — Product Requirements Document (PRD).
  - Document 5 — Business Rules & Workflow Specifications.
- **Objectif :** Spécifier l'architecture d'information, les parcours utilisateurs, les écrans clés et les principes d'ergonomie pour le back-office Web et la PWA terrain, adaptés aux contraintes de connectivité, aux rôles et aux modules/capacités activés par instance.
- **Contenu attendu :**
  - Principes ergonomiques et système de design (simplicité, rapidité, responsive, personnalisation visuelle par instance).
  - Architecture de navigation par rôle et adaptation dynamique aux modules et capacités activés sur l'instance (V1 Core vs V1 Extended, capacités IA activées/désactivées).
  - Parcours clés et spécifications d'écrans :
    - Administration de l'instance (paramètres métier, rôles/permissions, gouvernance IA, consommation & plafonds).
    - Tableau de bord et rapports opérationnels.
    - Espace *Discussions* (fil WhatsApp, notes vocales/médias, pause IA 1 clic, alertes de fallback/transfert IA, fiche client & commande contextuelles).
    - Catalogue produits, journal des stocks et alertes.
    - Gestion des commandes, automatisations/relances et validation humaine des campagnes (V1 Extended).
    - Suivi de caisse, remises et écarts.
    - PWA mobile terrain (mode faible connectivité/hors-ligne, indicateurs d'état de synchronisation, capture photo/code preuve, appel direct).
  - Gestion des états d'interface (chargement, hors-ligne, conflits de synchronisation, erreurs serveur, confirmations critiques).

---

### 7. Product Backlog & Implementation Roadmap
- **Chemin :** [`docs/product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md`](./BACKLOG_AND_IMPLEMENTATION_ROADMAP.md)
- **Statut :** `en cours` *(v1.1 consolidé — prêt pour validation finale)*
- **Dépendances :**
  - Document 2 — Product Requirements Document (PRD).
  - Document 3 — Architecture & Technical Design Document.
  - Document 4 — Domain Model & Database Design.
  - Document 5 — Business Rules & Workflow Specifications.
  - Document 6 — UX/UI Specification.
- **Objectif :** Découper la réalisation de Tchoply en épics, lots techniques et jalons incrémentaux exploitables par l'équipe et les agents IA de développement, en priorisant strictement la validation du **V1 Core** avant le **V1 Extended**, tout en permettant les configurations de chaque instance.
- **Contenu attendu :**
  - Découpage en épics, modules et user stories/tâches techniques classés en **V1 Core** puis **V1 Extended** (avec dépendances et traçabilité vers les ADR).
  - Plan de livraison incrémental par jalons vérifiables avec validation explicite des **critères de sortie du V1 Core** avant ouverture des lots V1 Extended.
  - Séparation explicite entre tâches **socle Tchoply** (incluant l'outillage reproductible de provisionnement et de migration DB) et tâches **déploiement/migration d'instance** (ex. import CSV/Excel générique vs mapping propre aux données source du client).
  - Critères d'acceptation par jalon et gestion des risques planning (notamment délais de validation Meta Business).

---

### 8. QA, Security & Deployment Plan
- **Chemin :** [`docs/qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md`](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md)
- **Statut :** `en cours` *(v1.0 consolidé — prêt pour validation finale)*
- **Dépendances :**
  - Document 2 — Product Requirements Document (PRD).
  - Document 3 — Architecture & Technical Design Document.
  - Document 4 — Domain Model & Database Design.
  - Document 5 — Business Rules & Workflow Specifications.
  - Document 6 — UX/UI Specification.
  - Document 7 — Product Backlog & Implementation Roadmap.
- **Objectif :** Définir la stratégie complète de tests, de sécurité, de recette et d'exploitation multi-instances dédiées, couvrant explicitement le provisionnement, les mises à jour, la restauration et l'isolation des environnements clients.
- **Contenu attendu :**
  - Stratégie de tests automatisés (unitaires, intégration transactionnelle, concurrence stock, idempotence webhooks/sync, E2E) et cahier de recette terrain (intégrant et généralisant les 9 vérifications obligatoires issues du pilote).
  - **Tests de gouvernance IA** : impossibilité de contourner les contrôles serveur, respect des plafonds budgétaires, comportement de fallback en cas d'indisponibilité fournisseur ou de capacité désactivée, journalisation des interactions.
  - **Tests du cycle de vie et de l'isolation des instances clientes** :
    - **Tests de provisionnement** : déploiement complet reproductible d'une nouvelle instance vierge (6 étapes + smoke tests).
    - **Tests de mise à jour et de rollback** : montée de version du socle commun, migrations DB ascendantes/contrôle de compatibilité, retour arrière validé et vérification sur instances en décalage de version.
    - **Tests de sauvegarde et de restauration** : sauvegarde préalable, restauration complète sur environnement de test (RPO/RTO vérifiés) et export de portabilité des données client.
    - **Tests d'isolation des instances** : vérification stricte de non-fuite entre instances (bases de données, secrets/variables, stockage médias, webhooks Meta, logs).
  - Exigences et contrôles de sécurité (RBAC/cloisonnement strict, gestion des secrets par instance, signature des webhooks Meta, journal d'audit, chiffrement).
  - Runbook d'exploitation, supervision/alerting et procédures de maintenance multi-instances.

---

## 4. État de l'existant & points d'alignement identifiés (Audit initial)

### 4.1. Documents préexistants dans le dépôt

| Fichier | Nature | Statut vis-à-vis du socle Tchoply |
| :--- | :--- | :--- |
| Proposition commerciale pilote (source Markdown) | Document commercial client | Conservée intacte. Sert d'intrant terrain pour valider la V1, sans modifier les règles produit génériques. |
| Proposition commerciale pilote (export PDF) | Export du document commercial | Conservé intact comme livrable client daté. |

> **Note d'audit :** Aucun code source, dépôt Git ou document technique antérieur n'était présent lors de l'initialisation. Le document commercial d'un déploiement pilote de référence est conservé séparément comme intrant terrain ; l'ensemble de la documentation produit (`docs/`) est intégralement anonymisé et utilise exclusivement **Tchoply** comme nom de la plateforme.

### 4.2. Spécificités d'un déploiement pilote à maintenir strictement configurables (ne jamais coder en dur)

Les éléments suivants, observés dans les intrants terrain d'un déploiement pilote, doivent être traités par configuration d'instance ou outillage de migration externe dans le PRD et l'Architecture :

- **Domaine métier et catalogue** (familles, produits, attributs, garanties) → catégories et attributs configurables.
- **Format de numérotation des commandes** (`ORD-2026-000001`) → préfixe et séquence configurables par instance.
- **Zones, devise, téléphone et frais** → données de configuration d'instance.
- **Modes de paiement** (espèces, transfert mobile, virement) → liste configurable par instance.
- **Migration depuis un outil existant** → import générique CSV/Excel dans le socle Tchoply + préparation et mapping propres à l'instance.
- **Consignes IA, ton, FAQ et templates WhatsApp** → paramétrables depuis le back-office par instance.

### 4.3. Contradictions / arbitrages à trancher avant ou pendant le PRD

1. **Clause de cession du code source (proposition commerciale pilote vs Charter §5.3) — *Décision actée* :** le code source du socle Tchoply reste la propriété exclusive de son éditeur. L'option de cession intégrale figurant dans le document commercial antérieur est écartée et devra être retirée avant contractualisation, avec formalisation de la licence d'exploitation dédiée.
2. **Positionnement commercial du pilote :** décider s'il convient de conserver le document commercial en archive ou d'émettre une révision présentant explicitement Tchoply et les paramètres de l'instance; statuer sur l'archivage des fichiers de travail.
3. **Alignement V1 Core / V1 Extended avec les engagements terrain :** le vocal, les campagnes de réactivation, les dépenses/marges et les exports avancés sont demandés pour le pilote mais ne sont pas tous inclus au même niveau dans le socle. Le PRD doit distinguer le périmètre générique et les capacités à activer pour une instance donnée.
4. **Qualification des capacités IA (obligatoires / optionnelles / conditionnées par fournisseur) :** préciser dans le PRD, pour chacune des 4 catégories (texte, vocal, images/médias, actions métier), les exigences minimales V1 Core, les capacités optionnelles V1 Extended et les mécanismes de fallback lorsque le fournisseur choisi ne supporte pas le vocal ou le multimodal.
5. **Rôles d'instance vs RBAC configurable — *Acté socle (`DEC-001`, `DEC-002`)* :** modèle RBAC granulaire (module, action, portée `all`/`assigned_only`) avec 8 rôles standards modifiables au seed initial (`PRD v1.4 §4.3`).
6. **Stock mono-emplacement vs multi-emplacements — *Acté socle (`DEC-003`)* :** entité `stock_location` active dès le V1 Core avec 1 emplacement par défaut et possibilité d'activer des emplacements simples supplémentaires.
7. **PWA Android vs PWA multi-plateforme — *Acté socle (`DEC-010`)* :** PWA responsive standard sans APK natif en V1, mode hors-ligne V1 Core arrêté (`ADR-0006`, `ADR-0011`), extensions offline et notifications de secours configurables à confirmer avant `J4`/`J5` (`DEC-009`, `DEC-011`).
8. **Décisions techniques et opérationnelles :** la stack applicative, la persistance PostgreSQL, les files Redis/BullMQ, la PWA hors-ligne, les adaptateurs d'intégration, le déploiement Compose, le journal de stock, le temps réel SSE et les sessions PostgreSQL sont arbitrés et acceptés dans les **ADR-0001 à ADR-0011** ; les paliers de performance (`DEC-013`), de disponibilité (`DEC-014`), de RPO/RTO (`DEC-015`) et de variantes (`DEC-016`) sont actés dans le PRD v1.4 et le Doc 08 v1.0 ; le dépôt Git est initialisé et synchronisé. Restent à confirmer aux jalons `J0`–`J6` selon le déploiement : le fournisseur d'hébergement/S3, les fournisseurs IA/STT retenus (`DEC-004`, `005`, `012`) et les activations de modules Extended par instance (`DEC-006`–`008`, `011`, `017`).

---

## Historique des versions

| Version | Date | Changements |
| :---: | :--- | :--- |
| **1.0** | 20 décembre 2026 | Création initiale de la feuille de route documentaire de Tchoply (3 niveaux documentaires, ordre des 8 documents, dépendances, registre ADR et audit initial d'un pilote client). |
| **1.1** | 20 décembre 2026 | Mise à jour suite aux quatre amendements du Charter v1.1 : intégration du découpage *V1 Core / V1 Extended / Phase 2* et des critères de sortie V1 Core dans le PRD et le Backlog ; ajout du cycle de vie des instances clientes dans l'Architecture, le Domain Model et le plan QA ; encadrement des 4 catégories IA et de leurs actions métier ; enregistrement de la décision excluant toute cession du code source du socle Tchoply aux clients et renforcement du suivi par ADR. |
| **1.2** | 20 décembre 2026 | Généralisation des références terrain, production des Documents 3 à 5 en versions candidates et mise à jour des statuts et dépendances. |
| **1.3** | 20 décembre 2026 | Ajout de la spécification UX/UI v0.1 et mise à jour des statuts et dépendances des Documents 6 à 8. |
| **1.4** | 21 décembre 2026 | Rétablissement définitif de **Tchoply** dans tout le référentiel, anonymisation complète des documents `docs/`, normalisation des statuts (`validé`, `en cours`, `à produire`), liens directs vers les Docs 01–06 consolidés et ajout des `ADR-0010` (SSE) et `ADR-0011` (sessions PostgreSQL). |
| **1.5** | 22 décembre 2026 | Ajout du Document 7 ([BACKLOG_AND_IMPLEMENTATION_ROADMAP.md](./BACKLOG_AND_IMPLEMENTATION_ROADMAP.md) v1.0) et mise à jour des statuts de la feuille de route avant production du Document 8 (QA, Security & Deployment Plan). |
| **1.6** | 26 décembre 2026 | Publication du Document 8 ([QA_SECURITY_AND_DEPLOYMENT_PLAN.md](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) v1.0), complétion de ses dépendances (`Doc 2` et `Doc 6`), intégration de l'ensemble des corrections d'audit sur les Docs 02–07 (`PRD v1.4`, `Architecture v0.4`, `Domain Model v0.4`, `Workflows v0.3`, `UX/UI v0.3`, `Backlog v1.1`) et enregistrement de la clôture des arbitrages socle préalables (`DEC-001`–`003`, `010`, `013`–`016`). |
