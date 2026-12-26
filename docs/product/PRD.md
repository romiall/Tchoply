# TCHOPLY — PRODUCT REQUIREMENTS DOCUMENT (PRD)

| Attribut                  | Valeur                                    |
| ------------------------- | ----------------------------------------- |
| **Produit**               | Tchoply                                   |
| **Document**              | Product Requirements Document             |
| **Version**               | 1.4                                       |
| **Statut**                | Validé — Référence fonctionnelle officielle |
| **Date**                  | 26 décembre 2026                          |
| **Niveau documentaire**   | Niveau 2 — Spécifications produit         |
| **Document parent**       | Product Vision & Product Charter — v1.3   |
| **Cadre documentaire**    | Product Documentation Roadmap — v1.7      |
| **Intrant terrain**       | Déploiement pilote anonymisé *(référence terrain)* |

---

## 1. Objet et portée du document

### 1.1. Objectif

Le présent document définit les exigences fonctionnelles et non fonctionnelles de Tchoply.

Il traduit la vision produit en spécifications exploitables par les équipes de conception, de développement, de test et de déploiement.

Il précise notamment :

- Les utilisateurs et leurs responsabilités.
- Les modules fonctionnels.
- Les fonctionnalités attendues pour chaque module.
- Les parcours utilisateurs de bout en bout.
- Les règles métier structurantes.
- Les exigences fonctionnelles et leurs critères d'acceptation.
- Les exigences non fonctionnelles.
- Les paramètres configurables par instance cliente.
- La séparation entre V1 Core, V1 Extended et Phase 2.
- Les critères de sortie du V1 Core.
- Les décisions encore ouvertes.

### 1.2. Références documentaires

Le PRD applique la vision et les règles de gouvernance du [Product Vision & Product Charter v1.3](./PRODUCT_VISION_AND_CHARTER.md), ainsi que la séparation des niveaux documentaires décrite dans la [Product Documentation Roadmap v1.7](./PRODUCT_DOCUMENTATION_ROADMAP.md).

Les intrants métier issus d'une proposition commerciale pilote anonymisée servent uniquement de validation terrain : ils illustrent un cas d'usage concret, mais leurs détails doivent rester configurables et ne deviennent jamais des règles codées en dur dans le socle générique.

Le Charter v1.3 tranche explicitement que le code source commun de Tchoply n'est pas cédé au client. Toute clause contraire figurant dans un document commercial pilote antérieur doit donc être supprimée avant contractualisation. Le présent PRD suit le Charter.

Les documents spécialisés que ce PRD alimentera sont :

- `docs/architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md`
- `docs/architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md`
- `docs/product/BUSINESS_RULES_AND_WORKFLOWS.md`
- `docs/ux/UX_UI_SPECIFICATION.md`
- `docs/product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md`
- `docs/qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md`

### 1.3. Convention de rédaction des exigences

Chaque exigence reçoit un identifiant stable.

| Préfixe | Domaine                      |
| ------- | ---------------------------- |
| FR-AUTH | Authentification et accès    |
| FR-ADM  | Administration               |
| FR-CRM  | CRM et contacts              |
| FR-CAT  | Catalogue                    |
| FR-STK  | Stocks et inventaires        |
| FR-CMD  | Commandes                    |
| FR-WHA  | Intégration WhatsApp         |
| FR-CONV | Conversations                |
| FR-IA   | Intelligence artificielle    |
| FR-AUTO | Automatisations              |
| FR-LIV  | Livraisons                   |
| FR-FIN  | Finances opérationnelles     |
| FR-REP  | Reporting                    |
| FR-IMP  | Imports et exports           |
| NFR     | Exigences non fonctionnelles |

Les niveaux de priorité sont :

- **MUST** : indispensable à la livraison du périmètre concerné.
- **SHOULD** : fortement recommandé, mais peut être différé si une contrainte est justifiée.
- **COULD** : capacité facultative.
- **WON'T** : explicitement exclu du périmètre considéré.

Les exigences marquées MUST ne sont pas nécessairement toutes des exigences V1 Core : chaque exigence porte explicitement sa priorité MoSCoW et son niveau de livraison sous la forme `[Priorité | Niveau]` (par exemple `[MUST | V1 Core]`, `[SHOULD | V1 Core — Conditionné fournisseur]` ou `[MUST | V1 Extended]`).

### 1.4. Principes de conception non négociables

Les exigences de ce document doivent respecter les principes suivants :

1. Une instance dédiée et indépendante par entreprise cliente.
2. Une base de données métier centrale par instance.
3. Une source de vérité unique pour les données opérationnelles.
4. Un socle logiciel générique et réutilisable.
5. Une configuration d'instance privilégiée par rapport aux développements spécifiques.
6. Un contrôle serveur de toutes les opérations métier critiques.
7. Une traçabilité suffisante des opérations sensibles.
8. Une séparation stricte entre les données des différentes entreprises.
9. Une IA assistante, jamais autorité autonome sur les règles métier.
10. Une expérience adaptée aux équipes commerciales et opérationnelles, y compris en situation de connectivité limitée.

---

## 2. Définition du produit

### 2.1. Description fonctionnelle

Tchoply est une plateforme intégrée de gestion commerciale et opérationnelle.

Elle permet à une entreprise de relier dans un environnement unique :

- Ses prospects et clients.
- Ses conversations commerciales.
- Son catalogue et ses stocks.
- Ses ventes et commandes.
- Ses équipes commerciales.
- Ses opérations de livraison.
- Ses encaissements et dépenses opérationnelles.
- Ses automatisations.
- Ses indicateurs de pilotage.

La plateforme doit permettre de transformer une interaction commerciale en opération métier traçable.

Exemple :

`Message WhatsApp → Prospect → Qualification → Produit → Commande → Réservation de stock → Préparation → Livraison → Encaissement → Reporting`

### 2.2. Objectifs produit

Tchoply doit permettre aux entreprises clientes de :

- Centraliser les informations commerciales.
- Réduire la perte de prospects.
- Améliorer le suivi des conversations.
- Accélérer le traitement des commandes.
- Fiabiliser les mouvements de stock.
- Coordonner les équipes terrain.
- Réduire les doubles saisies.
- Automatiser les tâches répétitives.
- Améliorer la traçabilité des encaissements.
- Disposer d'indicateurs opérationnels fiables.

### 2.3. Segments prioritaires

Le produit cible prioritairement :

1. Les distributeurs et commerçants.
2. Les entreprises disposant d'équipes commerciales.
3. Les entreprises qui vendent par WhatsApp, Facebook, Instagram ou site web.
4. Les PME qui coordonnent des livreurs ou agents terrain.

Le socle fonctionnel doit rester suffisamment générique pour ne pas être dépendant d'un secteur particulier.

### 2.4. Modèle de déploiement

Chaque entreprise cliente dispose d'une instance indépendante.

Une instance comprend au minimum :

- Un environnement applicatif.
- Une base de données propre.
- Des utilisateurs et permissions propres.
- Une configuration métier propre.
- Des intégrations externes propres.
- Des secrets et identifiants propres.
- Un domaine propre.
- Des sauvegardes propres.

Le présent PRD spécifie les comportements fonctionnels nécessaires à ce modèle. Les mécanismes techniques de provisionnement, de déploiement, de migration et de rollback seront détaillés dans le document d'architecture.

---

## 3. Périmètre fonctionnel et priorisation

### 3.1. V1 Core — Noyau opérationnel

Le V1 Core doit permettre à une entreprise de gérer un parcours métier complet, de la réception d'une demande à la livraison et au suivi de son encaissement.

Les modules suivants sont indispensables :

1. Authentification, administration et permissions.
2. CRM et centralisation des contacts.
3. Catalogue produits et gestion des stocks.
4. Gestion commerciale et commandes.
5. Intégration WhatsApp Cloud API.
6. Centralisation des conversations et reprise humaine.
7. Assistant IA connecté aux données métier.
8. Automatisations commerciales essentielles.
9. Livraisons et interface mobile PWA.
10. Suivi opérationnel des encaissements.
11. Reporting essentiel.

Le V1 Core doit être utilisable sans dépendre de fonctionnalités avancées de Phase 2.

### 3.2. V1 Extended — Enrichissements

Les fonctionnalités suivantes sont prévues après validation du noyau :

- Analyse avancée des conversations.
- Segmentation et détection avancée des prospects à réactiver.
- Campagnes ciblées de réactivation.
- Automatisations commerciales élaborées.
- Paramétrage avancé des workflows.
- Exports et rapports avancés.
- Fonctions complémentaires de gestion terrain.
- Enrichissement des indicateurs financiers opérationnels.

### 3.3. Phase 2 — Extensions

Les fonctionnalités suivantes sont exclues du premier périmètre opérationnel :

- Comptabilité générale complète.
- Gestion avancée des fournisseurs et achats.
- Gestion complexe de plusieurs entrepôts.
- Optimisation algorithmique des tournées.
- Applications mobiles natives.
- Intelligence prédictive avancée.
- Analyse avancée des campagnes publicitaires.
- Multiplication des connecteurs de paiement.
- Connecteurs ERP avancés.
- Gestion multi-pays et multi-devises.
- Marketplace d'extensions.
- Portail centralisé avancé de gestion du parc d'instances.

### 3.4. Arbitrage des fonctionnalités à la frontière des périmètres

Certains besoins apparaissent dans plusieurs niveaux de priorité. Le présent PRD propose les arbitrages fonctionnels suivants.

| Capacité                  | V1 Core                                                   | V1 Extended                                     |
| ------------------------- | --------------------------------------------------------- | ----------------------------------------------- |
| Notifications de commande | Notifications essentielles liées aux événements métier    | Scénarios conditionnels avancés                 |
| Relances commerciales     | Relance individuelle simple et contrôlée                  | Séquences avancées et segmentation              |
| Campagnes de réactivation | Non obligatoire dans le socle initial                     | Campagnes ciblées                               |
| IA textuelle              | Obligatoire                                               | Améliorations et analyses avancées              |
| Transcription vocale      | Capacité conditionnée par fournisseur et arbitrage pilote | Généralisation et enrichissement                |
| Analyse d'images          | Non obligatoire                                           | Selon cas d'usage et fournisseur                |
| Actions métier par IA     | Fonctions contrôlées essentielles                         | Extension progressive des actions autorisées    |
| Suivi des encaissements et caisse | Obligatoire (déclarations, soldes à reverser, remises et écarts essentiels) | Rapprochements et analyses enrichis |
| Dépenses opérationnelles et marges | Non obligatoire dans le socle initial (à confirmer pour le pilote) | Enregistrement des dépenses, marges et analyses enrichies |
| Devis et promotions | Prix promotionnel configuré et brouillon/récapitulatif pré-commande | Gestion formelle complète du cycle de devis et promotions avancées |
| Reporting                 | Indicateurs essentiels                                    | Rapports et exports avancés                     |
| Livraisons                | Missions, statuts, preuves essentielles                   | Fonctions terrain complémentaires               |
| Hors-ligne                | Saisie locale ciblée et synchronisation                   | Extension des opérations disponibles hors-ligne |

Le Charter fixe la classification générique. La proposition pilote est prise en compte comme demande terrain, sans reclasser automatiquement le socle produit. Son acceptation commerciale et les conditions de réalisation doivent être confirmées séparément.

#### Lecture des demandes issues du déploiement pilote

| Besoin présenté dans la proposition pilote | Périmètre du socle Tchoply | Traitement pour l'instance pilote |
| --- | --- | --- |
| WhatsApp, assistant textuel et compréhension des vocaux | WhatsApp officiel et assistance textuelle en V1 Core; vocal conditionné par la capacité des fournisseurs | La proposition inclut explicitement les vocaux et un jalon de commande par vocal. Vérifier le fournisseur, les coûts et la recette avant d'en faire un engagement ferme. |
| Photos et médias dans les conversations | Réception, rattachement et consultation des médias; analyse sémantique d'image facultative et conditionnée par le fournisseur | La proposition mentionne les photos sans détailler les tâches d'analyse attendues. Préciser les cas d'usage du pilote. |
| Campagnes ciblées de réactivation | V1 Extended, avec audience, modèle Meta approuvé, contrôle du consentement et validation humaine | Présent dans la proposition de V1 pilote. À planifier comme extension propre à l'instance, après validation explicite du périmètre et des dépendances Meta. |
| Livraisons mobiles, preuves et travail hors-ligne | V1 Core limité : missions assignées, statuts, preuve, file locale et synchronisation idempotente | La proposition demande une PWA Android, huit statuts, preuve photo ou code et synchronisation après coupure. Détailler les états et conflits dans la recette pilote. |
| Encaissements, caisse, dépenses, marges et exports Excel/PDF | V1 Core : déclarations d'encaissement, soldes à reverser, remises et écarts. Analyses financières enrichies et exports avancés en V1 Extended | Ces capacités sont incluses dans la proposition pilote. Les traiter comme périmètre d'instance à confirmer, sans les rendre obligatoires pour toute instance V1 Core. |
| Sept rôles proposés pour le client | Presets de rôles configurables; le PRD décrit huit profils standards possibles | Configurer les rôles du pilote en mappant les responsabilités, sans imposer le même nombre de rôles à toutes les entreprises. |
| Zones, devise, indicatif, préfixe de commande et frais par zone | Paramètres de l'instance | Aucune de ces valeurs ne doit être codée en dur dans le socle. |
| Migration depuis un outil existant | Import générique CSV/Excel avec prévisualisation, validation et rapport d'erreurs | Préparer le mapping et le nettoyage des fichiers source dans le cadre du déploiement, hors règles métier génériques du socle. |
| Paiement Mobile Money automatique par API | Hors V1; connecteurs de paiement en Phase 2 selon accès et autorisations | La proposition exclut la confirmation automatique par API en V1. Les moyens de paiement déclarés restent configurables et leur confirmation est manuelle. |

---

## 4. Utilisateurs, personas et responsabilités

### 4.1. Principes de gestion des utilisateurs

Tchoply doit proposer un système de gestion des accès fondé sur les rôles et permissions (RBAC).

Les profils ci-dessous sont des rôles standards proposés à l'initialisation d'une instance. Ils ne doivent pas être codés en dur comme une liste fermée.

Une entreprise doit pouvoir :

- Créer des rôles.
- Modifier les permissions associées.
- Affecter plusieurs utilisateurs à un rôle.
- Désactiver un utilisateur.
- Révoquer ses sessions.
- Limiter l'accès à certains modules.
- Limiter certaines opérations sensibles.
- Consulter les actions réalisées par les utilisateurs.

### 4.2. Rôles standards

#### Rôle 1 — Dirigeant

**Objectif :** superviser l'activité et prendre les décisions.

Accès proposé :

- Consultation du tableau de bord global.
- Consultation des ventes, commandes et stocks.
- Consultation des performances commerciales.
- Consultation des livraisons.
- Consultation des finances opérationnelles.
- Consultation des rapports.
- Consultation des journaux d'activité.
- Accès aux paramètres stratégiques selon les permissions attribuées.

Le rôle Dirigeant ne doit pas nécessairement disposer de toutes les permissions techniques d'administration.

#### Rôle 2 — Administrateur

**Objectif :** configurer et administrer l'instance.

Accès proposé :

- Gestion des utilisateurs.
- Gestion des rôles et permissions.
- Configuration de l'entreprise.
- Paramétrage des modules.
- Configuration des intégrations.
- Configuration WhatsApp.
- Configuration des capacités IA.
- Consultation des journaux techniques et métier accessibles.
- Gestion des paramètres de sécurité.

Les actions d'administration sensibles doivent être journalisées.

#### Rôle 3 — Responsable commercial

**Objectif :** organiser et superviser l'activité commerciale.

Accès proposé :

- Consultation des prospects.
- Affectation des prospects.
- Gestion du pipeline.
- Consultation des conversations.
- Supervision des commerciaux.
- Consultation des commandes.
- Suivi des relances.
- Consultation des performances commerciales.
- Validation des actions commerciales selon permissions.

#### Rôle 4 — Commercial

**Objectif :** convertir les prospects en clients et commandes.

Accès proposé :

- Consultation des prospects qui lui sont accessibles.
- Création et mise à jour des contacts.
- Gestion des conversations affectées.
- Qualification des prospects.
- Création de devis ou commandes selon le périmètre activé.
- Consultation du catalogue.
- Consultation des disponibilités de stock.
- Relances individuelles autorisées.
- Consultation de son activité.

#### Rôle 5 — Gestionnaire de stock

**Objectif :** gérer les produits et mouvements de stock.

Accès proposé :

- Consultation du catalogue.
- Enregistrement des entrées.
- Enregistrement des sorties autorisées.
- Préparation des commandes.
- Gestion des réservations selon permissions.
- Inventaires.
- Ajustements autorisés.
- Consultation des alertes.
- Consultation de l'historique des mouvements.

#### Rôle 6 — Responsable logistique

**Objectif :** organiser les opérations de livraison.

Accès proposé :

- Consultation des commandes à livrer.
- Création et affectation des missions.
- Affectation des livreurs.
- Suivi des missions.
- Consultation des preuves de livraison.
- Gestion des incidents et reports.
- Suivi des agents terrain.

#### Rôle 7 — Livreur ou agent terrain

**Objectif :** exécuter les missions assignées.

Accès proposé :

- Consultation de ses missions.
- Consultation des informations nécessaires à la livraison.
- Mise à jour des statuts.
- Enregistrement des preuves.
- Déclaration des encaissements autorisés.
- Déclaration des incidents.
- Synchronisation des données locales.

L'agent terrain ne doit pas avoir accès à l'ensemble du CRM, du stock ou des finances de l'entreprise.

#### Rôle 8 — Comptable ou gestionnaire financier

**Objectif :** suivre les encaissements et opérations financières.

Accès proposé :

- Consultation des commandes et montants.
- Consultation des encaissements.
- Enregistrement ou vérification des paiements selon permissions.
- Suivi des remises de caisse.
- Suivi des écarts.
- Consultation des dépenses opérationnelles si le module est activé.
- Production de rapports financiers opérationnels.

Ce rôle ne transforme pas Tchoply en logiciel de comptabilité générale.

### 4.3. Permissions granulaires et matrice cible initiale (RBAC)

Le système doit distinguer au minimum les familles de permissions suivantes :

- `view`
- `create`
- `update`
- `delete` ou `archive`
- `assign`
- `validate`
- `cancel`
- `export`
- `manage`
- `approve`

Les permissions doivent pouvoir être appliquées par module et, lorsque cela est pertinent, par périmètre de données.

Exemples :

- Consulter uniquement les prospects affectés.
- Consulter toutes les conversations de l'équipe.
- Modifier un produit sans pouvoir modifier son prix.
- Déclarer un encaissement sans pouvoir le valider.
- Affecter une mission sans pouvoir clôturer une remise de caisse.
- Consulter les rapports sans pouvoir exporter les données.

#### Matrice cible initiale Rôles standards × Modules *(preset configurable par instance)*

Légende : `G` = Gestion complète (`manage`) • `V` = Consultation globale (`view`) • `V*` = Consultation restreinte au périmètre affecté • `E` = Création/Modification (`create`/`update`) • `E*` = Exécution sur périmètre affecté • `Val` = Validation/Approbation (`validate`/`approve`) • `—` = Aucun accès.

| Module | Dirigeant | Administrateur | Resp. commercial | Commercial | Gest. stock | Resp. logistique | Livreur / Agent terrain | Comptable / Financier |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Admin, rôles & config** | V | G | — | — | — | — | — | — |
| **Journal d'audit** | V | V | — | — | — | — | — | V *(finances)* |
| **CRM & Contacts** | V | G | V / E / Assign | V* / E* | — | V* *(livraison)* | V* *(mission)* | V *(client lié)* |
| **Catalogue produits** | V | G | V | V | V / E *(hors prix)* | V | — | V *(coûts/prix)* |
| **Stocks & Inventaires** | V | G | V *(dispo)* | V *(dispo)* | G / Val* | V *(dispo)* | — | V |
| **Commandes** | V / Val | G | V / E / Val | V* / E* | V / E* *(prépa)* | V *(à livrer)* | V* *(mission)* | V |
| **WhatsApp & Conversations** | V | G *(config)* | V / Assign / Pause IA | V* / E* / Pause IA | — | — | — | — |
| **IA & Consignes / Plafonds** | V | G | V / E *(consignes)* | — | — | — | — | V *(coûts)* |
| **Automatisations & Campagnes** | V / Val | G | E / Val* | E* *(relance indiv.)* | — | — | — | — |
| **Livraisons & PWA** | V | G | V *(suivi)* | V* *(suivi)* | V *(prépa)* | G / Assign | E* *(ses missions)* | V |
| **Finances & Caisse** | V / Val | G | — | — | — | V *(suivi)* | E* *(déclaration)* | V / E / Val |
| **Reporting & Exports** | V / Export | G | V *(commercial)* | V* *(personnel)* | V *(stock)* | V *(logistique)* | — | V / Export *(finances)* |
| **Imports / Portabilité** | V | G | — | — | E *(stock/cat.)* | — | — | V *(exports)* |

> Cette matrice sert de profil de référence livré à l'initialisation d'une instance. Chaque entreprise peut adapter les rôles et permissions par configuration (voir `DEC-001` et `DEC-002`). Les règles fines d'écran et de transition seront précisées dans `BUSINESS_RULES_AND_WORKFLOWS.md` et `UX_UI_SPECIFICATION.md`.

### 4.4. Exigences fonctionnelles — Accès et rôles

**FR-AUTH-001 — Authentification** `[MUST | V1 Core]`

L'utilisateur doit pouvoir accéder à son instance avec des identifiants personnels.

Critères d'acceptation :

- Un utilisateur actif peut ouvrir une session avec des identifiants valides.
- Un utilisateur désactivé ne peut pas ouvrir une nouvelle session.
- Une authentification invalide est refusée.
- Les erreurs ne doivent pas divulguer des informations sensibles.
- Les sessions doivent pouvoir expirer et être révoquées.

**FR-AUTH-002 — Gestion des utilisateurs** `[MUST | V1 Core]`

Un administrateur autorisé peut créer, modifier, désactiver et réactiver un utilisateur.

Critères d'acceptation :

- Chaque utilisateur possède un identifiant unique dans son instance.
- Un utilisateur peut recevoir un ou plusieurs rôles si le modèle retenu le permet.
- La désactivation bloque les accès futurs.
- Les opérations sont journalisées.

**FR-AUTH-003 — Gestion des permissions** `[MUST | V1 Core]`

Un administrateur autorisé peut créer et modifier les rôles et leurs permissions.

Critères d'acceptation :

- Un utilisateur ne peut pas exécuter une action sans permission.
- Les contrôles sont appliqués côté serveur.
- Une modification de permission est prise en compte sans devoir modifier le code.
- Les opérations sensibles sont enregistrées dans le journal d'audit.

**FR-AUTH-004 — Révocation des accès** `[MUST | V1 Core]`

L'administrateur doit pouvoir révoquer les accès d'un utilisateur.

Critères d'acceptation :

- Les sessions concernées deviennent invalides.
- Les actions ultérieures sont refusées.
- L'opération est traçable.

---

## 5. Spécifications fonctionnelles par module

### 5.1. Module Administration et configuration

**Priorité : V1 Core**

#### Objectif

Permettre à chaque entreprise de configurer son environnement Tchoply sans modifier le socle logiciel.

#### Fonctionnalités

- Profil de l'entreprise.
- Identité visuelle.
- Coordonnées.
- Devise.
- Format de numérotation des commandes.
- Paramètres de fonctionnement.
- Gestion des utilisateurs et rôles.
- Activation des modules disponibles.
- Paramétrage des zones de livraison.
- Paramétrage des modes de paiement.
- Paramétrage des notifications.
- Configuration des intégrations externes.
- Paramètres de l'assistant IA.
- Gestion des plafonds de consommation IA.
- Journal d'audit.

#### Exigences

**FR-ADM-001 — Profil entreprise** `[MUST | V1 Core]`

L'administrateur peut configurer le nom, le logo, les coordonnées et les informations générales de l'entreprise.

**FR-ADM-002 — Paramètres régionaux** `[MUST | V1 Core]`

L'administrateur peut configurer la devise, l'indicatif téléphonique/pays par défaut, le format des dates, le fuseau horaire et les formats de numérotation.

**FR-ADM-003 — Modules activables** `[MUST | V1 Core]`

Les modules disponibles peuvent être activés ou désactivés selon les droits de licence et les choix de l'entreprise.

La désactivation d'un module ne doit pas supprimer les données déjà enregistrées.

**FR-ADM-004 — Configuration métier** `[MUST | V1 Core]`

Les paramètres métier doivent être modifiables sans intervention sur le code source.

**FR-ADM-005 — Journal d'audit** `[MUST | V1 Core]`

Les opérations sensibles doivent être consultables par les utilisateurs autorisés.

#### Critères d'acceptation

- Une entreprise peut modifier son identité sans intervention technique.
- Le préfixe de commande est configurable.
- Les modes de paiement peuvent être ajoutés ou désactivés.
- Les zones et frais de livraison peuvent être configurés.
- Les paramètres d'une instance ne sont jamais visibles depuis une autre instance.
- La désactivation d'un module ne supprime pas les données historiques.

---

### 5.2. Module CRM et gestion des contacts

**Priorité : V1 Core**

#### Objectif

Centraliser les prospects, clients et interactions commerciales.

#### Entités fonctionnelles

- Contact.
- Prospect.
- Client.
- Opportunité.
- Source d'acquisition.
- Segment.
- Activité.
- Relance.
- Affectation commerciale.

La distinction entre prospect et client doit être gérée par le cycle de vie du contact, sans imposer la création de fiches dupliquées.

#### Fonctionnalités

- Création manuelle d'un contact.
- Création automatique depuis une conversation entrante.
- Détection des doublons.
- Consultation et modification d'une fiche.
- Historique des interactions.
- Qualification commerciale.
- Affectation à un commercial.
- Segmentation simple.
- Pipeline commercial.
- Notes internes.
- Historique des relances.
- Recherche et filtres.
- Conversion prospect-client.

#### Exigences

**FR-CRM-001 — Création de contact** `[MUST | V1 Core]`

Un utilisateur autorisé peut créer une fiche contact.

Données minimales proposées :

- Nom ou identifiant commercial.
- Numéro de téléphone ou autre moyen de contact.
- Type de contact.
- Source d'acquisition.
- Date de création.

Les champs supplémentaires doivent être configurables ou extensibles.

**FR-CRM-002 — Création automatique** `[MUST | V1 Core]`

Lorsqu'un nouveau numéro contacte l'entreprise via un canal connecté, Tchoply doit pouvoir créer une fiche contact ou rattacher la conversation à une fiche existante.

**FR-CRM-003 — Détection des doublons** `[MUST | V1 Core]`

Le système doit rechercher les correspondances probables, notamment à partir du numéro de téléphone normalisé.

La fusion de fiches doit être réservée aux utilisateurs autorisés et conserver la traçabilité.

**FR-CRM-004 — Qualification** `[MUST | V1 Core]`

Un utilisateur autorisé peut renseigner le statut et les informations de qualification d'un prospect.

Exemples de statuts initiaux :

- Nouveau.
- À qualifier.
- Qualifié.
- En négociation.
- Gagné.
- Perdu.
- À relancer.

La liste doit pouvoir être configurée.

**FR-CRM-005 — Affectation** `[MUST | V1 Core]`

Un prospect peut être affecté à un commercial.

L'affectation doit être visible dans la fiche et dans les vues de suivi.

**FR-CRM-006 — Historique** `[MUST | V1 Core]`

La fiche contact doit présenter les événements commerciaux associés :

- Conversations.
- Notes.
- Changements de statut.
- Commandes.
- Affectations.
- Relances.

**FR-CRM-007 — Relances** `[MUST | V1 Core]`

Un utilisateur autorisé peut programmer ou enregistrer une relance individuelle.

Le système doit permettre de visualiser les relances à effectuer et celles qui ont été réalisées.

**FR-CRM-008 — Recherche et segmentation** `[MUST | V1 Core]`

Un utilisateur autorisé peut rechercher et filtrer les contacts selon les champs disponibles et ses permissions.

#### Critères d'acceptation

- Un contact WhatsApp entrant peut être retrouvé ou créé automatiquement.
- Une même personne ne doit pas être dupliquée systématiquement à chaque nouvelle conversation.
- Les changements de statut sont historisés.
- Un commercial ne voit que les données autorisées par son rôle.
- Une commande est rattachée à un contact.
- L'historique d'un contact reste consultable même après sa conversion en client.

---

### 5.3. Module Catalogue et produits

**Priorité : V1 Core**

#### Objectif

Centraliser les produits et services commercialisés par l'entreprise.

#### Fonctionnalités

- Création de produits.
- Modification de produits.
- Désactivation ou archivage.
- Catégories.
- Références internes.
- Description.
- Images.
- Prix de vente et prix promotionnel configurable.
- Prix ou informations de coût selon permissions.
- Variantes et attributs simples.
- Unités de mesure.
- Disponibilité.
- Consultation par les commerciaux et l'IA.

#### Exigences

**FR-CAT-001 — Gestion du catalogue** `[MUST | V1 Core]`

Un utilisateur autorisé peut créer, modifier et archiver un produit.

**FR-CAT-002 — Référence produit** `[MUST | V1 Core]`

Chaque produit doit posséder une référence interne unique dans son périmètre de gestion.

**FR-CAT-003 — Prix** `[MUST | V1 Core]`

Le prix applicable doit être défini côté serveur.

L'IA et les interfaces clientes ne doivent pas constituer une autorité de calcul tarifaire.

**FR-CAT-004 — Variantes** `[SHOULD | V1 Core]`

Le catalogue doit permettre de représenter des caractéristiques variables lorsque le produit le nécessite.

La profondeur de gestion des variantes reste à préciser dans le modèle de données (`DEC-016`).

**FR-CAT-005 — Consultation** `[MUST | V1 Core]`

Les utilisateurs autorisés peuvent rechercher les produits par nom, référence ou catégorie.

**FR-CAT-006 — Disponibilité** `[MUST | V1 Core]`

Le système doit afficher une information de disponibilité issue des données de stock.

**FR-CAT-007 — Prix promotionnels** `[SHOULD | V1 Core]`

Un utilisateur autorisé peut configurer un prix promotionnel encadré (avec période de validité ou activation explicite), évalué et appliqué exclusivement côté serveur.

#### Critères d'acceptation

- Un produit peut être créé et retrouvé.
- Un produit archivé ne peut plus être ajouté à une nouvelle commande, sauf règle particulière explicitement autorisée.
- Une modification de prix est historisable.
- Les utilisateurs non autorisés ne peuvent pas consulter les informations confidentielles.
- L'IA consulte les prix depuis le catalogue et non depuis une connaissance mémorisée.

---

### 5.4. Module Stocks et inventaires

**Priorité : V1 Core**

#### Objectif

Assurer la visibilité et la traçabilité des quantités physiques, réservées et disponibles.

#### Fonctionnalités

- Stock initial.
- Entrées.
- Sorties.
- Réservations.
- Libérations de réservations.
- Déstockage.
- Ajustements.
- Inventaires.
- Historique des mouvements.
- Seuils d'alerte.
- Consultation des disponibilités.
- Gestion d'emplacements simples.

#### Modèle fonctionnel de stock

Le système doit distinguer :

- **Stock physique** : quantité enregistrée comme présente.
- **Stock réservé** : quantité affectée à des commandes non encore déstockées définitivement.
- **Stock disponible** : quantité pouvant être proposée à une nouvelle commande.

Règle de base :

`Stock disponible = Stock physique - Stock réservé`

Les règles exactes de calcul devront être formalisées dans le document Domain Model et dans les spécifications de workflows.

#### Exigences

**FR-STK-001 — Consultation du stock** `[MUST | V1 Core]`

Un utilisateur autorisé peut consulter les quantités disponibles.

**FR-STK-002 — Entrée de stock** `[MUST | V1 Core]`

Un utilisateur autorisé peut enregistrer une entrée avec quantité, date, motif et référence éventuelle.

**FR-STK-003 — Sortie de stock** `[MUST | V1 Core]`

Toute sortie doit être associée à une opération ou à un motif identifiable.

**FR-STK-004 — Réservation** `[MUST | V1 Core]`

La confirmation d'une commande doit pouvoir déclencher une réservation de stock selon les règles configurées.

**FR-STK-005 — Libération** `[MUST | V1 Core]`

Une commande annulée doit libérer les quantités réservées lorsque celles-ci n'ont pas été définitivement sorties.

**FR-STK-006 — Inventaire** `[SHOULD | V1 Core]`

Un utilisateur autorisé peut enregistrer un inventaire et soumettre les écarts à validation selon les permissions.

**FR-STK-007 — Historique** `[MUST | V1 Core]`

Chaque mouvement doit être traçable.

**FR-STK-008 — Alertes** `[MUST | V1 Core]`

Le système doit pouvoir signaler les produits dont le stock disponible atteint un seuil configuré.

**FR-STK-009 — Emplacements** `[SHOULD | V1 Core]`

Le modèle fonctionnel doit prévoir des emplacements de stock.

Le nombre et la complexité des emplacements autorisés dans le V1 Core restent à arbitrer (`DEC-003`).

**FR-STK-010 — Déstockage définitif** `[MUST | V1 Core]`

La confirmation de livraison (ou sortie définitive validée) déduit définitivement le stock physique et libère la réservation correspondante de manière atomique.

**FR-STK-011 — Retours, pertes et ajustements** `[MUST | V1 Core]`

Les retours de marchandises, pertes et corrections d'inventaire doivent être enregistrés comme mouvements dédiés avec motif obligatoire et contrôle des permissions.

**FR-STK-012 — Politique hors stock et dérogation** `[MUST | V1 Core]`

Par défaut, toute commande dépassant le stock disponible est bloquée côté serveur ; une dérogation explicite ne peut être accordée que si la configuration de l'instance l'autorise et par un utilisateur doté de la permission correspondante (opération journalisée).

#### Critères d'acceptation

- Deux commandes simultanées ne peuvent pas réserver la même quantité disponible au-delà du stock autorisé.
- Un utilisateur non autorisé ne peut pas effectuer un ajustement.
- Toute correction de stock laisse une trace.
- L'annulation d'une commande libère la réservation concernée.
- La disponibilité affichée est calculée à partir des données métier à jour.
- Une commande ne peut pas provoquer silencieusement un stock négatif.

---

### 5.5. Module Gestion commerciale et commandes

**Priorité : V1 Core**

#### Objectif

Permettre de transformer les opportunités commerciales en commandes exécutables.

#### Fonctionnalités

- Création manuelle d'une commande.
- Préparation d'une commande depuis une conversation.
- Association à un client.
- Ajout de produits et quantités.
- Application des prix autorisés.
- Calcul des montants.
- Frais de livraison.
- Remises selon permissions.
- Numérotation configurable.
- Validation.
- Réservation de stock.
- Affectation des responsables.
- Préparation.
- Annulation.
- Retour.
- Historique des statuts.

#### Exigences

**FR-CMD-001 — Création** `[MUST | V1 Core]`

Un utilisateur autorisé peut créer une commande associée à un contact.

**FR-CMD-002 — Lignes de commande** `[MUST | V1 Core]`

Une commande comprend une ou plusieurs lignes avec produit, quantité, prix applicable et montant calculé.

**FR-CMD-003 — Calcul des montants** `[MUST | V1 Core]`

Les montants sont calculés et validés côté serveur.

**FR-CMD-004 — Numérotation** `[MUST | V1 Core]`

Le numéro de commande doit suivre un format configurable par instance.

**FR-CMD-005 — Validation** `[MUST | V1 Core]`

La validation d'une commande déclenche les contrôles métier nécessaires, notamment les permissions et la disponibilité du stock.

**FR-CMD-006 — Réservation** `[MUST | V1 Core]`

La commande confirmée peut réserver les quantités nécessaires.

**FR-CMD-007 — Modification** `[MUST | V1 Core]`

Toute modification d'une commande confirmée doit respecter les règles de recalcul, de stock et de traçabilité.

**FR-CMD-008 — Annulation et retour** `[MUST | V1 Core]`

Une commande peut être annulée ou faire l'objet d'un retour par un utilisateur autorisé, avec motif si requis et traitement cohérent des réservations ou réintégrations de stock.

**FR-CMD-009 — Historique** `[MUST | V1 Core]`

Les changements de statut et les opérations importantes sont historisés.

**FR-CMD-010 — Notifications** `[MUST | V1 Core]`

Les événements importants peuvent déclencher des notifications internes ou externes selon la configuration.

**FR-CMD-011 — Pré-commande et devis** `[SHOULD | V1 Core / V1 Extended]`

Le V1 Core permet d'enregistrer une commande en état brouillon ou récapitulatif préparatoire avant confirmation définitive ; la gestion formelle d'un cycle de devis dédié (numérotation distincte, validité, conversion) relève du V1 Extended.

#### Critères d'acceptation

- Une commande possède un identifiant unique.
- Une commande est toujours rattachée à un contact.
- Les prix et totaux sont recalculés côté serveur.
- La validation déclenche les contrôles de disponibilité.
- Une commande annulée ne conserve pas une réservation devenue inutile.
- Une modification de commande ne doit pas créer de divergence entre commande et stock.
- Les actions sensibles sont journalisées.

---

### 5.6. Module WhatsApp Business Platform

**Priorité : V1 Core**

#### Objectif

Connecter Tchoply à WhatsApp Business Platform via l'API officielle de Meta.

#### Fonctionnalités

- Connexion d'un numéro professionnel.
- Réception des webhooks.
- Réception des messages.
- Envoi de messages autorisés.
- Gestion des statuts d'envoi.
- Gestion des templates.
- Association des messages aux contacts.
- Association des conversations aux commandes.
- Gestion des erreurs d'envoi.
- Gestion des fenêtres de conversation.
- Gestion des consentements et désinscriptions lorsque requis.

#### Exigences

**FR-WHA-001 — Configuration du canal** `[MUST | V1 Core]`

Un administrateur autorisé peut renseigner ou connecter les éléments nécessaires à l'intégration WhatsApp.

**FR-WHA-002 — Réception** `[MUST | V1 Core]`

Les messages entrants doivent être reçus, identifiés et enregistrés dans l'instance concernée.

**FR-WHA-003 — Envoi** `[MUST | V1 Core]`

Un utilisateur ou une automatisation autorisée peut envoyer un message dans les conditions permises par Meta.

**FR-WHA-004 — Statuts** `[MUST | V1 Core]`

Le système doit conserver les statuts disponibles retournés par le fournisseur.

**FR-WHA-005 — Webhooks** `[MUST | V1 Core]`

Les événements entrants doivent être authentifiés et traités de manière idempotente.

**FR-WHA-006 — Fenêtre de service** `[MUST | V1 Core]`

Le système doit tenir compte de la fenêtre de service WhatsApp et des conditions d'utilisation des templates.

**FR-WHA-007 — Templates** `[MUST | V1 Core]`

Les modèles de messages doivent pouvoir être référencés et sélectionnés selon leur statut et leur catégorie.

**FR-WHA-008 — Erreurs** `[MUST | V1 Core]`

Les erreurs d'envoi doivent être enregistrées et présentées aux utilisateurs autorisés.

**FR-WHA-009 — Isolation** `[MUST | V1 Core]`

Les identifiants, événements et messages d'une instance ne doivent jamais être traités dans une autre instance.

**FR-WHA-010 — Gestion des médias du canal** `[MUST | V1 Core]`

Les médias entrants autorisés (photos, notes vocales, documents) doivent être rattachés à la conversation, stockés de manière isolée par instance (avec compression ou maîtrise de volume configurable) et consultables par les utilisateurs autorisés ; l'envoi de médias produits autorisés doit être pris en charge dans les limites de Meta.

**FR-WHA-011 — Consentement et désinscription (opt-out)** `[MUST | V1 Core]`

Le système doit enregistrer le statut de consentement ou de désinscription d'un contact et bloquer automatiquement les communications marketing ou relances non autorisées.

**FR-WHA-012 — Attribution de source publicitaire** `[SHOULD | V1 Core]`

Lorsqu'un message entrant comporte une référence publicitaire transmise par Meta (ex. *Click-to-WhatsApp*), le système l'enregistre automatiquement comme source d'acquisition du contact ou de la conversation, tout en permettant sa correction par un utilisateur autorisé.

#### Critères d'acceptation

- Un message entrant apparaît dans la bonne conversation.
- Un webhook reçu plusieurs fois ne crée pas plusieurs messages métier identiques.
- Un message sortant est associé à son expéditeur et à son destinataire.
- Les médias reçus sont consultables dans le fil de discussion et isolés par instance.
- Les statuts disponibles sont conservés.
- Un envoi non autorisé par les règles Meta ou bloqué par un statut d'opt-out est refusé ou signalé.
- Les erreurs sont consultables.
- Les secrets d'intégration ne sont pas exposés dans l'interface.

---

### 5.7. Module Conversations et reprise humaine

**Priorité : V1 Core**

#### Objectif

Centraliser les échanges commerciaux et permettre une collaboration entre l'assistant IA et les opérateurs humains.

#### Fonctionnalités

- Boîte de réception centralisée.
- Liste des conversations.
- Filtres par statut, affectation et priorité.
- Historique des messages.
- Envoi de réponses.
- Affectation à un commercial.
- Notes internes.
- Consultation de la fiche contact.
- Consultation des commandes associées.
- Indication de l'état de l'assistant IA.
- Pause et reprise de l'IA.
- Transfert vers un opérateur humain.
- Indication des erreurs de traitement.

#### États fonctionnels proposés

Une conversation peut notamment être :

- Nouvelle.
- Ouverte.
- En attente.
- Affectée.
- En traitement IA.
- En traitement humain.
- Résolue.
- Fermée.

Les états définitifs et transitions seront précisés dans le document de workflows.

#### Exigences

**FR-CONV-001 — Boîte de réception** `[MUST | V1 Core]`

Un utilisateur autorisé peut consulter les conversations accessibles selon son rôle.

**FR-CONV-002 — Historique** `[MUST | V1 Core]`

Les messages entrants et sortants sont conservés dans leur ordre chronologique.

**FR-CONV-003 — Affectation** `[MUST | V1 Core]`

Une conversation peut être affectée à un utilisateur autorisé.

**FR-CONV-004 — Notes internes** `[MUST | V1 Core]`

Les utilisateurs autorisés peuvent ajouter des notes qui ne sont pas transmises au client.

**FR-CONV-005 — Pause IA et priorité humaine immédiate** `[MUST | V1 Core]`

Un utilisateur autorisé peut interrompre immédiatement les réponses automatiques de l'IA sur une conversation ; toute réponse IA en cours de génération au moment de la reprise humaine doit être annulée ou bloquée avant envoi.

**FR-CONV-006 — Reprise humaine** `[MUST | V1 Core]`

Une conversation peut être transférée à un opérateur humain avec conservation intégrale du contexte et de l'historique.

**FR-CONV-007 — Reprise IA** `[MUST | V1 Core]`

La réactivation de l'IA doit être explicite et respecter les règles de priorité entre traitement humain et automatisation.

**FR-CONV-008 — Contexte** `[MUST | V1 Core]`

L'interface doit permettre de consulter la fiche contact et les informations métier utiles sans perdre le fil de la conversation.

**FR-CONV-009 — Priorité des conversations** `[SHOULD | V1 Core]`

Le système permet de qualifier et filtrer la priorité d'une conversation (par exemple normale, urgente, transfert IA en attente) afin de faciliter le traitement par les équipes.

#### Critères d'acceptation

- Une conversation entrante est visible dans la boîte de réception.
- Un utilisateur peut consulter l'historique complet auquel il est autorisé.
- Une note interne n'est jamais envoyée au client.
- La pause IA ou la prise de main humaine empêche immédiatement tout nouvel envoi automatique (y compris d'une réponse déjà en cours de génération) sur la conversation concernée.
- Le transfert humain est visible et traçable.
- Une conversation affectée ne doit pas être modifiée par un autre utilisateur sans permission.
- Les erreurs de traitement sont visibles sans exposer de secrets techniques.

---

### 5.8. Module Intelligence artificielle

**Priorité : V1 Core pour les capacités textuelles et les actions métier essentielles. Capacités vocales et multimodales selon arbitrage et fournisseur.**

#### Objectif

Fournir un assistant capable de comprendre les demandes, d'exploiter les informations métier et d'assister les équipes commerciales.

L'IA doit être connectée aux données réelles de l'instance, sans devenir une source de vérité concurrente.

#### Matrice de qualification des capacités IA par catégorie

Conformément au Charter v1.3 (§6.6 et §8.2), les capacités IA sont classées selon leur caractère **obligatoire**, **optionnel** ou **conditionné par les fournisseurs externes** et sont activables ou désactivables par instance :

| Catégorie | Capacité | Qualification | Niveau cible | Activ./Désactiv. par instance | Comportement de fallback si indisponible ou désactivée |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **A. Compréhension textuelle** | Analyse d'intention, réponses contextuelles, consultation catalogue/stock, qualification | **Obligatoire** | V1 Core | Oui | Mise en file d'attente humaine et notification de l'équipe commerciale |
| **A. Compréhension textuelle** | Analyse avancée et classification de masse des conversations | **Optionnelle** | V1 Extended | Oui | Traitement et filtrage manuels dans la boîte de réception |
| **B. Traitement vocal** | Réception et rattachement de la note vocale | **Obligatoire** | V1 Core | Non *(canal)* | Conservation du fichier audio consultable par un opérateur humain |
| **B. Traitement vocal** | Transcription et compréhension du contenu vocal | **Conditionnée par fournisseur** *(et arbitrage pilote `DEC-004`)* | V1 Core *(si activée)* / V1 Extended | Oui | Signalement dans la conversation, transfert humain ou demande de reformulation écrite |
| **B. Traitement vocal** | Génération de réponse vocale (TTS) | **Optionnelle et conditionnée** | Hors V1 Core *(ultérieur)* | Oui | Réponse textuelle standard |
| **C. Images et médias** | Réception, identification du type et consultation du média | **Obligatoire** | V1 Core | Non *(canal)* | Conservation du média consultable par un opérateur humain |
| **C. Images et médias** | Analyse sémantique d'images (produits, justificatifs) | **Optionnelle et conditionnée par fournisseur** | V1 Extended | Oui | Notification à l'opérateur et transfert humain pour vérification visuelle |
| **D. Actions métier contrôlées** | Recherche produits, consultation stocks, calcul frais, préparation commande, qualification, préparation relance, transfert humain | **Obligatoire** *(via fonctions serveur)* | V1 Core | Oui *(par action)* | Exécution manuelle complète par les équipes sans interruption d'activité |
| **D. Actions métier contrôlées** | Assistance contrôlée aux utilisateurs internes (résumés, suggestions de réponse/relance) | **Optionnelle** | V1 Extended | Oui | Exploitation standard du back-office sans assistance IA |

#### 5.8.1. Compréhension textuelle

Capacités attendues :

- Comprendre les messages entrants.
- Identifier les intentions.
- Répondre aux questions fréquentes.
- Rechercher des produits.
- Consulter les informations de stock.
- Présenter les informations commerciales disponibles.
- Qualifier les prospects.
- Identifier les informations manquantes.
- Préparer une commande.
- Proposer un transfert humain.

**FR-IA-001 — Compréhension des messages** `[MUST | V1 Core]`

L'assistant doit analyser les messages textuels entrants et identifier une intention exploitable.

**FR-IA-002 — Réponse contextuelle** `[MUST | V1 Core]`

L'assistant doit répondre à partir des informations métier accessibles et des consignes configurées.

**FR-IA-003 — Consultation du catalogue** `[MUST | V1 Core]`

L'assistant peut rechercher les produits et consulter leurs informations à travers des fonctions métier contrôlées.

**FR-IA-004 — Consultation du stock** `[MUST | V1 Core]`

L'assistant peut interroger la disponibilité réelle d'un produit.

**FR-IA-005 — Qualification** `[MUST | V1 Core]`

L'assistant peut proposer une qualification du prospect à partir des informations de conversation.

**FR-IA-006 — Informations insuffisantes** `[MUST | V1 Core]`

Lorsque les données sont insuffisantes ou ambiguës, l'assistant doit demander une précision ou transférer à un humain.

#### 5.8.2. Traitement vocal

Capacités envisagées :

- Réception de notes vocales.
- Transcription.
- Compréhension du contenu transcrit.
- Exploitation du texte obtenu dans le processus conversationnel.

La génération de réponses vocales n'est pas obligatoire dans le V1 Core.

**FR-IA-007 — Réception vocale** `[MUST | V1 Core]`

Le système doit pouvoir identifier la présence d'un média vocal lorsqu'il est transmis par le canal connecté.

**FR-IA-008 — Transcription** `[SHOULD | V1 Core — Conditionné fournisseur]`

Lorsque le fournisseur et la configuration le permettent, le système peut produire une transcription.

**FR-IA-009 — Fallback vocal** `[MUST | V1 Core]`

Si la transcription n'est pas disponible ou désactivée, le système doit signaler l'impossibilité de traiter le média et proposer une reprise humaine ou une demande de reformulation.

La proposition pilote inclut explicitement la compréhension des vocaux et un jalon de commande vocale (`DEC-004`). Confirmer la faisabilité du fournisseur, le coût, les critères de qualité et la formalisation de cet engagement avant la recette.

#### 5.8.3. Analyse d'images et de médias

Capacités envisagées :

- Réception d'images.
- Identification de la nature du média.
- Extraction éventuelle d'informations utiles.
- Analyse de justificatifs ou de produits dans les cas d'usage retenus.

Ces capacités dépendent des fournisseurs et ne sont pas une exigence obligatoire du V1 Core.

**FR-IA-010 — Identification des médias** `[MUST | V1 Core]`

Le système doit distinguer les types de médias reçus lorsque les métadonnées le permettent.

**FR-IA-011 — Analyse conditionnelle** `[COULD | V1 Extended — Conditionné fournisseur]`

Une image ne peut être analysée que si la capacité correspondante est activée sur l'instance et supportée par le fournisseur configuré.

**FR-IA-012 — Fallback multimodal** `[MUST | V1 Core]`

Si le fournisseur ne prend pas en charge le média ou si la capacité est désactivée, l'utilisateur doit être informé ou la conversation transférée à un humain.

#### 5.8.4. Actions métier contrôlées

L'IA peut solliciter des fonctions du backend.

Actions candidates :

- Recherche de produits.
- Consultation du stock.
- Calcul des frais de livraison.
- Préparation d'une commande.
- Qualification d'un contact.
- Préparation d'une relance.
- Transfert à un humain.
- Assistance contrôlée aux utilisateurs internes *(V1 Extended, optionnelle)*.

**FR-IA-013 — Appels de fonctions** `[MUST | V1 Core]`

Toute action métier doit passer par une fonction explicitement autorisée côté serveur.

**FR-IA-014 — Contrôle des droits** `[MUST | V1 Core]`

Les permissions et règles métier sont vérifiées par le backend avant exécution.

**FR-IA-015 — Validation des opérations sensibles** `[MUST | V1 Core]`

Les opérations critiques nécessitant une validation humaine ne peuvent pas être finalisées uniquement sur la base d'une décision de l'IA.

**FR-IA-016 — Journalisation** `[MUST | V1 Core]`

Les appels de fonctions, résultats, erreurs et validations importantes doivent être traçables.

**FR-IA-017 — Interdiction d'écriture directe** `[MUST | V1 Core]`

L'IA ne peut pas modifier directement les prix, stocks, permissions, encaissements ou statuts critiques sans passer par les contrôles métier du serveur.

#### 5.8.5. Gouvernance de l'IA

Le système doit prévoir :

- Une abstraction des fournisseurs.
- Une configuration des modèles disponibles.
- Une activation par capacité.
- Une activation ou désactivation par instance.
- Des plafonds de consommation.
- Un suivi des coûts.
- Une journalisation des interactions.
- Une gestion des erreurs.
- Des mécanismes de fallback.
- Des paramètres de comportement par entreprise.

**FR-IA-018 — Configuration** `[MUST | V1 Core]`

Un administrateur autorisé peut configurer les capacités IA disponibles sur son instance.

**FR-IA-019 — Plafonds** `[MUST | V1 Core]`

Les consommations peuvent être limitées par des plafonds configurables ; à l'atteinte d'un seuil ou d'un plafond, le système alerte les administrateurs et applique la règle de dégradation configurée (suspension de l'IA ou bascule vers reprise humaine) sans perturber les opérations manuelles.

**FR-IA-020 — Indisponibilité** `[MUST | V1 Core]`

Si le fournisseur IA est indisponible, le système doit préserver les fonctions métier non dépendantes de l'IA.

**FR-IA-021 — Fallback** `[MUST | V1 Core]`

Le système doit pouvoir basculer vers un mode dégradé, un autre fournisseur configuré ou une reprise humaine, selon les capacités disponibles.

**FR-IA-022 — Traçabilité des coûts** `[MUST | V1 Core]`

Les consommations doivent être associées à l'instance et, dans la mesure du possible, à la catégorie de traitement concernée.

**FR-IA-023 — Assistance contrôlée aux utilisateurs internes** `[COULD | V1 Extended]`

En V1 Extended, l'IA peut assister les opérateurs internes (résumé de conversation, suggestions de réponse ou de relance) sans jamais exécuter d'envoi client ni d'écriture critique sans validation humaine explicite.

#### Critères d'acceptation

- L'IA consulte les données métier actuelles.
- Elle ne peut pas inventer un stock disponible ou un prix.
- Une commande préparée par l'IA est soumise aux mêmes validations serveur qu'une commande créée par un humain.
- Une opération interdite par les permissions est refusée.
- Une capacité désactivée ne peut pas être appelée.
- L'atteinte du plafond budgétaire configuré déclenche une alerte et une dégradation contrôlée sans bloquer le traitement manuel.
- Une indisponibilité IA n'empêche pas un commercial de traiter manuellement une commande.
- Les interactions et consommations sont traçables par catégorie de traitement.
- L'IA ne reprend pas automatiquement une conversation mise en pause par un humain.

---

### 5.9. Module Automatisations commerciales

**V1 Core : automatisations essentielles. V1 Extended : scénarios avancés et campagnes ciblées.**

#### Objectif

Automatiser les événements et tâches commerciales répétitives.

#### V1 Core

- Notifications liées aux commandes.
- Notifications de changement de statut.
- Relances individuelles simples.
- Déclencheurs sur événements métier.
- Actions automatiques limitées.
- Historique d'exécution.
- Gestion des erreurs.

#### V1 Extended

- Scénarios conditionnels avancés.
- Séquences de relance.
- Segmentation avancée.
- Campagnes ciblées de réactivation.
- Analyse des performances.
- Paramétrage avancé des workflows.

#### Exigences

**FR-AUTO-001 — Déclencheurs** `[MUST | V1 Core]`

Une automatisation peut être déclenchée par un événement métier autorisé.

**FR-AUTO-002 — Conditions** `[MUST | V1 Core]`

Une automatisation peut vérifier des conditions avant d'exécuter une action.

**FR-AUTO-003 — Actions** `[MUST | V1 Core]`

Les actions doivent être limitées à un catalogue d'actions autorisées.

**FR-AUTO-004 — Notifications** `[MUST | V1 Core]`

Le système peut envoyer une notification liée à un événement métier lorsque les conditions du canal sont respectées.

**FR-AUTO-005 — Historique** `[MUST | V1 Core]`

Chaque exécution doit être traçable.

**FR-AUTO-006 — Gestion des erreurs** `[MUST | V1 Core]`

Une automatisation en échec doit être identifiée et ne doit pas produire de répétitions incontrôlées.

**FR-AUTO-007 — Désactivation** `[MUST | V1 Core]`

Un administrateur autorisé peut suspendre une automatisation.

**FR-AUTO-008 — Consentement** `[MUST | V1 Core]`

Les campagnes et relances doivent respecter les règles de consentement, les désinscriptions et les politiques du canal utilisé.

**FR-AUTO-009 — Campagnes ciblées** `[MUST | V1 Extended]`

En V1 Extended, un utilisateur autorisé peut définir une audience à partir de critères de segmentation, sélectionner un modèle pré-approuvé par le canal et préparer une campagne.

Toute campagne groupée exige une **validation humaine explicite avant envoi**, le respect strict des désinscriptions (opt-out) et une cadence d'envoi conforme aux quotas du canal connecté.

#### Critères d'acceptation

- Une automatisation ne s'exécute que lorsque ses conditions sont satisfaites.
- Une exécution répétée du même événement ne provoque pas plusieurs actions non désirées.
- Un utilisateur non autorisé ne peut pas lancer une campagne.
- Une désinscription bloque les communications marketing concernées.
- Une erreur est enregistrée et consultable.
- Une automatisation désactivée ne produit plus de nouvelles exécutions.

---

### 5.10. Module Livraisons et opérations terrain

**Priorité : V1 Core**

#### Objectif

Permettre la préparation, l'affectation, l'exécution et le suivi des livraisons.

L'interface terrain sera une application web progressive (PWA), utilisable depuis un navigateur mobile.

#### Fonctionnalités du back-office

- Consultation des commandes à livrer.
- Préparation des missions.
- Affectation des livreurs.
- Consultation des missions en cours.
- Suivi des statuts.
- Consultation des preuves.
- Gestion des incidents.
- Consultation des encaissements déclarés.

#### Fonctionnalités de la PWA

- Authentification.
- Liste des missions affectées.
- Consultation des informations utiles.
- Consultation des coordonnées du client.
- Mise à jour du statut.
- Enregistrement d'une preuve.
- Déclaration d'un encaissement.
- Déclaration d'un incident.
- Mise en attente des opérations hors-ligne autorisées.
- Synchronisation différée.

#### Exigences

**FR-LIV-001 — Création de mission** `[MUST | V1 Core]`

Une mission peut être créée à partir d'une commande éligible.

**FR-LIV-002 — Affectation** `[MUST | V1 Core]`

Un responsable logistique peut affecter une mission à un agent autorisé.

**FR-LIV-003 — Consultation mobile** `[MUST | V1 Core]`

Un livreur peut consulter uniquement les missions qui lui sont accessibles.

**FR-LIV-004 — Mise à jour des statuts** `[MUST | V1 Core]`

Le livreur peut mettre à jour les statuts autorisés ; les transitions validées côté serveur mettent à jour la commande associée et déclenchent, selon la configuration, les notifications client et les mouvements de stock correspondants.

**FR-LIV-005 — Preuve de livraison** `[MUST | V1 Core]`

Le système doit permettre d'enregistrer les preuves prévues par la configuration de l'entreprise.

Les types de preuves possibles comprennent notamment :

- Photo.
- Signature.
- Code de confirmation.
- Commentaire.
- Coordonnées ou informations de contexte lorsque cela est justifié.

La liste des preuves obligatoires doit être configurable.

**FR-LIV-006 — Incident** `[MUST | V1 Core]`

Le livreur peut déclarer un échec ou un incident avec un motif.

**FR-LIV-007 — Encaissement terrain** `[MUST | V1 Core]`

Le livreur peut déclarer un montant encaissé selon les permissions qui lui sont attribuées.

**FR-LIV-008 — Hors-ligne** `[MUST | V1 Core]`

La PWA doit permettre de conserver localement certaines opérations terrain lorsque le réseau est indisponible.

**FR-LIV-009 — Synchronisation** `[MUST | V1 Core]`

Les opérations locales doivent être synchronisées lorsque la connexion revient.

**FR-LIV-010 — Conflits** `[MUST | V1 Core]`

Un conflit de synchronisation doit être détecté et traité sans écraser silencieusement une donnée métier plus récente.

#### Critères d'acceptation

- Un livreur ne voit que ses missions autorisées.
- Une mission est rattachée à une commande.
- Une preuve est associée à la mission concernée.
- Une livraison confirmée déclenche la déduction définitive du stock réservé et, selon configuration, la notification au client ; un échec ou un report applique la règle de maintien ou de libération du stock.
- Un incident est historisé.
- Une opération hors-ligne est conservée localement jusqu'à synchronisation.
- Une synchronisation répétée ne crée pas de doublon.
- Les conflits sont identifiables.
- Une livraison ne peut être clôturée sans les preuves obligatoires lorsque la configuration l'exige.

---

### 5.11. Module Finances opérationnelles

**Priorité : V1 Core pour le suivi des encaissements et de caisse. Les fonctions financières enrichies sont à étendre.**

#### Objectif

Assurer la traçabilité des paiements déclarés, encaissements, remises de caisse et écarts liés aux opérations commerciales.

Ce module ne constitue pas un logiciel de comptabilité générale.

#### Fonctionnalités V1 Core

- Consultation des montants dus.
- Enregistrement d'un encaissement.
- Association à une commande.
- Enregistrement du mode de paiement.
- Suivi du solde restant.
- Déclaration d'encaissement par un agent terrain.
- Remise de caisse.
- Vérification par un responsable autorisé.
- Gestion des écarts.
- Historique des opérations.

#### Fonctionnalités à arbitrer ou enrichir

- Enregistrement des dépenses opérationnelles.
- Calcul de marges.
- Rapports financiers détaillés.
- Exports Excel/PDF avancés.
- Rapprochements enrichis.

#### Exigences

**FR-FIN-001 — Encaissement** `[MUST | V1 Core]`

Un utilisateur autorisé peut enregistrer un paiement associé à une commande.

**FR-FIN-002 — Paiement partiel** `[SHOULD | V1 Core]`

Le système doit permettre de représenter un paiement partiel lorsque le processus métier de l'entreprise l'autorise.

**FR-FIN-003 — Modes de paiement** `[MUST | V1 Core]`

Les modes de paiement sont configurables par instance.

**FR-FIN-004 — Solde** `[MUST | V1 Core]`

Le système doit calculer le montant restant dû à partir des opérations enregistrées et validées.

**FR-FIN-005 — Déclaration terrain** `[MUST | V1 Core]`

Un agent terrain peut déclarer un encaissement selon ses permissions.

**FR-FIN-006 — Remise de caisse** `[MUST | V1 Core]`

Un agent peut déclarer une remise de caisse à un responsable autorisé.

**FR-FIN-007 — Validation** `[MUST | V1 Core]`

La remise peut être vérifiée et validée par un utilisateur disposant de la permission correspondante.

**FR-FIN-008 — Écarts** `[MUST | V1 Core]`

Les écarts entre montant déclaré et montant vérifié doivent être enregistrés avec un motif.

**FR-FIN-009 — Traçabilité** `[MUST | V1 Core]`

Les opérations financières ne doivent pas être supprimées silencieusement.

Une correction doit être réalisée par une opération traçable.

**FR-FIN-010 — Dépenses opérationnelles** `[SHOULD | V1 Extended]`

Lorsque le périmètre est activé, un utilisateur autorisé peut enregistrer et catégoriser des dépenses opérationnelles afin de suivre le résultat opérationnel de l'activité (`DEC-007`).

**FR-FIN-011 — Marges et indicateurs financiers enrichis** `[SHOULD | V1 Extended]`

Lorsque le périmètre est activé et que les coûts d'achat sont renseignés, le système calcule les marges opérationnelles estimées et réalisées par produit et par période, visibles uniquement aux rôles autorisés (`DEC-007`).

#### Critères d'acceptation

- Un paiement est associé à une commande ou à une opération identifiable.
- Le solde restant est calculé côté serveur.
- Un agent ne peut pas valider sa propre remise si les règles de séparation des responsabilités l'interdisent.
- Un écart est historisé.
- Une correction de paiement laisse une trace.
- Les modes de paiement sont configurables.
- Une déclaration terrain ne vaut pas automatiquement validation financière définitive.

---

### 5.12. Module Reporting et pilotage

**V1 Core : tableaux de bord essentiels. V1 Extended : analyses et exports avancés.**

#### Objectif

Donner aux dirigeants et responsables une visibilité sur l'activité commerciale et opérationnelle.

#### Indicateurs V1 Core

##### Activité commerciale

- Nombre de nouveaux prospects.
- Nombre de contacts qualifiés.
- Nombre de commandes créées.
- Nombre de commandes confirmées.
- Montant des commandes.
- Répartition des commandes par statut.

##### Activité des équipes

- Activité par commercial.
- Prospects affectés.
- Relances réalisées.
- Commandes générées par commercial.

##### Stocks

- Quantités physiques.
- Quantités réservées.
- Quantités disponibles.
- Produits sous seuil d'alerte.

##### Livraisons

- Missions à effectuer.
- Missions en cours.
- Missions terminées.
- Missions en échec ou reportées.

##### Finances opérationnelles

- Encaissements enregistrés.
- Montants restant dus.
- Remises de caisse en attente.
- Écarts déclarés.

#### Exigences

**FR-REP-001 — Tableau de bord** `[MUST | V1 Core]`

Un utilisateur autorisé peut consulter un tableau de bord adapté à ses permissions.

**FR-REP-002 — Filtres** `[MUST | V1 Core]`

Les indicateurs peuvent être filtrés par période et dimensions disponibles.

**FR-REP-003 — Cohérence** `[MUST | V1 Core]`

Les chiffres affichés doivent provenir des données métier de l'instance.

**FR-REP-004 — Permissions** `[MUST | V1 Core]`

Un utilisateur ne doit pas voir les indicateurs auxquels il n'est pas autorisé à accéder.

**FR-REP-005 — Exports analytiques** `[SHOULD | V1 Extended]`

Les exports analytiques et rapports avancés (Excel/PDF mis en forme) relèvent du V1 Extended, sauf besoin spécifique retenu pour le pilote (`DEC-008`).

#### Critères d'acceptation

- Les indicateurs sont calculés à partir des données métier.
- Les filtres modifient correctement les résultats.
- Les utilisateurs voient uniquement les données autorisées.
- Les montants affichés sont cohérents avec les commandes et encaissements.
- Les rapports ne présentent pas de données d'une autre instance.

---

### 5.13. Module Imports et exports de données

**Socle : capacité d'import générique à prévoir. Les fonctions avancées d'export sont V1 Extended.**

#### Objectif

Faciliter l'intégration initiale des données d'une entreprise et la portabilité de ses informations.

#### Fonctionnalités

- Import CSV.
- Import Excel selon formats retenus.
- Mapping des colonnes.
- Prévisualisation.
- Détection des erreurs.
- Détection des doublons.
- Rapport d'import.
- Export des données autorisées.
- Export de portabilité des données de l'instance.

#### Exigences

**FR-IMP-001 — Import** `[MUST | V1 Core]`

Un utilisateur autorisé peut importer des données compatibles (catalogue, stocks initiaux, contacts).

**FR-IMP-002 — Prévisualisation** `[MUST | V1 Core]`

Le système doit présenter un aperçu des données avant leur intégration.

**FR-IMP-003 — Validation** `[MUST | V1 Core]`

Les données invalides doivent être signalées avant ou pendant le traitement.

**FR-IMP-004 — Traçabilité** `[MUST | V1 Core]`

Chaque import doit produire un rapport d'exécution.

**FR-IMP-005 — Portabilité** `[MUST | V1 Core]`

Le client doit pouvoir récupérer ses données métier dans un format exploitable.

**FR-IMP-006 — Séparation** `[MUST | V1 Core]`

Les outils d'import spécifiques à un ancien logiciel client ne doivent pas devenir des dépendances du socle générique.

**FR-IMP-007 — Exports avancés multi-formats** `[SHOULD | V1 Extended]`

En V1 Extended, les utilisateurs autorisés peuvent générer des exports analytiques filtrés (ex. Excel/PDF) selon les permissions de leur rôle (`DEC-008`).

#### Critères d'acceptation

- Un fichier valide peut être prévisualisé.
- Les erreurs de format sont signalées.
- Un import échoué ne doit pas laisser des données incohérentes.
- Le rapport permet d'identifier les lignes intégrées et rejetées.
- Les données exportées restent exploitables hors de Tchoply.

---

## 6. Parcours utilisateurs de bout en bout

Les parcours suivants décrivent les principaux scénarios métier. Les transitions détaillées, exceptions et automates seront développés dans `BUSINESS_RULES_AND_WORKFLOWS.md`.

### 6.1. Parcours A — Réception et qualification d'un prospect WhatsApp

**Acteurs :** Prospect, système Tchoply, IA, commercial.

1. Un prospect envoie un message WhatsApp.
2. Tchoply reçoit l'événement.
3. Le système identifie le contact à partir des informations disponibles.
4. Si le contact existe, la conversation lui est rattachée.
5. Sinon, une nouvelle fiche contact est créée.
6. Le message apparaît dans la boîte de réception.
7. L'assistant IA analyse le message si la capacité est activée.
8. L'IA identifie l'intention et les informations manquantes.
9. L'IA peut répondre ou poser une question de qualification.
10. Le système met à jour les informations autorisées du contact.
11. Le prospect peut être affecté à un commercial.
12. Le commercial peut reprendre la conversation.

**Résultat attendu :** le prospect et sa conversation sont centralisés et exploitables commercialement.

**Cas d'exception :**

- Contact déjà connu.
- Message non exploitable.
- Fournisseur IA indisponible.
- Conversation mise en pause.
- Transfert humain demandé.
- Message reçu plusieurs fois.

### 6.2. Parcours B — Consultation produit et préparation de commande

**Acteurs :** Prospect, IA ou commercial, backend.

1. Le prospect exprime un besoin.
2. L'IA ou le commercial recherche les produits correspondants.
3. Tchoply retourne les informations du catalogue.
4. Le système consulte le stock disponible.
5. Les frais applicables sont calculés selon la configuration.
6. Le commercial ou l'IA prépare une commande.
7. Le client confirme les informations.
8. Un utilisateur ou un processus autorisé valide la commande.
9. Le backend contrôle les prix, quantités, droits et disponibilités.
10. Le stock est réservé selon les règles définies.
11. La commande reçoit un identifiant.
12. Les notifications autorisées sont déclenchées.

**Résultat attendu :** une commande validée, rattachée à un contact et cohérente avec le stock.

### 6.3. Parcours C — Préparation et livraison

**Acteurs :** Gestionnaire de stock, responsable logistique, livreur.

1. Une commande confirmée devient éligible à la préparation.
2. Le gestionnaire de stock prépare les articles.
3. La commande passe au statut prévu.
4. Le responsable logistique crée ou valide une mission.
5. Il affecte la mission à un livreur.
6. Le livreur reçoit la mission dans sa PWA.
7. Il consulte les informations nécessaires.
8. Il se rend chez le client.
9. Il met à jour le statut.
10. Il enregistre les preuves exigées.
11. Il déclare un éventuel encaissement.
12. Les données sont synchronisées.
13. Le responsable consulte le résultat.
14. La commande est clôturée selon les règles métier.

**Résultat attendu :** une livraison traçable, associée à la commande et à ses preuves.

### 6.4. Parcours D — Encaissement et remise de caisse

**Acteurs :** Livreur, responsable financier, dirigeant.

1. Le livreur déclare un montant encaissé.
2. La déclaration est associée à la commande et à la mission.
3. Le montant apparaît dans le suivi financier.
4. Le livreur effectue une remise de caisse.
5. Le responsable vérifie la remise.
6. Il valide ou signale un écart.
7. L'écart éventuel est enregistré.
8. Le tableau de bord est mis à jour.

**Résultat attendu :** une traçabilité des sommes déclarées, remises et vérifiées.

### 6.5. Parcours E — Gestion d'une conversation par un humain

1. Un commercial ouvre une conversation.
2. Il consulte le contexte du contact.
3. Il peut mettre l'IA en pause.
4. Il répond au client.
5. Il ajoute une note interne si nécessaire.
6. Il peut créer ou modifier une commande selon ses droits.
7. Il clôture ou met en attente la conversation.
8. Il peut réactiver l'IA si les conditions le permettent.

**Résultat attendu :** une collaboration contrôlée entre l'humain et l'assistant.

### 6.6. Parcours F — Import initial des données d'une entreprise

1. L'administrateur prépare un fichier compatible.
2. Il sélectionne le type de données à importer.
3. Il associe les colonnes du fichier aux champs Tchoply.
4. Le système vérifie le format.
5. Une prévisualisation est présentée.
6. Les erreurs et doublons potentiels sont signalés.
7. L'administrateur confirme l'import.
8. Le système traite les données.
9. Un rapport est généré.

**Résultat attendu :** une intégration contrôlée des données sans altérer la cohérence du référentiel.

---

## 7. Règles métier transversales

Les règles ci-dessous sont des principes fonctionnels obligatoires. Les règles détaillées et les automates seront développés dans le document dédié aux workflows.

### 7.1. Source de vérité

- Les données métier de Tchoply constituent le référentiel central de l'instance.
- Les systèmes externes ne doivent pas modifier directement les données métier sans passer par les interfaces contrôlées.
- Les informations retournées par une IA ne remplacent jamais les données du backend.
- Les données importées doivent être validées avant intégration.

### 7.2. Identité et unicité

- Chaque entité métier possède un identifiant unique.
- Les contacts doivent être rapprochés à partir des informations disponibles.
- Les commandes doivent avoir une numérotation unique par instance.
- Les événements externes doivent pouvoir être identifiés pour éviter leur traitement en double.

### 7.3. Gestion des commandes

- Une commande est rattachée à un contact.
- Une commande possède un statut.
- Une commande confirmée doit respecter les contrôles métier.
- Toute modification importante est historisée.
- Une annulation doit traiter les réservations associées.
- Les montants sont calculés côté serveur.

### 7.4. Gestion des stocks

- Toute variation de stock doit correspondre à un mouvement identifiable.
- Les réservations doivent être cohérentes avec les commandes.
- Les opérations concurrentes ne doivent pas permettre une sur-réservation.
- Les ajustements sont réservés aux utilisateurs autorisés.
- Les corrections doivent être traçables.

### 7.5. Gestion financière

- Une déclaration d'encaissement n'est pas automatiquement une validation définitive.
- Les encaissements sont associés à une opération identifiable.
- Les remises de caisse sont traçables.
- Les écarts doivent être documentés.
- Les corrections ne doivent pas effacer l'historique.

### 7.6. Gouvernance de l'IA

- L'IA ne peut pas contourner les permissions.
- L'IA ne peut pas imposer un prix.
- L'IA ne peut pas inventer une disponibilité.
- L'IA ne peut pas valider seule une opération qui nécessite une approbation humaine.
- Les actions métier passent par le backend.
- Une conversation prise en charge par un humain ne doit pas être perturbée par une réponse automatique non autorisée.
- Une capacité IA désactivée ne doit pas être utilisée.
- Les consommations doivent être suivies et plafonnées selon la configuration.

### 7.7. WhatsApp et communications

- Les envois doivent respecter les règles applicables au canal.
- Les fenêtres de service doivent être prises en compte.
- Les templates requis doivent être utilisés dans les situations concernées.
- Les consentements et désinscriptions doivent être respectés.
- Les communications marketing doivent être soumises aux contrôles prévus.
- Les erreurs d'envoi doivent être enregistrées.

### 7.8. Opérations hors-ligne

- Une opération locale doit être identifiable de manière unique.
- La synchronisation doit être idempotente.
- Les conflits doivent être détectés.
- Une opération critique ne doit pas être considérée comme définitivement validée avant confirmation du serveur.
- L'interface doit distinguer les données locales non synchronisées des données confirmées.

### 7.9. Isolation des instances

- Aucune donnée métier ne peut être partagée involontairement entre deux instances.
- Les utilisateurs appartiennent à leur instance.
- Les intégrations sont configurées par instance.
- Les secrets et journaux doivent être cloisonnés.
- Les exports concernent uniquement les données de l'instance autorisée.

---

## 8. Configuration par instance cliente

La configuration doit permettre d'adapter Tchoply à une entreprise sans modifier le socle.

### 8.1. Identité et paramètres généraux

- Nom de l'entreprise.
- Logo.
- Couleurs et identité visuelle.
- Coordonnées.
- Adresse.
- Pays et indicatif téléphonique par défaut *(pour la normalisation des numéros)*.
- Devise.
- Fuseau horaire.
- Format des dates.
- Langue principale.
- Formats de numérotation.

### 8.2. Paramètres commerciaux

- Types de contacts.
- Statuts du pipeline.
- Sources d'acquisition.
- Catégories de produits.
- Unités de mesure.
- Règles tarifaires autorisées.
- Remises et permissions associées.
- Préfixes de commandes.

### 8.3. Paramètres de stock

- Emplacements.
- Seuils d'alerte.
- Règles de réservation.
- Politique hors stock *(blocage strict par défaut / dérogation soumise à permission administrateur)*.
- Règles de validation des ajustements.
- Permissions de mouvements.

### 8.4. Paramètres de livraison

- Zones de livraison.
- Frais associés.
- Types de mission.
- Statuts autorisés.
- Preuves obligatoires.
- Règles d'affectation.
- Motifs d'échec et de report.

### 8.5. Paramètres financiers

- Modes de paiement.
- Conditions de paiement.
- Règles de déclaration.
- Règles de validation.
- Règles de remise de caisse.
- Catégories de dépenses si le périmètre est activé.

### 8.6. Paramètres de communication

- Numéro WhatsApp connecté.
- Templates disponibles.
- Messages de notification.
- Règles de relance.
- Paramètres de consentement et d'opt-out.
- Canal de notification de secours terrain *(si activé)*.
- Règles de compression, rétention et nettoyage des médias.
- Canaux activés.

### 8.7. Paramètres IA

- Fournisseur(s) par catégorie de traitement *(texte, vocal, médias)*.
- Modèle(s) configurés par catégorie.
- Capacités activées ou désactivées sur l'instance.
- Instructions métier.
- Ton de communication.
- FAQ et informations de référence.
- Actions métier autorisées.
- Plafonds de consommation et seuils d'alerte.
- Règles de fallback.
- Conditions de transfert humain.

### 8.8. Paramètres de licence et modules

- Modules autorisés par licence.
- Modules activés.
- Capacités disponibles.
- Limites contractuelles éventuelles.
- Options souscrites.

Les paramètres de licence ne doivent pas permettre de désactiver ou d'altérer les règles de sécurité et d'intégrité des données.

---

## 9. Exigences non fonctionnelles

Les exigences non fonctionnelles définissent les qualités attendues du produit indépendamment des fonctionnalités métier.

Les objectifs chiffrés ci-dessous sont des **cibles initiales proposées**. Ils devront être confirmés dans le document Architecture et le plan QA avant d'être considérés comme des engagements de production.

### 9.1. Performance

**NFR-PERF-001 — Réactivité des interfaces** `[SHOULD | V1 Core]`

Les opérations courantes doivent être exécutées avec une latence compatible avec une utilisation commerciale quotidienne.

Cible initiale proposée :

- Temps de réponse serveur inférieur ou égal à 2 secondes au 95e percentile pour les opérations courantes, hors traitements externes et tâches asynchrones.
- Affichage progressif des listes volumineuses.
- Pagination des données.
- Recherche optimisée.

**NFR-PERF-002 — Traitements asynchrones** `[MUST | V1 Core]`

Les opérations longues ou dépendantes de services externes ne doivent pas bloquer inutilement l'interface.

**NFR-PERF-003 — Charge** `[SHOULD | V1 Core]`

Le système doit pouvoir supporter une montée progressive du nombre d'utilisateurs, contacts, conversations et commandes sans refonte fonctionnelle immédiate.

La capacité cible exacte reste à définir.

### 9.2. Disponibilité et fiabilité

**NFR-REL-001 — Disponibilité** `[SHOULD | V1 Core]`

Deux paliers de disponibilité mensuelle (hors maintenance planifiée et indisponibilités des fournisseurs externes Meta/IA) sont définis selon la topologie d'hébergement retenue pour l'instance (`DEC-014`) :

- **Palier Standard (mono-serveur dédié Docker Compose, défaut initial) :** cible réaliste de **99,0 %** par mois.
- **Palier Haute Disponibilité (services PostgreSQL/Redis managés et réplicas applicatifs) :** cible de **99,5 %** par mois.

**NFR-REL-002 — Résilience** `[MUST | V1 Core]`

Une panne d'un fournisseur externe ne doit pas rendre inutilisables les fonctions internes qui n'en dépendent pas.

**NFR-REL-003 — Idempotence** `[MUST | V1 Core]`

Les webhooks, opérations de synchronisation et événements critiques doivent pouvoir être rejoués sans produire de doublons métier.

**NFR-REL-004 — Cohérence transactionnelle** `[MUST | V1 Core]`

Les opérations de commande, stock et encaissement doivent préserver l'intégrité des données.

### 9.3. Sécurité

**NFR-SEC-001 — Contrôle d'accès** `[MUST | V1 Core]`

Les permissions doivent être vérifiées côté serveur pour chaque opération protégée.

**NFR-SEC-002 — Isolation** `[MUST | V1 Core]`

Les données et secrets de chaque instance doivent être strictement isolés.

**NFR-SEC-003 — Secrets** `[MUST | V1 Core]`

Les clés API, jetons et secrets ne doivent pas être exposés dans les interfaces ou les journaux accessibles aux utilisateurs non autorisés.

**NFR-SEC-004 — Communications** `[MUST | V1 Core]`

Les communications réseau doivent utiliser des mécanismes de chiffrement appropriés.

**NFR-SEC-005 — Audit** `[MUST | V1 Core]`

Les opérations sensibles doivent être enregistrées avec un contexte suffisant pour permettre leur vérification.

**NFR-SEC-006 — Sessions** `[MUST | V1 Core]`

Les sessions doivent être protégées, limitées dans le temps et révocables.

**NFR-SEC-007 — Protection des données** `[MUST | V1 Core]`

Les mécanismes d'accès, d'export et de suppression doivent respecter les règles applicables et les engagements contractuels.

**NFR-SEC-008 — Authenticité des webhooks** `[MUST | V1 Core]`

Les webhooks entrants (notamment Meta WhatsApp) doivent faire l'objet d'une vérification cryptographique d'authenticité et rejeter toute requête non signée ou altérée.

### 9.4. Expérience utilisateur

**NFR-UX-001 — Simplicité** `[MUST | V1 Core]`

Les interfaces doivent privilégier les opérations fréquentes et limiter les étapes inutiles.

**NFR-UX-002 — Responsive** `[MUST | V1 Core]`

Le back-office doit être utilisable sur ordinateur, tablette et écran mobile.

**NFR-UX-003 — PWA terrain** `[MUST | V1 Core]`

L'interface terrain doit être adaptée à une utilisation sur smartphone.

**NFR-UX-004 — Feedback** `[MUST | V1 Core]`

Chaque action importante doit produire un retour explicite : succès, erreur, attente, synchronisation ou validation requise.

**NFR-UX-005 — Permissions** `[MUST | V1 Core]`

Les menus et actions doivent s'adapter aux droits de l'utilisateur.

### 9.5. Connectivité et mode hors-ligne

**NFR-OFF-001 — Faible connectivité** `[MUST | V1 Core]`

Les interfaces doivent rester utilisables dans des conditions de réseau instable.

**NFR-OFF-002 — Données locales** `[MUST | V1 Core]`

Les données nécessaires aux missions terrain peuvent être conservées localement selon des règles de sécurité.

**NFR-OFF-003 — Synchronisation** `[MUST | V1 Core]`

Les opérations en attente doivent être synchronisées lorsque le réseau revient.

**NFR-OFF-004 — État de synchronisation** `[MUST | V1 Core]`

L'utilisateur doit pouvoir distinguer les opérations synchronisées, en attente, en erreur et en conflit.

**NFR-OFF-005 — Limites hors-ligne** `[MUST | V1 Core]`

Les opérations qui nécessitent une validation serveur ne doivent pas être présentées comme définitivement validées hors-ligne.

Le périmètre exact des opérations disponibles hors-ligne doit être défini dans le document UX/UI et dans l'architecture.

### 9.6. Maintenabilité, évolutivité et cycle de vie des instances

**NFR-MNT-001 — Modularité** `[MUST | V1 Core]`

Les modules doivent avoir des responsabilités distinctes.

**NFR-MNT-002 — Configuration** `[MUST | V1 Core]`

Les différences entre entreprises doivent être gérées prioritairement par configuration.

**NFR-MNT-003 — Versionnement** `[MUST | V1 Core]`

Les versions du socle logiciel et les migrations de données doivent être versionnées.

**NFR-MNT-004 — Mise à jour** `[MUST | V1 Core]`

Une instance doit pouvoir être mise à jour sans intervention manuelle non maîtrisée sur ses données, après sauvegarde préalable.

**NFR-MNT-005 — Compatibilité et rollback** `[MUST | V1 Core]`

Les mises à jour doivent prévoir des contrôles de compatibilité et une stratégie documentée de retour arrière (rollback).

**NFR-MNT-006 — Provisionnement reproductible** `[MUST | V1 Core]`

Le déploiement d'une nouvelle instance dédiée doit suivre un processus reproductible en six étapes (préparation, déploiement, initialisation de base, configuration entreprise, connexion des services externes, vérification).

**NFR-MNT-007 — Instances en décalage de version** `[SHOULD | V1 Core]`

La stratégie de gestion des versions et des migrations doit permettre d'exploiter et de mettre à niveau ultérieurement des instances qui ne peuvent pas être mises à jour immédiatement.

**NFR-MNT-008 — Absence de branches client** `[MUST | V1 Core]`

Le socle commun doit éviter les branches de code spécifiques à un client ; toute exception justifiée doit être isolée et documentée dans un ADR.

### 9.7. Sauvegarde et restauration

**NFR-BCK-001 — Sauvegardes** `[MUST | V1 Core]`

Chaque instance doit disposer de sauvegardes indépendantes et externalisées.

**NFR-BCK-002 — Restauration** `[MUST | V1 Core]`

Une sauvegarde doit pouvoir être restaurée et vérifiée.

**NFR-BCK-003 — Test** `[MUST | V1 Core]`

La restauration doit être testée régulièrement selon le plan d'exploitation.

**NFR-BCK-004 — Objectifs de reprise** `[SHOULD | V1 Core]`

Les objectifs par défaut de reprise après sinistre (`DEC-015`, détaillés dans `QA_SECURITY_AND_DEPLOYMENT_PLAN.md`) sont :

- **Palier Standard (mono-serveur dédié) :** `RPO ≤ 24 h` (sauvegarde quotidienne chiffrée externalisée ; option archivage horaire permettant `RPO ≤ 1 h`) et `RTO ≤ 4 h`.
- **Palier Haute Disponibilité :** `RPO ≤ 15 min` (réplication / PITR managé) et `RTO ≤ 1 h`.

### 9.8. Observabilité

**NFR-OBS-001 — Journalisation** `[MUST | V1 Core]`

Les erreurs applicatives, opérations critiques et événements d'intégration doivent être journalisés.

**NFR-OBS-002 — Suivi des traitements** `[MUST | V1 Core]`

Les traitements asynchrones doivent exposer leur état.

**NFR-OBS-003 — Alertes** `[SHOULD | V1 Core]`

Les défaillances importantes doivent pouvoir être détectées.

**NFR-OBS-004 — Cloisonnement** `[MUST | V1 Core]`

Les journaux doivent respecter l'isolation entre instances.

### 9.9. Gouvernance des coûts IA

**NFR-IA-001 — Suivi** `[MUST | V1 Core]`

Les consommations IA doivent être mesurables par instance et par catégorie de traitement.

**NFR-IA-002 — Plafonds** `[MUST | V1 Core]`

Des limites de consommation doivent pouvoir être configurées.

**NFR-IA-003 — Dégradation contrôlée** `[MUST | V1 Core]`

L'atteinte d'un plafond ne doit pas provoquer une défaillance silencieuse des autres modules.

**NFR-IA-004 — Fournisseurs** `[MUST | V1 Core]`

Le remplacement d'un fournisseur ne doit pas imposer une réécriture des règles métier.

### 9.10. Portabilité des données

**NFR-DATA-001 — Export** `[MUST | V1 Core]`

Les données métier du client doivent être exportables.

**NFR-DATA-002 — Formats** `[MUST | V1 Core]`

Les formats d'export doivent être documentés et exploitables.

**NFR-DATA-003 — Complétude** `[MUST | V1 Core]`

L'export doit couvrir les données nécessaires à la restitution de l'activité de l'entreprise, sous réserve des contraintes légales et techniques applicables.

**NFR-DATA-004 — Indépendance** `[MUST | V1 Core]`

Le client ne doit pas être artificiellement empêché de récupérer ses données du fait de l'utilisation de Tchoply.

---

## 10. Critères de sortie du V1 Core

Le V1 Core est considéré comme livrable lorsque l'ensemble des critères suivants est satisfait.

### 10.1. Critères fonctionnels

- L'entreprise peut configurer son instance.
- Les utilisateurs peuvent se connecter selon leurs permissions.
- Les contacts peuvent être créés et centralisés.
- Les conversations WhatsApp peuvent être reçues et consultées.
- Les commerciaux peuvent gérer les prospects.
- Le catalogue peut être administré.
- Les stocks peuvent être consultés et modifiés par les utilisateurs autorisés.
- Les commandes peuvent être créées et validées.
- Les réservations de stock sont cohérentes.
- L'assistant IA textuel peut consulter les informations métier autorisées.
- Les actions IA passent par les contrôles du backend.
- Un humain peut reprendre une conversation.
- Les notifications essentielles fonctionnent.
- Les missions de livraison peuvent être affectées et suivies.
- La PWA terrain peut enregistrer les opérations prévues.
- Les encaissements peuvent être déclarés et suivis.
- Les tableaux de bord essentiels présentent les données cohérentes.

### 10.2. Critères de fiabilité

- Les opérations critiques sont protégées contre les doublons.
- Les webhooks sont traités de manière idempotente.
- Les réservations de stock sont cohérentes en situation de concurrence.
- Les permissions sont contrôlées côté serveur.
- Les opérations financières sont traçables.
- Les erreurs d'intégration sont identifiables.
- Les synchronisations terrain ne provoquent pas de perte silencieuse de données.

### 10.3. Critères de sécurité

- Les utilisateurs ne peuvent pas accéder aux données hors de leur périmètre.
- Les secrets ne sont pas exposés.
- Les journaux d'audit fonctionnent.
- Les données des instances sont isolées.
- Les sauvegardes sont opérationnelles.
- Une restauration de test a été effectuée.

### 10.4. Critères d'exploitation

- Une instance peut être provisionnée de manière reproductible.
- Les paramètres de l'entreprise peuvent être initialisés.
- Les intégrations peuvent être configurées.
- Une version du socle peut être déployée.
- Les migrations de données sont versionnées.
- Une procédure de sauvegarde et de rollback est documentée.
- Les tests de non-régression essentiels sont exécutés.

### 10.5. Conditions de validation

Le V1 Core ne peut pas être déclaré terminé sur la seule base de la présence des écrans ou fonctionnalités.

Il doit faire l'objet :

1. D'une recette fonctionnelle.
2. De tests d'intégration.
3. De tests de sécurité et permissions.
4. De tests de cohérence des données.
5. De tests des intégrations externes.
6. De tests de synchronisation terrain.
7. D'une validation du parcours métier complet.

Le passage au V1 Extended doit être conditionné par la validation de ces critères.

---

## 11. Indicateurs de succès produit

Les indicateurs suivants permettront d'évaluer la valeur réelle de Tchoply.

Les valeurs cibles seront définies après observation du fonctionnement réel du pilote.

### 11.1. Indicateurs commerciaux

- Nombre de prospects créés.
- Pourcentage de prospects qualifiés.
- Taux de conversion prospect-commande.
- Délai moyen de première réponse.
- Nombre de prospects sans suivi.
- Nombre de relances effectuées.
- Commandes par commercial.

### 11.2. Indicateurs opérationnels

- Nombre de commandes traitées.
- Temps moyen de préparation.
- Taux de livraison réussie.
- Taux d'incidents de livraison.
- Nombre d'erreurs de stock.
- Taux de synchronisation réussie.

### 11.3. Indicateurs financiers opérationnels

- Montant des commandes.
- Montant encaissé.
- Montant restant dû.
- Nombre d'écarts de caisse.
- Délai de validation des remises.

### 11.4. Indicateurs IA

- Nombre de conversations traitées par l'IA.
- Taux de transfert humain.
- Taux d'échec de traitement.
- Coût moyen par interaction.
- Consommation par capacité.
- Nombre d'actions métier refusées par les contrôles serveur.

### 11.5. Indicateurs qualité produit

- Disponibilité.
- Temps de réponse.
- Taux d'erreur.
- Taux de synchronisation.
- Incidents critiques.
- Temps de restauration.
- Taux de réussite des mises à jour.

---

## 12. Hors périmètre fonctionnel du V1

Les fonctionnalités suivantes ne doivent pas être intégrées au V1 Core sans décision formelle :

- Comptabilité générale et production de déclarations comptables réglementaires.
- Gestion avancée des fournisseurs.
- Gestion des achats complexes.
- Gestion avancée des entrepôts.
- Optimisation automatique des itinéraires.
- Applications Android ou iOS natives.
- IA prédictive.
- Prise de décision autonome de l'IA sur des opérations financières ou de stock.
- Marketplace.
- ERP généraliste couvrant tous les processus d'entreprise.
- Système bancaire ou établissement de paiement.
- Administration centralisée avancée de toutes les instances.

Les intégrations de paiement dépendent des API et autorisations disponibles auprès des opérateurs ou agrégateurs. Le produit ne doit pas supposer que WhatsApp fournit nativement un mécanisme de paiement Mobile Money utilisable au Cameroun.

---

## 13. Risques, dépendances et contraintes externes

### 13.1. Dépendance à Meta

Les fonctionnalités WhatsApp dépendent :

- Des validations de comptes et numéros.
- Des politiques Meta.
- Des quotas.
- Des catégories de messages.
- Des fenêtres de service.
- Des statuts et disponibilités de l'API.

Le produit doit gérer ces contraintes sans compromettre les fonctions internes.

### 13.2. Dépendance aux fournisseurs IA

Les capacités de traitement vocal, d'analyse d'image et les fonctions multimodales dépendent des fournisseurs retenus.

Le produit doit prévoir des capacités alternatives ou un mode dégradé.

### 13.3. Connectivité terrain

La disponibilité du réseau mobile peut affecter les opérations de livraison.

Le système doit limiter les conséquences des interruptions temporaires.

### 13.4. Qualité des données initiales

Les imports peuvent contenir des doublons, erreurs de format, données incomplètes ou incohérences.

Une étape de prévisualisation et de validation est nécessaire.

### 13.5. Adoption par les utilisateurs

La valeur de Tchoply dépend de son adoption par les équipes.

L'interface doit rester simple et les parcours fréquents doivent être rapides.

### 13.6. Coûts d'exploitation

Les coûts d'hébergement, de stockage, de WhatsApp et d'IA doivent être mesurés séparément.

La conception doit permettre de contrôler les consommations par instance.

---

## 14. Décisions ouvertes et arbitrages nécessaires

Les décisions ci-dessous ne doivent pas être supposées tranchées lorsque le PRD ne le précise pas. Les éléments de la proposition pilote sont signalés comme demandes de cette instance, et non comme engagements génériques.

| ID | Sujet | Cadrage actuel | Statut |
| --- | --- | --- | --- |
| DEC-001 | Rôles standards initiaux | **Arbitrage socle arrêté :** 8 rôles standards livrés au seed initial (matrice §4.3), entièrement modifiables/réductibles (ex. 7 rôles) par configuration d'instance. | **Acté (socle)** |
| DEC-002 | Permissions | **Arbitrage socle arrêté :** RBAC configurable par module, action et portée (`all` / `assigned_only`), matrice initiale §4.3 consolidée (y compris `Gest. stock = V / E* (prépa)` sur Commandes). | **Acté (socle)** |
| DEC-003 | Stocks multi-emplacements | **Arbitrage socle arrêté :** entité `stock_location` active dès le V1 Core avec **1 emplacement par défaut** à l'initialisation et possibilité d'activer des emplacements simples supplémentaires sans transferts complexes (multi-entrepôt complexe en Phase 2). | **Acté (socle)** |
| DEC-004 | Transcription vocale | Capacité conditionnée par le fournisseur dans le socle ; activable par instance. Choix fournisseur/coût à confirmer avant `J3`. | Arbitrage déploiement (`J3`) |
| DEC-005 | Analyse d'images | Non obligatoire dans le socle V1 Core (V1 Extended conditionné fournisseur). Usage exact à préciser avant `J3`/`J5`. | Arbitrage déploiement (`J3`) |
| DEC-006 | Campagnes ciblées | V1 Extended (`EP-14`) activable par `module_activation` sans fork. Calendrier d'activation à confirmer par instance avant `J5`. | Arbitrage déploiement (`J5`) |
| DEC-007 | Dépenses et marges | Suivi de caisse en V1 Core (`EP-12`) ; dépenses et marges en V1 Extended (`EP-15`) activables par instance. | Arbitrage déploiement (`J5`) |
| DEC-008 | Exports Excel/PDF | Portabilité de base en V1 Core (`EP-13`) ; exports analytiques Excel/PDF en V1 Extended (`EP-15`) activables par instance. | Arbitrage déploiement (`J5`) |
| DEC-009 | Mode hors-ligne PWA | V1 Core arrêté sur missions assignées, statuts, preuves, déclaration d'encaissement, file IndexedDB et synchronisation idempotente (`ADR-0006`, `ADR-0011`). Extensions offline éventuelles à confirmer avant `J4`. | Acté V1 Core / Affinage `J4` |
| DEC-010 | Cibles mobiles | **Arbitrage socle arrêté :** PWA responsive standard (Android prioritaire, compatible navigateurs mobiles standards), aucun APK natif en V1. | **Acté (socle)** |
| DEC-011 | Notifications de secours | Canal de notification alternatif configurable (V1 Extended `US-15.03`) si l'arrière-plan mobile est restreint. À confirmer par instance avant `J5`. | Arbitrage déploiement (`J5`) |
| DEC-012 | Fournisseurs IA | Couche `AiGateway` (`ADR-0007`) actée ; sélection des fournisseurs réels (texte, vocal, image), coûts et confidentialité à valider avant `J3`. | Arbitrage fournisseur (`J3`) |
| DEC-013 | Objectifs de performance | **Arbitrage socle arrêté :** cible confirmée `p95 ≤ 2 s` sur opérations CRUD courantes (hors appels externes/jobs), vérifiée par tests de charge en staging (Doc 08). | **Acté (socle)** |
| DEC-014 | Disponibilité | **Arbitrage socle arrêté :** deux paliers documentés en `NFR-REL-001` (`99,0 %` Standard mono-serveur ; `99,5 %` Haute Disponibilité managée), choix du palier par contrat d'instance. | **Acté (paliers)** |
| DEC-015 | RPO/RTO | **Arbitrage socle arrêté :** deux paliers documentés en `NFR-BCK-004` et Doc 08 (`RPO ≤ 24 h / RTO ≤ 4 h` Standard ; `RPO ≤ 15 min / RTO ≤ 1 h` HA). | **Acté (paliers)** |
| DEC-016 | Variantes produit | **Arbitrage socle arrêté :** produit parent + variantes simples à 1 niveau d'attributs JSONB + SKU/prix/stock par variante (variante par défaut transparente pour produit simple ; matrices multi-axes/lots/séries hors V1). | **Acté (socle)** |
| DEC-017 | Import pilote | Le socle livre l'import générique CSV/Excel 5 étapes (`US-13.02`) ; le mapping propre aux fichiers d'un logiciel historique reste dans `EP-16` avant `J4`/`J6`. | Arbitrage déploiement (`J4`) |
| DEC-018 | Code source et licence pilote | Le Charter interdit la cession du socle commun et prévaut sur toute proposition commerciale antérieure. Retrait contractuel obligatoire avant signature. | **Acté (produit)** ; action contractuelle avant `J6` |

### 14.1. Arbitrages techniques traités en Architecture et ADR

Les décisions techniques structurantes appartiennent au document d'architecture ([ARCHITECTURE_AND_TECHNICAL_DESIGN.md](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md)) et aux ADR (`docs/adr/ADR-0001` à `ADR-0011`), qui couvrent désormais :

- Stack frontend (Next.js/React/TypeScript) et backend (NestJS/TypeScript) — `ADR-0003`.
- Système de gestion de base de données (PostgreSQL + Prisma) et journal de stock append-only — `ADR-0004`, `ADR-0009`.
- Technologie de file de tâches (Redis + BullMQ) — `ADR-0005`.
- Technologie PWA et stockage local hors-ligne (Service Worker + IndexedDB) — `ADR-0006`.
- Adaptateurs d'intégrations externes (WhatsApp, IA, stockage objet S3) — `ADR-0007`.
- Packaging et déploiement initial (images OCI, Docker Compose, reverse proxy TLS) — `ADR-0008`.
- Temps réel côté interface (SSE avec rattrapage REST) et gestion des sessions (table PostgreSQL révocable) — `ADR-0010`, `ADR-0011`.

Restent à confirmer au moment de la mise en œuvre opérationnelle : le fournisseur d'hébergement, le service exact de stockage objet, les fournisseurs IA/STT retenus et les objectifs contractuels RPO/RTO.

---

## 15. Dépendances avec les documents suivants

Le PRD constitue la base fonctionnelle des six documents spécialisés du référentiel, désormais tous produits et alignés :

### 15.1. Architecture & Technical Design ([`ARCHITECTURE_AND_TECHNICAL_DESIGN.md`](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md))

Traduit les exigences du PRD en architecture logicielle :

- Modules applicatifs (`M01`–`M15`).
- Responsabilités backend.
- Interfaces frontend.
- API (`/api/v1` + SSE).
- Événements et outbox.
- Traitements asynchrones.
- Connecteurs externes.
- Cycle de vie des instances.
- Sécurité et observabilité.

### 15.2. Domain Model & Database Design ([`DOMAIN_MODEL_AND_DATABASE_DESIGN.md`](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md))

Définit :

- Les entités et relations.
- Les contraintes d'intégrité.
- Les états et transitions.
- Les clés d'idempotence.
- Les configurations d'instance.
- Les historiques.
- Les journaux IA.
- Les données de synchronisation.
- Les règles de portabilité.

### 15.3. Business Rules & Workflow Specifications ([`BUSINESS_RULES_AND_WORKFLOWS.md`](./BUSINESS_RULES_AND_WORKFLOWS.md))

Formalise :

- Les machines à états.
- Les transitions.
- Les règles de réservation de stock.
- Les règles de commande.
- Les règles d'encaissement.
- Les remises de caisse.
- Les opérations de livraison.
- Les transferts IA/humain.
- Les limites d'action de l'IA, les plafonds budgétaires et les comportements de fallback.
- Les règles de conformité WhatsApp.
- Les cas d'erreur et de reprise.

### 15.4. UX/UI Specification ([`UX_UI_SPECIFICATION.md`](../ux/UX_UI_SPECIFICATION.md))

Précise :

- L'architecture de navigation.
- Les écrans.
- Les composants.
- Les parcours par rôle.
- Les états d'interface.
- Les vues mobiles.
- La PWA.
- Les indicateurs de synchronisation.
- Les interactions avec l'IA.

### 15.5. Product Backlog & Implementation Roadmap ([`BACKLOG_AND_IMPLEMENTATION_ROADMAP.md`](./BACKLOG_AND_IMPLEMENTATION_ROADMAP.md))

Convertit le PRD en :

- Épics (`EP-01`–`EP-16`).
- Modules (`M00`–`M15`).
- User stories (`59` stories).
- Tâches techniques.
- Dépendances.
- Jalons (`J0`–`J6`).
- Critères de recette et porte V1 Core.
- Ordre de livraison V1 Core puis V1 Extended.

### 15.6. QA, Security & Deployment Plan ([`QA_SECURITY_AND_DEPLOYMENT_PLAN.md`](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md))

Transforme les exigences en :

- Tests unitaires.
- Tests d'intégration.
- Tests de concurrence.
- Tests d'idempotence.
- Tests E2E.
- Tests de sécurité.
- Tests de gouvernance, plafonds et fallback IA.
- Tests de synchronisation.
- Tests d'isolation.
- Tests de provisionnement.
- Tests de mise à jour et rollback.
- Tests de sauvegarde et restauration.

---

## 16. Gouvernance du PRD

Le PRD est un document vivant, mais toute modification doit préserver la cohérence avec le Product Charter.

Toute nouvelle exigence doit :

1. Répondre à un besoin métier identifié.
2. Être rattachée à un module.
3. Être classée selon sa priorité.
4. Être formulée de manière vérifiable.
5. Définir ses dépendances.
6. Être accompagnée de critères d'acceptation.
7. Être évaluée au regard du périmètre V1.
8. Être validée avant son intégration au backlog.

Les besoins spécifiques d'un client ne doivent pas automatiquement devenir des exigences génériques.

Les demandes propres à une entreprise doivent être distinguées des fonctionnalités réutilisables du socle.

Les évolutions qui modifient les principes fondateurs doivent être soumises à validation du propriétaire du produit.

---

## 17. Historique des versions

| Version | Date             | Changements                                                                                                                                                                                                                                                                                       |
| ------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1.0** | 20 décembre 2026 | Première version candidate établie à partir du Product Vision & Product Charter v1.1, de la Product Documentation Roadmap v1.1 et des intrants terrain de la proposition commerciale pilote. Séparation explicite du socle générique et des demandes propres à une instance. |
| **1.1** | 20 décembre 2026 | Revue et mise en conformité complète vis-à-vis du Charter v1.1 et de la Roadmap v1.1 : application systématique des étiquettes `[Priorité MoSCoW | Niveau]` sur l'ensemble des `FR-*` et `NFR-*` ; correction de la ligne *Dépenses opérationnelles* dans §3.4 ; ajout de la matrice cible initiale RBAC (§4.3) ; ajout de la matrice de qualification des 4 catégories IA (`obligatoire / optionnelle / conditionnée`) et de l'assistance interne (§5.8) ; ajout des exigences manquantes (promotions, déstockage définitif/retours/hors stock, devis, médias/opt-out/attribution Meta, priorité conversations, dépenses/marges/exports V1 Extended, signature webhooks et cycle de vie des instances `NFR-MNT-006..008`) ; alignement des chemins de documents aval. |
| **1.2** | 20 décembre 2026 | Généralisation des références terrain et mise à jour des dépendances documentaires sans modifier le périmètre fonctionnel ni les exigences du socle. |
| **1.3** | 21 décembre 2026 | Rétablissement définitif de la dénomination officielle **Tchoply**, anonymisation complète (retrait des dernières références au logiciel historique et au nom de fichier client pilote), actualisation des références Charter v1.3 / Roadmap v1.4 et alignement sur les arbitrages techniques acceptés (`ADR-0001` à `ADR-0011`). |
| **1.4** | 26 décembre 2026 | Corrections d'audit et fermeture des arbitrages socle préalables à `J0`/`J1` : précision RBAC `Commandes × Gest. stock = V / E* (prépa)` (§4.3), définition des deux paliers de disponibilité et RPO/RTO (`NFR-REL-001`, `NFR-BCK-004`), clôture socle de `DEC-001`–`003`, `DEC-010`, `DEC-013`–`016`, actualisation au présent de §15 et alignement sur la Roadmap v1.6 et le Doc 08. |

---

## 18. Conclusion et statut de validation

Ce PRD définit le périmètre fonctionnel de référence de Tchoply.

Il établit les exigences nécessaires à la construction d'une plateforme métier intégrée, capable de relier les conversations commerciales aux opérations réelles de l'entreprise.

Il pose également les limites fondamentales du produit :

- Une instance indépendante par entreprise.
- Un socle logiciel commun.
- Des données métier maîtrisées et exportables.
- Des fonctionnalités configurables.
- Des opérations critiques contrôlées par le backend.
- Une intelligence artificielle encadrée.
- Un V1 Core centré sur un parcours opérationnel complet.

**Statut actuel : validé (v1.4) — référence fonctionnelle officielle (validé le 26 décembre 2026).**

Les arbitrages socle préalables à `J0`/`J1` sont arrêtés ; seuls les choix de fournisseurs tiers et d'activation par déploiement (`DEC-004`–`008`, `DEC-011`–`012`, `DEC-017`–`018`) restent à confirmer aux jalons `J3`–`J6`.

**Fin du document.**
