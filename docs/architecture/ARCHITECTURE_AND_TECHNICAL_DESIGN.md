# TCHOPLY — Architecture & Technical Design Document

| Attribut | Valeur |
| --- | --- |
| **Produit** | Tchoply |
| **Document** | Architecture & Technical Design Document |
| **Version** | 0.4 |
| **Statut** | Conception consolidée — prête pour validation finale |
| **Date** | 26 décembre 2026 |
| **Niveau documentaire** | Niveau 3 — Architecture et conception technique |
| **Référence produit** | [Product Vision & Product Charter v1.3](../product/PRODUCT_VISION_AND_CHARTER.md) |
| **Spécifications fonctionnelles** | [PRD v1.4 consolidé](../product/PRD.md) |
| **Cadre documentaire** | [Product Documentation Roadmap v1.6](../product/PRODUCT_DOCUMENTATION_ROADMAP.md) |
| **Intrant terrain** | Déploiement pilote anonymisé *(référence terrain)* |

---

## 1. Résumé de la conception

Pour le V1, Tchoply adopte un monolithe modulaire TypeScript, déployé dans une instance indépendante pour chaque entreprise. Le back-office et la PWA terrain utilisent Next.js. L’API métier repose sur NestJS, avec PostgreSQL comme source de vérité, Redis pour les tâches asynchrones et un stockage objet compatible S3 pour les médias et preuves.

Chaque instance dispose de son propre environnement applicatif, sa base PostgreSQL, ses secrets, son domaine, ses intégrations, son stockage de fichiers et ses sauvegardes. Le code commun est versionné une fois, puis déployé séparément dans chaque instance. Les paramètres client et les fonctionnalités autorisées par l’offre sont stockés dans la configuration de l’instance.

Cette architecture rend le PRD réalisable sans figer les fournisseurs d’hébergement, d’IA ou de paiement. Les choix structurants retenus sont formalisés dans les ADR acceptés (`ADR-0001` à `ADR-0011`).

### Stack retenue

| Couche | Choix retenu | Raison principale |
| --- | --- | --- |
| Web et PWA | Next.js, React et TypeScript | Une interface responsive commune au back-office et aux livreurs (`ADR-0003`) |
| API métier | NestJS et TypeScript | Modules explicites, frontières testables et validation serveur uniforme (`ADR-0002`, `ADR-0003`) |
| Données métier | PostgreSQL et Prisma | Transactions, contraintes relationnelles et verrouillage utile à la réservation concurrente du stock (`ADR-0004`, `ADR-0009`) |
| Authentification et sessions | Table `user_session` PostgreSQL + cookie `HttpOnly`/`Secure` + CSRF | Révocation immédiate garantie indépendamment de Redis et continuité PWA hors-ligne (`ADR-0011`) |
| Temps réel back-office | Server-Sent Events (SSE) + rattrapage REST | Diffusion serveur→client fiable derrière tout reverse proxy TLS et sur réseaux instables (`ADR-0010`) |
| Tâches asynchrones | Redis et BullMQ via NestJS | Reprises contrôlées et suivi des traitements externes (`ADR-0005`) |
| Médias | Stockage objet compatible S3 | Fichiers séparés de la base métier, avec accès privé et URLs temporaires (`ADR-0007`) |
| Hors-ligne mobile | Service worker et IndexedDB | Cache local limité et file d’opérations terrain synchronisables (`ADR-0006`) |
| Déploiement initial | Images OCI, Docker Compose et reverse proxy TLS | Déploiement reproductible dans une instance dédiée, sans imposer une plateforme d’orchestration (`ADR-0008`) |
| Contrats API | REST JSON versionnée (`/api/v1`), décrite par OpenAPI | Contrats lisibles pour le web, la PWA et les intégrations autorisées |

Les versions majeures des frameworks et dépendances seront fixées dans le dépôt au démarrage de l’implémentation. Les mises à jour suivront le cycle de maintenance du produit.

---

## 2. Objectif et limites

Ce document décrit les composants logiciels, leurs responsabilités, les flux principaux, les interfaces, les intégrations, les contrôles de sécurité et le cycle de déploiement.

Il traduit les capacités du PRD en architecture. Il ne remplace pas les règles métier détaillées, le modèle relationnel, les parcours d’écran ni le plan de recette. Ces éléments restent à spécifier dans les documents dépendants.

Le document ne choisit pas encore :

- Le fournisseur d’hébergement ou le type exact de serveur.
- Les fournisseurs et modèles IA.
- Le service de stockage objet.
- Les objectifs contractuels RPO et RTO.
- Les règles finales de rétention des conversations et médias.
- Le périmètre des analyses d’image, des campagnes et des exports propres au pilote.

Ces choix ne changent pas les frontières applicatives décrites ici. Ils sont isolés derrière configuration ou adaptateurs.

---

## 3. Contraintes architecturales issues des documents produit

L’architecture doit préserver les décisions suivantes.

| Contrainte | Conséquence de conception |
| --- | --- |
| Une instance indépendante par entreprise | Déploiement, base, secrets, intégrations, stockage et sauvegardes séparés |
| Un socle commun, configurable | Une base de code versionnée; aucune branche métier permanente par client |
| Données client exportables | Les données métier restent dans la base de l’instance et disposent d’un format d’export documenté |
| Le serveur détient les règles métier | Le navigateur et l’IA demandent des actions; l’API revalide droits, prix, stock et transitions |
| Le stock ne peut pas être vendu deux fois | Réservation dans une transaction concurrente contrôlée par PostgreSQL |
| Les événements externes et offline peuvent être rejoués | Clés d’idempotence et traitement de déduplication persistés |
| La reprise humaine prime sur l’IA | État de prise en main contrôlé côté serveur; les réponses IA en attente deviennent invalides |
| La PWA peut fonctionner avec une connectivité faible | Opérations locales limitées, affichées comme en attente jusqu’à confirmation serveur |
| Les capacités IA varient par fournisseur et instance | Passerelle IA et adaptateurs configurables par catégorie de traitement |
| Les instances doivent être provisionnées et mises à jour de façon reproductible | Images versionnées, migrations, sauvegardes préalables et vérifications post-déploiement |

Le PRD v1.4 arrête les arbitrages socle préalables à `J0`/`J1` (`DEC-001`–`003`, `DEC-010`, `DEC-013`–`016`). Les choix de fournisseurs tiers et d’options d’instance (`DEC-004`–`008`, `DEC-011`–`012`, `DEC-017`) restent paramétrables sans créer de dépendance structurelle dans le socle.

---

## 4. Vue d’ensemble de l’architecture

~~~mermaid
flowchart LR
    U["Équipe commerciale et gestion"] --> B["Navigateur Web"]
    D["Livreur / agent terrain"] --> P["PWA mobile"]

    subgraph I["Instance Tchoply dédiée à une entreprise"]
        W["Web Next.js"]
        API["API métier NestJS"]
        JOB["Worker NestJS"]
        AIG["Passerelle IA"]
        DB[("PostgreSQL de l’instance")]
        R[("Redis de l’instance")]
        OBJ[("Stockage objet privé")]
        W --> API
        P --> API
        API --> DB
        API --> R
        API --> OBJ
        R --> JOB
        JOB --> DB
        JOB --> OBJ
        API --> AIG
    end

    META["WhatsApp Business Platform / Cloud API"] <--> API
    JOB <--> META
    JOB <--> AIG
    AIG --> AIP["Fournisseurs IA configurés"]
    API --> EXT["Autres intégrations autorisées"]
    DB --> BK["Sauvegardes chiffrées et séparées"]
    OBJ --> BK
~~~

Le schéma représente une seule instance client. Une autre entreprise reçoit un déploiement séparé de ces composants. Aucun service applicatif partagé ne reçoit les données métier de plusieurs clients dans le V1.

### 4.1. Flux de bout en bout

Un message entrant est accepté par le point d’entrée WhatsApp, validé, dédupliqué et enregistré. Le traitement conversationnel est ensuite placé en tâche asynchrone. Les réponses et actions produites par le worker passent par les services métier de l’API. Une commande n’est confirmée qu’après contrôle serveur et validation de la transaction stock.

Une opération terrain hors-ligne reste locale avec un état visible « en attente de synchronisation ». Au retour du réseau, la PWA transmet son identifiant d’opération et la version de la mission observée. L’API valide une seule fois l’opération et renvoie l’état confirmé ou un conflit à résoudre.

### 4.2. Déploiement logique dans une instance

| Composant | Responsabilité | Données persistées |
| --- | --- | --- |
| Reverse proxy | TLS, routage, limite de taille des requêtes et contrôle de débit | Aucune donnée métier |
| Web | Back-office, interface mobile et ressources de la PWA | Cache statique limité |
| API | Authentification, autorisation, cas d’usage, règles métier, webhooks | PostgreSQL, stockage objet |
| Worker | Messages externes, IA, notifications, imports et automatisations planifiées | Redis pour l’état des jobs; PostgreSQL comme source métier |
| PostgreSQL | Référentiel métier, sessions révocables et transactions | Données opérationnelles et `user_session` de l’entreprise |
| Redis | File de traitement BullMQ, Pub/Sub SSE et cache optionnel de session | Données techniques récupérables (jamais autorité finale) |
| Stockage objet | Photos, vocaux, pièces jointes et preuves terrain | Objets privés rattachés à l’instance |
| Sauvegarde | Restauration des données de l’instance | Copies chiffrées séparées |

---

## 5. Stack technique et organisation du code

### 5.1. Front-end web et PWA

Le front-end utilise Next.js, React et TypeScript. Il expose le back-office et la PWA depuis une application web responsive.

Le navigateur ne contient aucune règle métier faisant autorité. Il présente les données, collecte les actions et signale les états de synchronisation. Les décisions relatives au prix, au stock, aux permissions, aux validations financières et aux statuts définitifs sont prises par l’API.

La PWA met en cache le shell de l’application et un jeu restreint de missions affectées. IndexedDB conserve temporairement les opérations offline et les preuves en attente. Elle n’enregistre aucun secret d’intégration ni jeton longue durée non révocable. Une expiration normale de session pendant une tournée hors-ligne conserve la file locale jusqu’à réauthentification sur le même compte ; en revanche, une synchronisation confirmée, une déconnexion volontaire, une révocation de compte ou un changement d’utilisateur entraîne la purge ou l’isolation des données locales (`ADR-0011`).

Le service worker tente de synchroniser les opérations lorsque le réseau revient et lorsque le navigateur autorise l’exécution. Le produit affiche aussi l’état local et déclenche la reprise à l’ouverture ou au retour de l’application. La livraison ne dépend pas d’une capacité uniforme d’exécution en arrière-plan sur les appareils Android.

### 5.2. API et monolithe modulaire

L’API utilise NestJS et TypeScript. Les modules sont déployés avec le même socle et partagent PostgreSQL, tout en gardant des responsabilités et des interfaces d’application distinctes.

Les cas d’usage sont exécutés dans les modules propriétaires. Un module ne modifie pas directement les tables d’un autre module. Les lectures nécessaires passent par des interfaces applicatives explicites. Les événements internes et la file de tâches servent aux effets secondaires et aux traitements longs.

Le worker utilise les mêmes modules métier que l’API. Il ne dispose pas d’une seconde implémentation des règles. La séparation entre processus API et worker sert à isoler la charge et les délais de traitement; elle ne crée pas deux produits ou deux bases de règles.

### 5.3. Base de données

PostgreSQL est la source de vérité pour les contacts, produits, prix, stocks, réservations, commandes, conversations normalisées, missions, encaissements, paramètres métier, utilisateurs et journaux d’audit.

La base est propre à l’instance. Les contraintes, index et migrations sont versionnés avec le code. Prisma est proposé comme couche d’accès et de migrations; les opérations de concurrence ou contraintes spécifiques peuvent utiliser des transactions et requêtes SQL explicites. Le document Domain Model définira les tables et relations.

Redis ne devient pas une source de vérité métier. Une perte de Redis peut interrompre ou retarder des tâches, mais les événements et demandes de traitement nécessaires restent récupérables depuis les données persistées et la stratégie de reprise.

### 5.4. File de tâches

Redis et BullMQ portent les tâches qui peuvent dépasser la requête web ou dépendre d’un service externe :

- Traitement des webhooks et médias WhatsApp.
- Appels IA textuels, vocaux et multimodaux activés.
- Envoi de messages et notifications.
- Relances et événements métier planifiés.
- Imports, exports et génération de rapports.
- Opérations de synchronisation terrain nécessitant un traitement différé.

Chaque job porte un identifiant stable, une catégorie, un état, un nombre d’essais et une référence vers l’entité métier. Le payload évite les copies inutiles de données personnelles ou de médias. Les erreurs permanentes vont dans une file d’échec consultable par l’exploitation; les erreurs transitoires ont une politique de reprise limitée avec délai croissant.

### 5.5. Monorepo proposé

~~~text
tchoply/
  apps/
    web/                  interface Next.js et PWA
    api/                  API NestJS et modules métier
    worker/               processus de tâches NestJS
  packages/
    api-contracts/        contrat OpenAPI et types générés
    ui/                   composants partagés
    config/               validation des configurations applicatives
  infra/
    compose/              modèle de déploiement d’une instance
    operations/           sauvegarde, migration et contrôles de santé
  docs/
    product/
    architecture/
    ux/
    adr/
    qa/
~~~

L’organisation des modules métier dans l’API suit une structure stable : domaine, cas d’usage, adaptateurs de persistance et interfaces entrantes. Le nom et le découpage des fichiers peuvent évoluer sans déplacer les règles vers le front-end.

Les contrats partagés sont générés depuis OpenAPI. Le front-end ne réimplémente pas manuellement les règles de validation du domaine.

---

## 6. Modules applicatifs et frontières

| Code | Module | Propriétaire fonctionnel | Responsabilité technique |
| :---: | --- | --- | --- |
| `M01` | Identité et accès | Administration | Sessions (`user_session`), utilisateurs, rôles et décisions d’accès |
| `M02` | Configuration d’instance | Administration | Identité, devise, séquences, zones, modules activés, modes et paramètres |
| `M03` | CRM | Commercial | Contacts, prospects, affectations, fusion et historique |
| `M04` | Catalogue | Commercial / stock | Produits, variantes configurées, tarifs, promotions et médias associés |
| `M05` | Stocks | Gestionnaire de stock | Mouvements, réservations, inventaires, retours et alertes |
| `M06` | Commandes | Commercial | Devis activé, commandes, lignes, frais, retours et transitions |
| `M07` | Conversations | Commercial | Fil unifié, temps réel SSE, affectation, notes internes et prise en main humaine |
| `M08` | Connecteur WhatsApp | Intégration | Webhooks signés, envoi, templates, médias, opt-out, états et erreurs Meta |
| `M09` | Gouvernance IA | Administration / commercial | Passerelle, capacités, consignes, quotas, fallbacks et journalisation |
| `M10` | Automatisations | Responsable commercial | Règles événementielles, relances et campagnes autorisées |
| `M11` | Livraisons | Logistique | Missions, affectation, 8 statuts, preuves, incidents et sync PWA |
| `M12` | Finances opérationnelles | Comptable / responsable autorisé | Encaissements déclarés/vérifiés, remboursements, remises, soldes et écarts |
| `M13` | Reporting | Direction | Indicateurs calculés depuis le référentiel métier |
| `M14` | Imports et exports | Administration | Import générique, prévisualisation, validation et portabilité |
| `M15` | Audit et opérations | Administration | Actions sensibles, traitements en erreur et événements techniques |

Les événements comme CommandeConfirmée, StockRéservé, MissionAffectée, LivraisonDéclarée ou RemiseSoumise sont émis après validation du cas d’usage. L’outbox transactionnelle enregistre l’événement avec la mutation métier; un worker le publie ensuite. Ce mécanisme évite qu’une transaction réussie perde sa notification ou son automatisation si Redis est indisponible.

---

## 7. Parcours techniques critiques

### 7.1. Réception et traitement d’un message WhatsApp

~~~mermaid
sequenceDiagram
    participant M as Meta Cloud API
    participant A as API WhatsApp
    participant DB as PostgreSQL
    participant Q as Redis / worker
    participant AI as Passerelle IA
    participant S as Stockage objet
    participant D as Service domaine

    M->>A: Webhook signé
    A->>A: Vérifier signature et format
    A->>DB: Enregistrer message entrant si nouveau
    A->>DB: Créer événement outbox
    A-->>M: Accusé de réception après persistance
    Q->>DB: Lire le travail conversationnel
    opt Le message contient un média
        Q->>M: Récupérer le média autorisé
        M-->>Q: Contenu média
        Q->>S: Enregistrer dans le stockage privé
    end
    Q->>AI: Analyser selon les capacités actives
    AI-->>Q: Réponse ou appel d’outil proposé
    Q->>D: Exécuter l’outil avec contexte utilisateur et conversation
    D->>DB: Vérifier droits, prix, stock et état
    DB-->>D: Résultat métier validé
    Q->>M: Envoi autorisé ou demande de template
    M-->>A: Statut de message
    A->>DB: Enregistrer le statut de livraison
~~~

La clé de déduplication WhatsApp est l’identifiant de message fourni par Meta. Le contenu reçu est normalisé pour le domaine; le payload brut est conservé uniquement si cela est nécessaire au diagnostic et dans une limite de rétention définie.

### 7.2. Réservation du dernier article

1. Le navigateur ou l’IA prépare une commande sans garantir le stock.
2. Le client ou un utilisateur autorisé confirme le récapitulatif.
3. L’API relit les prix et frais configurés, puis ouvre une transaction.
4. La transaction verrouille ou met à jour conditionnellement les lignes de stock concernées et crée les réservations.
5. Si le stock n’est plus disponible, la confirmation échoue avec une explication et aucune réservation n’est écrite.
6. Une fois la transaction validée, l’événement de commande confirmée est publié via l’outbox.

La disponibilité présentée dans l’interface est indicative. Seule la transaction de confirmation fait foi. La gestion du stock multi-emplacements reste à détailler dans le Domain Model.

### 7.3. Livraison enregistrée hors-ligne

1. La PWA charge les missions affectées et les champs nécessaires à la visite.
2. Une action hors-ligne reçoit un UUID local, l’identifiant de mission, une version de référence, l’heure de saisie et la preuve choisie.
3. L’interface marque l’opération « locale, en attente ».
4. Au retour du réseau, la PWA envoie un lot idempotent à l’API.
5. L’API vérifie l’identité, les permissions, l’affectation, la version de mission et les règles d’état.
6. Le serveur confirme, rejette ou marque un conflit. Il ne présente pas un état local comme une livraison définitivement validée.
7. Après confirmation, la PWA retire les éléments temporaires et affiche l’état serveur.

Les quantités de stock, soldes livreur et états financiers sont calculés ou validés côté serveur. L’application mobile peut déclarer une somme reçue; cette déclaration ne vaut pas validation de remise de caisse.

---

## 8. Cohérence des données et idempotence

### 8.1. Enveloppe idempotente

Les commandes susceptibles d’être répétées utilisent une clé d’idempotence ou un identifiant d’événement persistant. La base enregistre la clé avec le résultat métier applicable. Une répétition renvoie le résultat déjà acquis ou un état stable.

Cette règle s’applique aux webhooks Meta, demandes de confirmation de commande, opérations de synchronisation PWA, enregistrements de paiement, livraisons déclarées et envois planifiés.

### 8.2. Outbox et transactions

Les mutations métier et leurs événements associés sont enregistrés dans une seule transaction PostgreSQL. Un dispatcher lit les entrées d’outbox en attente et envoie des références de job dans Redis. Les workers enregistrent les événements terminés, réessayés ou en échec. L’événement peut être envoyé plusieurs fois; le consommateur reste idempotent.

### 8.3. Journal de stock

Chaque changement de stock correspond à un mouvement identifié et attribué à une cause. Le système conserve les mouvements d’entrée, sortie, réservation, libération, retour et correction. Une correction crée un nouveau mouvement audité au lieu d’effacer l’historique.

Le modèle exact de stock physique, réservé et disponible est défini dans le document de règles métier et le Domain Model. Le principe d’architecture impose que les réservations concurrentes soient validées dans une transaction serveur.

### 8.4. Argent et caisse

Les paiements reçus et les montants déclarés par les livreurs sont des faits distincts. Une déclaration peut être saisie hors-ligne puis confirmée par le serveur ; une remise de caisse possède un cycle de soumission, vérification, validation, validation avec écart ou rejet. Les appels automatiques aux APIs d’opérateurs Mobile Money ou d’agrégateurs de paiement restent hors du V1.

---

## 9. Contrats d’API

L’API publique du produit est une API REST JSON sous le chemin versionné /api/v1. OpenAPI décrit les requêtes, réponses, erreurs, permissions requises et opérations idempotentes. Les appels web, PWA et futurs clients utilisent les mêmes cas d’usage serveur.

| Route conceptuelle | Usage | Contrôles principaux |
| --- | --- | --- |
| `/api/v1/auth/*` | Connexion, déconnexion, session courante, révocation et jeton CSRF | Hachage adaptatif, table `user_session` PostgreSQL (`ADR-0011`), limitation de débit |
| `/api/v1/admin/*` et `/api/v1/settings` | Utilisateurs, rôles RBAC, paramètres d’instance, modules, IA et audit | Permissions d’administration, audit systématique, aucun secret en clair |
| `/api/v1/contacts` | Recherche, gestion, rapprochement et fusion des contacts / opportunités | Permission CRM, portée des données, priorité opt-out à la fusion |
| `/api/v1/catalog/products` | Catalogue, variantes, tarifs, promotions et disponibilité indicative | Permission catalogue, prix et coûts cloisonnés côté serveur |
| `/api/v1/stocks/*` | Soldes, mouvements, entrées, sorties, ajustements, inventaires et alertes | Permission stock, journal append-only, validation des écarts |
| `/api/v1/orders` | Préparation, suivi, modifications et annulations de commandes | Règles de commande, calcul serveur, clé d’idempotence |
| `/api/v1/orders/{id}/confirm` | Confirmation et réservation atomique de stock | Prix courant, disponibilité atomique sous verrou, permission |
| `/api/v1/orders/{id}/returns` | Retours produits post-livraison, contrôle qualité et remise en stock | Permission retour/stock, mouvements compensatoires |
| `/api/v1/conversations/*` et `/takeover` | Boîte Discussions, messages, notes internes, pause IA et reprise humaine | Permission, version de contrôle humain, invalidation des jobs IA périmés |
| `/api/v1/events/stream` | Flux temps réel SSE (nouveaux messages, statuts, alertes logistiques) | Session active, filtrage strict par permissions RBAC, rattrapage REST (`ADR-0010`) |
| `/api/v1/deliveries/missions` | Création, affectation, suivi back-office, incidents et preuves | Permission logistique, historique d’affectation |
| `/api/v1/deliveries/sync` | Synchronisation par lot de la PWA terrain | Session, affectation, UUID local, version de mission, conflits |
| `/api/v1/payments` | Déclarations, vérifications, rejets et remboursements/compensations | Permission financière, distinction déclaré vs vérifié |
| `/api/v1/cash/remittances` | Soumission, vérification de remise de caisse et gestion des écarts | Séparation des responsabilités, audit, verrouillage des allocations |
| `/api/v1/automations` et `/api/v1/campaigns` | Règles événementielles, relances et campagnes ciblées (V1 Extended) | Permissions, approbation humaine obligatoire, recontrôle opt-out et règles Meta |
| `/api/v1/media/*` | Upload privé vérifié et délivrance d’URL temporaires signées | Type MIME, taille, autorisation par ressource rattachée |
| `/api/v1/reports/*` et `/api/v1/exports` | Indicateurs, tableaux de bord filtrés et exports asynchrones/portabilité | Permissions de lecture/export, filtrage par portée de données |
| `/api/v1/imports` | Staging, mapping, prévisualisation, validation et rapport d’import | Validation, droits, transactions par ligne/lot |
| `/webhooks/meta/whatsapp` | Événements Meta entrants | Vérification cryptographique Meta sur corps brut, limite de taille, déduplication |

Chaque réponse d’erreur expose un code stable et un texte compréhensible par l’interface. Les traces internes contiennent un identifiant de corrélation, sans access token, message complet, mot de passe ni contenu vocal brut.

L’authentification web utilise une session serveur persistée dans PostgreSQL (`user_session`, `ADR-0011`), transportée via un cookie `HttpOnly`, `Secure` et `SameSite=Lax`. Les requêtes mutatives du navigateur incluent une protection CSRF. La PWA synchronise avec la session authentifiée et conserve sa file locale en cas d’expiration simple jusqu’à reconnexion sur le même compte ; elle ne stocke jamais de jeton d’intégration dans IndexedDB.

Pour l’actualisation en quasi-temps réel de Discussions et du suivi logistique, l’API expose un flux **SSE** (`/api/v1/events/stream`, `ADR-0010`) filtré selon les droits de la session. Après toute coupure réseau ou reconnexion, le client exécute un rattrapage REST idempotent garantissant qu’aucun événement n’est perdu.

---

## 10. Intégration WhatsApp Cloud API

Tchoply utilise l’adaptateur officiel WhatsApp Business Platform / Cloud API par instance. Chaque configuration d’instance désigne le compte professionnel, le numéro, la version Graph API et les identifiants autorisés.

### 10.1. Entrée des événements

- Le endpoint de webhook répond au challenge de vérification initial puis vérifie l’authenticité cryptographique des notifications sur le corps brut.
- Le contrôleur impose des limites de taille et rejette les requêtes non authentifiées.
- Chaque message, changement d’état ou événement pertinent est dédupliqué et persisté avant l’accusé de réception.
- Le traitement lent est confié au worker.
- Les événements reçus sont normalisés vers des objets internes de conversation, message et statut.
- Les médias sont récupérés de façon asynchrone, contrôlés, puis enregistrés dans le stockage objet privé avant transcription ou analyse activée.

### 10.2. Envoi et suivi

- Les messages sortants sont créés par un cas d’usage métier, puis envoyés par le worker.
- Les erreurs transitoires sont reprises avec délai et plafond. Les erreurs de politique ou de configuration sont remontées à l’administration.
- Les identifiants d’envoi et les statuts Meta sont enregistrés pour suivre accepté, envoyé, remis, lu ou échoué lorsque l’événement est disponible.
- La fenêtre conversationnelle, les templates approuvés, le consentement, l’opt-out et les limites d’envoi sont contrôlés avant tout envoi. Les paramètres changent selon les politiques Meta; les règles sont versionnées dans l’adaptateur et confirmées au déploiement.
- Les campagnes exigent une validation humaine serveur avant la mise en file d’envoi.

Les numéros, WABA, comptes et secrets Meta restent propres à chaque entreprise. La disponibilité de Meta ne conditionne pas l’usage du CRM, du catalogue, des stocks et des commandes internes.

---

## 11. Couche d’abstraction IA

Les fonctions IA sont accessibles par une passerelle interne. Les modules métier n’appellent pas directement un SDK fournisseur.

### 11.1. Interfaces de capacité

La passerelle expose des interfaces distinctes pour :

- Compréhension et génération de texte.
- Transcription vocale.
- Analyse d’image ou de média.
- Appels d’outils métier structurés.

Chaque fournisseur est relié par un adaptateur. L’adaptateur décrit les capacités disponibles, les limites de taille ou de format, les coûts mesurables, les délais, les erreurs et les exigences de transfert de données.

Aucun fournisseur n’est choisi dans ce document. Le choix des modèles texte, vocal et image reste ouvert dans le PRD et fait l’objet d’un ADR après comparaison du coût, des langues, de la qualité, de la résidence et du traitement des données.

### 11.2. Contrôle des actions

Le modèle IA peut proposer un appel d’outil appartenant à une liste explicite. Il ne reçoit aucun accès SQL, aucun accès direct à Redis et aucun secret d’intégration.

L’API exécute ensuite le cas d’usage métier en vérifiant l’utilisateur, la conversation, la permission, la configuration et l’état courant. Une commande créée ou préparée par l’IA n’est pas confirmée sans l’étape de confirmation prévue par le PRD.

### 11.3. Priorité humaine et modes dégradés

La prise en main humaine est stockée comme état de conversation sur le serveur. Lorsqu’un utilisateur reprend la conversation, le worker annule les travaux IA non commencés et ignore toute réponse calculée avec une ancienne version de cet état.

Si une capacité est désactivée, indisponible, au-dessus du plafond configuré ou non prise en charge par le fournisseur, le système bascule vers une demande de reformulation, une réponse de disponibilité limitée ou un transfert humain. Les autres modules restent accessibles.

### 11.4. Coût, données et journaux

Chaque traitement IA enregistre la catégorie, l’instance, le fournisseur, le modèle, l’état et, lorsqu’elle est disponible, la consommation. Les plafonds sont vérifiés avant l’appel. Les secrets, données non nécessaires, conversations complètes et médias ne sont pas inclus dans les logs applicatifs.

La conservation des entrées et sorties chez les fournisseurs dépend de leurs conditions et de la configuration à retenir. Elle doit être vérifiée avant activation en production et inscrite dans la configuration de l’instance.

---

## 12. Stockage, médias et sauvegardes

PostgreSQL contient les métadonnées et relations métier. Le stockage objet conserve les fichiers binaires. Une preuve ou un média est rattaché à un message, une mission, une commande ou un autre objet autorisé par la règle métier.

Les médias sont privés. L’API autorise leur consultation et fournit, si le stockage choisi le permet, une URL temporaire à durée courte. Les uploads vérifient le type, la taille, l’extension et l’autorisation. La compression des photos est appliquée à l’ingestion ou au rendu selon le besoin; le fichier original n’est pas exposé publiquement.

Chaque instance possède une politique de rétention distincte. La durée exacte reste à définir dans la gouvernance des données. Les sauvegardes de base et les objets nécessaires à une restauration sont chiffrés et séparés de l’instance source. La restauration d’essai est une condition de mise en production.

Le fournisseur de stockage, le chiffrement géré, le lieu de stockage et le calendrier de purge ne sont pas fixés ici.

---

## 13. Sécurité

### 13.1. Isolation des instances

Chaque client dispose d’un environnement applicatif, d’une base, de secrets, de comptes d’intégration, d’un stockage et de sauvegardes propres. Les réseaux de base de données et Redis ne sont pas accessibles directement depuis Internet.

Les logs, métriques et traces restent filtrés par instance. Un outil de supervision central peut agréger l’état technique, mais ne reçoit pas les contenus métier ni les identifiants secrets.

### 13.2. Identité et autorisation

- Les vérifications d’accès ont lieu dans l’API et les services métier.
- Les permissions sont appliquées par module, opération et périmètre de données.
- Un changement de rôle ou une désactivation révoque les sessions selon la politique d’accès.
- Les livreurs ne reçoivent que les missions affectées et les informations nécessaires à ces missions.
- Les opérations sensibles produisent des entrées d’audit attribuées à un utilisateur ou à une intégration.

### 13.3. Protection des secrets et des entrées

Les mots de passe sont stockés sous forme de hachage adaptatif. Les cookies de session sont sécurisés. Les tokens Meta, clés IA et identifiants de stockage proviennent du gestionnaire de secrets de l’environnement ou d’une configuration chiffrée à l’exploitation; ils ne sont pas stockés en clair dans les paramètres métier.

Le reverse proxy et l’API appliquent TLS, limites de taille, validation stricte des entrées, requêtes paramétrées et protections contre l’abus. Les webhooks externes ont une authentification spécifique en plus de TLS.

### 13.4. Audit et minimisation

Les opérations de prix, stock, permissions, commande, livraison, encaissement et configuration ont une trace d’audit. Les corrections ajoutent un événement ou un mouvement compensatoire. Les logs techniques omettent le contenu de messages, les mots de passe et les tokens. Les données nécessaires à la recette, au support ou à l’IA sont limitées à leur finalité.

---

## 14. Observabilité et exploitation

Chaque API et worker émettent des logs structurés avec date, niveau, identifiant de corrélation, nom de module et état de traitement. Les erreurs externes sont traduites vers des codes internes tout en conservant la référence fournisseur utile au support.

Les indicateurs opérationnels suivent au minimum :

- Santé de l’API, des workers, de PostgreSQL, Redis et du stockage.
- Délais de réponse et taux d’erreur de l’API.
- Profondeur des files, âge du job le plus ancien et échecs permanents.
- Réceptions, échecs et retards des webhooks.
- Messages sortants en attente ou échoués.
- Consommation IA par catégorie et par instance.
- Taux d’opérations PWA en attente, refusées ou en conflit.
- Dernière sauvegarde connue et dernier test de restauration.

Les alertes s’adressent à l’exploitation de l’instance concernée. Les secrets et contenus client ne sont jamais copiés dans une alerte. Les seuils et canaux d’alerte sont définis dans le plan QA et exploitation.

### 14.1. Performance et montée en charge

Le PRD propose une cible de réponse serveur inférieure ou égale à deux secondes au 95e percentile pour les opérations courantes, hors traitements externes et tâches asynchrones. Ce seuil reste à confirmer avant d’en faire un engagement de service.

Les requêtes de listes utilisent pagination et filtres côté serveur. Les recherches fréquentes reçoivent les index nécessaires après mesure. Les traitements IA, appels Meta, imports, exports et rapports coûteux retournent un état de job à l’interface au lieu de garder la requête ouverte.

En cas de hausse de charge, les processus web/API et workers peuvent être répliqués dans l’environnement de la même instance. L’instance demeure isolée de celles des autres entreprises. Les objectifs de capacité et le dimensionnement initial restent à préciser avec les volumes attendus.

---

## 15. Déploiement et cycle de vie des instances

### 15.1. Modèle d’exécution initial

Le déploiement initial utilise des images OCI versionnées exécutées par Docker Compose dans un environnement Linux dédié à l’instance. Un reverse proxy TLS route l’interface, l’API et le webhook. PostgreSQL, Redis et l’application résident dans des réseaux privés; le stockage objet et la destination de sauvegarde utilisent les comptes propres à l’instance.

La proposition commerciale pilote prévoit un serveur dédié. Cette forme d’hébergement peut être utilisée pour son instance. Le socle reste déployable sur d’autres environnements dédiés compatibles avec les mêmes images. Le fournisseur et le dimensionnement restent des décisions d’exploitation et de contrat.

Les cibles de disponibilité et de reprise sont structurées en deux paliers (`NFR-REL-001`, `NFR-BCK-004`, détaillés dans [QA, Security & Deployment Plan](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md)) : **Palier Standard** mono-serveur Docker Compose (`99,0 %`, `RPO ≤ 24 h`, `RTO ≤ 4 h`) et **Palier Haute Disponibilité** avec services PostgreSQL/Redis managés (`99,5 %`, `RPO ≤ 15 min`, `RTO ≤ 1 h`). Chaque contrat d’instance sélectionne explicitement son palier.

### 15.2. Provisionnement en six étapes

1. **Préparer l’environnement.** Créer les ressources, DNS, certificats TLS, comptes de stockage, accès de supervision et secrets propres à l’instance.
2. **Déployer le socle versionné.** Installer les images applicatives web, API et worker de la même release.
3. **Initialiser la base.** Créer la base PostgreSQL dédiée, appliquer les migrations et les données initiales non client.
4. **Configurer l’entreprise.** Initialiser l’identité, devise, séquences, zones, modes, rôles, modules et paramètres métier.
5. **Connecter les services externes.** Configurer les comptes Meta et, lorsque validé, les adaptateurs IA et stockage.
6. **Vérifier l’installation.** Exécuter les contrôles de santé, le parcours de recette, l’isolation, la sauvegarde initiale et la restauration d’essai.

### 15.3. Mises à jour et retours arrière

Chaque release possède une version immuable, une liste de migrations et des notes de compatibilité. Avant mise à jour, l’exploitation vérifie l’espace disponible, l’état des services et la sauvegarde de l’instance.

Les migrations suivent une stratégie compatible avec la release applicative précédente lorsque cela est possible. Le déploiement lance les migrations, vérifie les services et exécute des contrôles de fumée. En cas d’échec, l’application peut revenir à la release précédente si le schéma reste compatible. Une migration destructive utilise une fenêtre planifiée et un plan explicite de restauration ou de correction avant d’être exécutée.

Les instances en retard de version sont suivies par version déployée, version minimale compatible et état de migration. Une mise à niveau ne modifie pas les paramètres client.

### 15.4. Configuration et personnalisations

Les paramètres non secrets sont conservés dans la base de configuration de l’instance avec leur historique. Les secrets restent dans le coffre ou l’environnement protégé.

Les besoins d’une instance qui relèvent de configuration comprennent notamment les formats de commande, les zones, les frais, les modes de paiement, les rôles, les consignes IA, les templates Meta et les preuves de livraison. Les familles de produits et le mapping des exports sont des données et travaux de configuration ou de migration propres à cette instance.

Le socle ne reçoit pas de branche spécifique pour un client. Le Charter conserve la propriété du code commun à son éditeur; la proposition commerciale d’origine doit être corrigée sur ce point avant contractualisation.

### 15.5. Environnements et chaîne de livraison

Les environnements de développement, de recette et de production utilisent la même chaîne de build avec des configurations distinctes. Une image est construite, versionnée, vérifiée puis promue. Les secrets ne sont injectés qu’au runtime.

Les contrôles de mise en production couvrent migrations, variables obligatoires, certificats, webhooks, permissions, sauvegarde et disponibilité des dépendances. La configuration de production ne contient pas de jeux de données client de test.

---

## 16. Stratégie de validation technique

Le plan QA ultérieur détaillera les cas de test et la recette. L’architecture impose au minimum :

| Zone | Validation à prévoir |
| --- | --- |
| Transactions stock | Deux confirmations concurrentes sur la dernière unité; une seule réservation réussit |
| Idempotence | Webhook, message, synchronisation mobile et remise répétées sans doublon métier |
| Permissions | Contrôles API sur chaque action et périmètre de données, y compris appels IA |
| Reprise humaine | Réponse IA en attente invalidée à la prise en main par un conseiller |
| Hors-ligne | Coupure, reprise, répétition de lot, conflit, média en attente et réponse serveur |
| WhatsApp | Challenge de vérification, signature invalide, doublon, erreur externe et statut de message |
| IA | Capacité désactivée, plafond atteint, fournisseur indisponible, transfert humain et coût tracé |
| Isolation | Vérification qu’aucune route, ressource, sauvegarde ou log ne permet d’accéder à une autre instance |
| Cycle de vie | Provisionnement vierge, migration, restauration et retour à une release compatible |
| Import | Prévisualisation, lignes erronées, doublons, validation et rapport d’import |

---

## 17. Décisions ouvertes, risques et dépendances

| Sujet | Conception actuelle | Décision requise |
| --- | --- | --- |
| Fournisseur d’hébergement | Environnement dédié, Compose pour le premier déploiement | Choisir fournisseur, région, contrat, redondance et responsabilités de support |
| Disponibilité & RPO/RTO | Deux paliers actés (`99,0 %` / `RPO ≤ 24 h` / `RTO ≤ 4 h` Standard ; `99,5 %` / `RPO ≤ 15 min` / `RTO ≤ 1 h` HA) | Sélectionner le palier par contrat d’instance et confirmer l’hébergeur |
| PostgreSQL et Redis | Services isolés par instance | Choisir auto-hébergé (Palier Standard) ou managé (Palier HA) selon l’offre d’instance |
| Fournisseurs IA | Adaptateurs par capacité, aucun fournisseur imposé | Comparer texte, vocal, image, confidentialité, langue, coût et fallback |
| WhatsApp | Cloud API officielle, compte et numéro par entreprise | Valider les accès Meta, templates, versions et quotas au lancement |
| Médias | Stockage objet privé compatible S3 | Choisir fournisseur, région, rétention et coûts |
| Hors-ligne | IndexedDB et opérations métier différées | Confirmer la liste finale des opérations locales et les règles de conflit |
| Stocks | Transactions PostgreSQL et journal de mouvements | Définir les emplacements nécessaires et leur portée V1 |
| Campagnes et exports pilote | Modules configurables, capacités V1 Extended génériques | Confirmer leur calendrier et leur recette contractuelle pilote |
| Code source / licence | Aucun transfert du socle commun | Mettre la proposition commerciale en conformité avec le Charter |

Les dépendances Meta, les capacités vocales et multimodales, les notifications d’arrière-plan Android, les coûts IA et la qualité des fichiers issus d’outils historiques à migrer peuvent affecter la recette d’un déploiement. L’architecture expose ces dépendances et prévoit des états d’échec visibles au lieu de les masquer.

---

## 18. Registre des ADR

Les décisions structurantes sont enregistrées dans des ADR séparés (`docs/adr/`). L’ensemble des 11 ADR ci-dessous est accepté comme base technique de référence pour le V1.

| ADR | Décision | Statut |
| --- | --- | --- |
| [ADR-0001 — Instances dédiées](../adr/ADR-0001-instances-dediees.md) | Base, environnement, secrets et intégrations isolés par entreprise | Accepté (Charter v1.3) |
| [ADR-0002 — Monolithe modulaire](../adr/ADR-0002-monolithe-modulaire.md) | Code métier commun avec modules internes explicites | Accepté (Charter v1.3) |
| [ADR-0003 — Stack TypeScript](../adr/ADR-0003-stack-typescript.md) | Next.js, NestJS, TypeScript et workspace monorepo | Accepté |
| [ADR-0004 — PostgreSQL](../adr/ADR-0004-postgresql.md) | Base relationnelle par instance et source de vérité métier | Accepté |
| [ADR-0005 — Tâches asynchrones](../adr/ADR-0005-redis-bullmq.md) | Redis et BullMQ pour les jobs du V1 | Accepté |
| [ADR-0006 — PWA hors-ligne](../adr/ADR-0006-pwa-hors-ligne.md) | IndexedDB, opérations locales idempotentes, validation finale serveur | Accepté |
| [ADR-0007 — Adaptateurs d’intégration](../adr/ADR-0007-adaptateurs-integrations.md) | Adaptateurs Meta, IA et stockage isolés des règles métier | Accepté |
| [ADR-0008 — Déploiement initial](../adr/ADR-0008-deploiement-compose.md) | Images OCI et Docker Compose pour une instance dédiée | Accepté |
| [ADR-0009 — Journal de stock et réservations](../adr/ADR-0009-journal-stock-et-reservations.md) | Journal append-only, projection de solde et transactions de réservation | Accepté |
| [ADR-0010 — Temps réel SSE](../adr/ADR-0010-temps-reel-sse.md) | Flux Server-Sent Events filtré par RBAC avec rattrapage REST | Accepté |
| [ADR-0011 — Sessions PostgreSQL](../adr/ADR-0011-sessions-postgresql.md) | Table `user_session` révocable immédiatement et continuité PWA hors-ligne | Accepté |

---

## 19. Références

### Documents Tchoply

- [Product Vision & Product Charter v1.3](../product/PRODUCT_VISION_AND_CHARTER.md)
- [Product Documentation Roadmap v1.6](../product/PRODUCT_DOCUMENTATION_ROADMAP.md)
- [PRD v1.4 consolidé](../product/PRD.md)
- [Domain Model & Database Design v0.4 consolidé](./DOMAIN_MODEL_AND_DATABASE_DESIGN.md)
- [Business Rules & Workflow Specifications v0.3 consolidé](../product/BUSINESS_RULES_AND_WORKFLOWS.md)
- [UX/UI Specification v0.3 consolidé](../ux/UX_UI_SPECIFICATION.md)
- [Product Backlog & Implementation Roadmap v1.1 consolidé](../product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md)
- [QA, Security & Deployment Plan v1.0 consolidé](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md)

### Documentation technique officielle

- [WhatsApp Business Platform — Meta for Developers](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/)
- [WhatsApp Cloud API — comparaison Cloud et On-Premises, Meta for Developers](https://developers.facebook.com/docs/whatsapp/cloud-vs-onprem/)
- [Self-hosting Next.js](https://nextjs.org/docs/pages/guides/self-hosting)
- [Queues NestJS](https://docs.nestjs.com/techniques/queues)

Les références officielles précisent les interfaces des fournisseurs et frameworks. Les versions retenues et les contraintes d’exploitation seront vérifiées à l’implémentation.

---

## 20. Historique et statut

| Version | Date | Changements |
| --- | --- | --- |
| 0.1 | 20 décembre 2026 | Première conception candidate alignée sur le Charter, le PRD v1.1 et le cas terrain client pilote. Proposition d’un monolithe modulaire, d’une stack, des flux critiques, des intégrations, de la sécurité et du cycle de vie des instances. |
| 0.2 | 20 décembre 2026 | Généralisation des références terrain, ajout du lien vers le modèle de données et de l’ADR-0009. |
| 0.3 | 21 décembre 2026 | Rétablissement de **Tchoply** (et du monorepo `tchoply/`), anonymisation complète, complétude des contrats API `/api/v1`, arbitrage temps réel SSE (`ADR-0010`) et sessions PostgreSQL (`ADR-0011`), ajout de `docs/ux/` et passage en statut accepté des ADR-0001 à ADR-0011. |
| 0.4 | 26 décembre 2026 | Corrections d’audit : ajout du flux `JOB <--> META` dans le schéma §4, ajout des codes modules `M01`–`M15` en §6, généralisation des mentions Mobile Money (§8.4), intégration des deux paliers de disponibilité et RPO/RTO (§15.1, §17) et alignement des références sur la Roadmap v1.6, le Backlog v1.1 et le Doc 08. |

**Statut : conception consolidée (v0.4) — prête pour validation finale.** Les ADR-0001 à ADR-0011 et les paliers d’exploitation fixent la base technique ; seuls les choix de fournisseurs d’hébergement et d’IA restent à confirmer par instance.
