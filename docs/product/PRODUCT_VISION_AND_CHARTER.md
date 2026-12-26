# TCHOPLY — Product Vision & Product Charter

| Attribut | Valeur |
| :--- | :--- |
| **Nom du produit** | **Tchoply** |
| **Version** | 1.3 |
| **Statut** | Document fondateur — Référence stratégique officielle (Consolidé v1.3) |
| **Niveau documentaire** | Niveau 1 — Vision produit *(ce que Tchoply doit devenir)* |
| **Date d'intégration initiale** | 20 décembre 2026 |
| **Date de mise à jour** | 21 décembre 2026 |
| **Nature** | Plateforme logicielle métier, modulaire et déployable en instance dédiée |
| **Marché initial** | Cameroun et marchés africains francophones |
| **Positionnement** | Gestion commerciale, relation client, automatisation opérationnelle et intelligence artificielle |

> **Rôle de ce document :** Ce document constitue la référence fondatrice officielle de **Tchoply**. Toutes les spécifications produit (PRD, règles métier, UX/UI) et spécifications techniques (architecture, modèle de données, backlog, plan QA/déploiement) doivent s'y conformer. Toute dérogation majeure doit faire l'objet d'une décision formelle documentée.

---

## 1. Présentation générale

### 1.1. Qu'est-ce que Tchoply ?

Tchoply est une plateforme logicielle intégrée destinée aux entreprises qui souhaitent centraliser leurs opérations commerciales, gérer leurs clients, suivre leurs commandes, maîtriser leurs stocks, coordonner leurs équipes et automatiser leur relation client.

La plateforme associe un environnement de gestion centralisé, des outils de communication multicanaux, un moteur d'automatisation et des capacités d'intelligence artificielle.

Elle vise particulièrement les entreprises dont l'activité commerciale repose sur les échanges avec les prospects et les clients, notamment par WhatsApp, Facebook, Instagram et d'autres canaux numériques.

Tchoply ne doit pas être considéré comme un simple CRM, un logiciel de caisse ou un chatbot WhatsApp.

Il s'agit d'un système métier intégré qui relie les interactions commerciales aux opérations réelles de l'entreprise.

### 1.2. Le problème fondamental

Dans de nombreuses PME africaines, les opérations commerciales et administratives sont réparties entre plusieurs outils :

- WhatsApp Business pour les conversations.
- Facebook et Instagram pour l'acquisition.
- Des fichiers Excel pour les clients et les stocks.
- Des logiciels de gestion commerciale ou de caisse.
- Des outils distincts pour les livraisons.
- Des applications de paiement et de transfert d'argent.
- Des outils de diffusion et de relance commerciale.

Cette fragmentation engendre plusieurs difficultés :

1. Dispersion des informations et absence de référentiel unique.
2. Double saisie et erreurs opérationnelles.
3. Perte de prospects faute de suivi commercial structuré.
4. Difficulté à connaître les stocks réellement disponibles.
5. Manque de visibilité sur les commandes et les livraisons.
6. Dépendance à plusieurs plateformes et abonnements.
7. Difficulté à mesurer les performances commerciales.
8. Faible automatisation des tâches répétitives.
9. Difficulté à exploiter efficacement les données clients.
10. Manque de traçabilité et de contrôle sur les opérations.

Tchoply entend résoudre ces problèmes à travers une plateforme cohérente, configurable et maîtrisée par chaque entreprise.

---

## 2. Product Vision

### 2.1. Vision

Devenir une plateforme de référence pour la digitalisation et l'automatisation des opérations commerciales des entreprises africaines, en leur donnant accès à un système intégré, intelligent, accessible et dont elles maîtrisent les données et l'environnement d'exploitation.

### 2.2. Mission

Permettre aux entreprises de gérer leurs ventes, leurs clients, leurs opérations et leurs communications depuis un système unique, tout en réduisant les tâches manuelles et en améliorant leur capacité à convertir les opportunités commerciales en revenus.

### 2.3. Proposition de valeur

**Tchoply connecte les conversations aux opérations de l'entreprise.**

Une demande reçue sur WhatsApp peut devenir un prospect qualifié, puis une commande, une réservation de stock, une livraison et une opération financière traçable.

L'information circule dans un système unique, sans ressaisie inutile.

La plateforme doit permettre à une entreprise de mieux vendre, mieux organiser ses opérations et mieux piloter son activité.

### 2.4. Promesse produit

- Une vision centralisée de l'activité.
- Une meilleure maîtrise des interactions commerciales.
- Une réduction des opérations manuelles.
- Des automatisations contrôlées et traçables.
- Une intelligence artificielle connectée aux données réelles.
- Un environnement logiciel dédié à l'entreprise.
- Une maîtrise des données et une réduction de la dépendance aux plateformes externes.

---

## 3. Positionnement stratégique

### 3.1. Catégorie de produit

Tchoply se positionne à l'intersection de plusieurs catégories :

- CRM et gestion de la relation client.
- Gestion commerciale.
- Gestion des commandes et des stocks.
- Automatisation des processus métier.
- Messagerie professionnelle et centralisation des conversations.
- Marketing conversationnel.
- Intelligence artificielle appliquée aux opérations.
- Gestion opérationnelle des livraisons.

Tchoply ne cherchera pas à reproduire toutes les fonctionnalités de chaque catégorie. Il privilégiera les fonctionnalités qui créent une continuité entre acquisition, conversion, exécution et pilotage.

### 3.2. Cibles prioritaires

#### Segment 1 — Distributeurs et commerçants

Entreprises qui commercialisent des produits physiques, gèrent des stocks et reçoivent des commandes par messagerie.

Exemples :

- Distributeurs d'équipements.
- Grossistes et semi-grossistes.
- Commerces spécialisés.
- Revendeurs de matériel informatique.
- Distributeurs d'équipements solaires.
- Entreprises de vente avec livraison.

#### Segment 2 — Entreprises commerciales à équipes de vente

Entreprises ayant plusieurs commerciaux, des prospects à suivre et des processus de relance.

#### Segment 3 — Entreprises de vente à distance

Entreprises qui vendent principalement via WhatsApp, Facebook, Instagram ou leur site internet.

#### Segment 4 — PME avec opérations terrain

Entreprises ayant besoin de coordonner des livreurs, techniciens, agents commerciaux ou autres collaborateurs mobiles.

Ces segments constituent les marchés prioritaires. L'architecture devra néanmoins permettre une extension progressive à d'autres secteurs.

### 3.3. Utilisateurs types

- **Dirigeant** : supervise l'activité et prend les décisions.
- **Administrateur** : configure la plateforme et les accès.
- **Responsable commercial** : supervise les prospects et les ventes.
- **Commercial** : gère les conversations, prospects et commandes.
- **Gestionnaire de stock** : contrôle les entrées, sorties et réservations.
- **Responsable logistique** : organise les livraisons.
- **Livreur ou agent terrain** : exécute les missions.
- **Comptable ou gestionnaire financier** : suit les encaissements et les dépenses.

Les profils et permissions doivent être configurables selon l'organisation de chaque entreprise.

---

## 4. Principes directeurs du produit

Les principes suivants constituent des contraintes de conception. Ils doivent guider les choix fonctionnels et techniques.

### 4.1. Une source de vérité unique

Chaque entreprise dispose d'un référentiel central pour ses produits, clients, commandes, stocks et opérations.

Les systèmes externes ne doivent pas devenir des sources concurrentes de vérité.

### 4.2. Indépendance et déploiement dédié

Tchoply adopte un modèle de déploiement en instance indépendante par entreprise.

Chaque installation dispose de son propre environnement applicatif, de sa propre base de données, de ses paramètres, de son domaine et de ses comptes d'intégration.

Le code source reste commun et évolutif.

La mutualisation du code ne doit jamais entraîner la mutualisation des données entre clients.

### 4.3. Modularité

Les fonctionnalités doivent être organisées en modules cohérents, avec des responsabilités clairement définies.

Une entreprise doit pouvoir utiliser les modules correspondant à ses besoins sans dépendre de fonctionnalités inutiles.

### 4.4. Configuration avant développement spécifique

Les différences entre entreprises doivent être gérées prioritairement par des paramètres configurables :

- Identité visuelle.
- Coordonnées et informations commerciales.
- Catalogue et catégories.
- Devises et règles tarifaires.
- Zones de livraison.
- Règles de stock.
- Parcours de commande.
- Templates de communication.
- Règles d'automatisation.
- Profils et permissions.

Les développements spécifiques ne doivent pas compromettre le socle commun.

### 4.5. Intelligence artificielle sous contrôle

L'IA doit assister les utilisateurs et automatiser certaines opérations, mais ne doit jamais devenir l'autorité sur les données métier.

Les prix, stocks, calculs, droits, transactions et validations critiques relèvent du backend.

Toute action importante de l'IA doit passer par des fonctions contrôlées, vérifiables et traçables.

### 4.6. Interopérabilité

Les intégrations externes doivent être isolées derrière des interfaces techniques permettant de remplacer ou d'ajouter des fournisseurs.

### 4.7. Fiabilité opérationnelle

La plateforme doit privilégier la cohérence des données, l'idempotence, la traçabilité, la sécurité et la résilience.

Une automatisation qui produit des erreurs métier est pire qu'une opération manuelle.

### 4.8. Expérience utilisateur adaptée au terrain

Les interfaces doivent être simples, rapides, responsives et adaptées aux contraintes de connectivité des marchés ciblés.

Les opérations terrain doivent pouvoir tolérer des interruptions temporaires de réseau lorsque cela est pertinent.

---

## 5. Architecture produit et modèle de déploiement

### 5.1. Modèle retenu

Tchoply est conçu comme un produit logiciel déployable en instances dédiées.

Il ne s'agit pas, dans sa première version, d'un SaaS multi-tenant dans lequel toutes les entreprises partagent une même application et une même infrastructure de données.

Schéma conceptuel :

- Un socle de code Tchoply.
- Plusieurs déploiements indépendants.
- Une base de données par entreprise.
- Un domaine par entreprise.
- Une configuration propre à chaque entreprise.
- Des intégrations externes rattachées à l'environnement de l'entreprise.

### 5.2. Exemple de déploiement

- Entreprise A : `gestion.entreprise-a.com`
- Entreprise B : `app.entreprise-b.com`
- Entreprise C : `erp.entreprise-c.com`

Ces installations utilisent le même produit, mais disposent de données et d'environnements indépendants.

### 5.3. Propriété intellectuelle, modèle de licence et contrôle

Le modèle économique et contractuel de Tchoply doit permettre de déployer le même socle produit chez plusieurs entreprises clientes **sans jamais céder la propriété du socle logiciel commun**.

Il distingue clairement six éléments :

1. **La propriété intellectuelle du socle Tchoply.**
2. **Le droit d'exploitation accordé à chaque entreprise cliente.**
3. **La propriété et la portabilité des données du client.**
4. **La propriété du nom de domaine et des comptes externes.**
5. **Les personnalisations spécifiques.**
6. **Les éventuelles prestations de maintenance et d'évolution.**

Principes directeurs :

- Le socle logiciel générique Tchoply et son code source restent la propriété exclusive de son éditeur, sous réserve des droits applicables aux composants tiers.
- **Le code source du socle Tchoply n'est pas cédé aux entreprises clientes**, y compris dans le cadre d'un déploiement en instance dédiée.
- Le client reçoit un droit d'utilisation (licence d'exploitation dédiée) selon les conditions de son contrat.
- Les données métier et opérationnelles du client restent sous son contrôle intégral et doivent pouvoir être exportées.
- Les comptes Meta, IA, paiement et autres services externes peuvent être détenus directement par le client.
- Les éventuels développements spécifiques strictement isolés hors socle, s'ils devaient donner lieu à des droits particuliers, relèvent d'un accord contractuel distinct qui ne porte en aucun cas cession du socle commun Tchoply.

> **Décision actée — proposition commerciale pilote :** L'option de cession intégrale du code source évoquée dans ce document commercial est définitivement écartée, le code source du socle Tchoply ne pouvant appartenir à un client. Cette clause devra être supprimée avant contractualisation et remplacée par une licence d'exploitation dédiée conforme au présent Charter (à formaliser dans un cadre juridique approprié).

### 5.4. Cycle de vie des instances clientes

Pour exploiter durablement le modèle de déploiement dédié, Tchoply doit être conçu dès l'origine afin qu'un même socle logiciel puisse être installé, configuré, mis à jour et maintenu sur plusieurs environnements clients indépendants.

#### A. Socle commun

- Un code source principal unique.
- Une gestion centralisée des versions.
- Un système de versionnement cohérent.
- Des migrations de base de données versionnées.
- Une documentation technique commune.

#### B. Instances indépendantes

Chaque entreprise cliente dispose de :

- Son propre environnement applicatif.
- Sa propre base de données.
- Ses propres secrets et variables d'environnement.
- Son propre nom de domaine.
- Ses propres intégrations externes.
- Ses propres paramètres métier.
- Ses propres sauvegardes.

#### C. Provisionnement

L'architecture future devra prévoir un processus reproductible permettant de :

1. Préparer un nouvel environnement.
2. Déployer Tchoply.
3. Initialiser la base de données.
4. Configurer l'entreprise.
5. Connecter les services externes.
6. Vérifier le bon fonctionnement de l'installation.

#### D. Mises à jour

Le système doit prévoir une stratégie maîtrisée permettant de :

- Déployer une nouvelle version du socle commun.
- Appliquer les migrations de base de données nécessaires.
- Vérifier la compatibilité avant et après déploiement.
- Effectuer des sauvegardes préalables.
- Prévoir une procédure de rollback.
- Gérer les installations qui ne peuvent pas être mises à jour immédiatement.

#### E. Personnalisations

- Les personnalisations client doivent être gérées prioritairement par configuration.
- Les branches de code spécifiques à chaque client doivent être évitées, car elles complexifient fortement les mises à jour du socle commun.
- Toute exception justifiée doit être explicitement documentée.

> **Précision de périmètre :** Ces principes constituent une exigence architecturale directrice à intégrer dans la conception de Tchoply dès la V1. La construction d'un outil complet d'administration centralisée avancée d'un parc d'instances clientes relève quant à elle de la Phase 2 (voir §7.3).

---

## 6. Piliers fonctionnels

Les domaines suivants constituent le périmètre fonctionnel global de Tchoply.

### 6.1. Administration et gestion des accès

- Gestion des utilisateurs.
- Gestion des rôles et permissions.
- Paramétrage de l'entreprise.
- Journal d'audit.
- Gestion des paramètres généraux.
- Configuration des modules disponibles.

### 6.2. CRM et gestion des prospects

- Centralisation des contacts.
- Fiches clients et prospects.
- Historique des interactions.
- Qualification commerciale.
- Segmentation.
- Pipeline commercial.
- Affectation des prospects.
- Suivi des opportunités.
- Historique des relances.

### 6.3. Gestion commerciale

- Catalogue de produits et services.
- Tarification.
- Promotions.
- Devis et commandes.
- Historique des ventes.
- Gestion des statuts.
- Attribution des commerciaux.
- Suivi des performances.

### 6.4. Gestion des stocks et inventaires

- Stocks par emplacement.
- Entrées et sorties.
- Réservations.
- Déstockage.
- Retours.
- Ajustements.
- Inventaires.
- Alertes de seuil.
- Traçabilité des mouvements.

### 6.5. Messagerie et conversations

- Centralisation des conversations.
- Connexion aux canaux compatibles.
- Gestion des messages entrants et sortants.
- Historique des échanges.
- Affectation des conversations.
- Notes internes.
- Reprise humaine.
- Gestion de la priorité des conversations.

WhatsApp constitue le premier canal d'intégration prioritaire.

### 6.6. Intelligence artificielle

Les capacités d'intelligence artificielle de Tchoply s'organisent autour d'un assistant conversationnel et d'outils d'assistance aux utilisateurs internes, structurés en quatre catégories de traitement distinctes :

#### A. Compréhension textuelle

- Analyse des messages entrants.
- Compréhension de l'intention.
- Qualification des prospects.
- Réponses contextuelles.
- Consultation des données métier.

#### B. Traitement vocal

- Réception des notes vocales.
- Transcription.
- Compréhension du contenu.
- Génération éventuelle d'une réponse vocale si cette capacité est ultérieurement retenue.

#### C. Analyse d'images et de médias

- Réception d'images.
- Identification éventuelle d'informations utiles.
- Analyse des justificatifs ou des produits lorsque le cas d'usage le justifie.
- Vérification des capacités réelles du fournisseur utilisé.

#### D. Exécution d'actions métier

L'IA peut solliciter des fonctions contrôlées du backend :

- Recherche de produits.
- Consultation des stocks.
- Calcul de frais.
- Préparation de commandes.
- Qualification de contacts.
- Préparation et suggestions de relances.
- Transfert vers un opérateur humain.
- Assistance contrôlée aux utilisateurs internes.

**Règle impérative :** L'IA ne doit jamais modifier directement les données critiques sans passer par les contrôles métier du serveur.

L'IA doit être indépendante du fournisseur de modèle autant que raisonnablement possible. Les capacités vocales et multimodales ne doivent pas être considérées comme automatiquement disponibles pour tous les fournisseurs : le PRD devra distinguer explicitement les capacités **obligatoires**, **optionnelles** et **conditionnées par les fournisseurs externes**.

### 6.7. Automatisation et marketing conversationnel

- Déclencheurs événementiels.
- Règles conditionnelles.
- Actions programmées.
- Relances individuelles.
- Notifications automatiques.
- Segmentation des audiences.
- Campagnes ciblées.
- Suivi des envois et des statuts.
- Gestion des désinscriptions.

Les fonctionnalités de diffusion doivent respecter les politiques des plateformes connectées et les consentements requis.

### 6.8. Commandes et opérations

- Création et validation des commandes.
- Réservation des produits.
- Affectation des responsables.
- Suivi des préparations.
- Gestion des annulations et retours.
- Historique des changements.
- Notifications associées.

### 6.9. Livraisons et opérations terrain

- Affectation des missions.
- Application web mobile/PWA.
- Statuts de livraison.
- Preuves de livraison.
- Synchronisation différée.
- Gestion des incidents.
- Suivi des agents terrain.

### 6.10. Finances opérationnelles

- Suivi des encaissements.
- Déclarations de paiement.
- Suivi de caisse.
- Dépenses.
- Rapprochements simples.
- Marges et indicateurs opérationnels.
- Exports et rapports.

L'intégration des fournisseurs de paiement et la comptabilité générale avancée sont des domaines distincts à traiter selon les besoins et les accès disponibles.

### 6.11. Reporting et pilotage

- Tableaux de bord.
- Indicateurs commerciaux.
- Performances des équipes.
- Indicateurs de stock.
- Suivi des commandes.
- Suivi des livraisons.
- Rapports financiers opérationnels.
- Exports.

---

## 7. Périmètre produit : V1 Core, V1 Extended et Phase 2

La première version ne doit pas chercher à implémenter immédiatement toutes les possibilités de Tchoply ni disperser les efforts de réalisation.

Elle doit d'abord démontrer la valeur du produit sur un parcours métier complet et opérationnel (**V1 Core**), avant d'être enrichie par des capacités complémentaires (**V1 Extended**), puis par des extensions structurelles (**Phase 2**).

> **Cadre évolutif :** Cette classification constitue un cadre directeur initial à affiner dans le PRD. Aucune fonctionnalité issue de la vision v1.0 n'est supprimée ; elles sont réorganisées par niveau de priorité. Le PRD devra préciser les **critères de sortie (Definition of Done)** du V1 Core et trancher les chevauchements listés en §7.4.

### 7.1. V1 Core — Fonctionnalités indispensables

Elles doivent permettre de réaliser un parcours métier complet, fiable et opérationnel de bout en bout :

1. Socle applicatif, authentification, administration et gestion des permissions.
2. CRM, base clients et centralisation des contacts.
3. Catalogue et gestion des stocks.
4. Gestion commerciale et gestion des commandes.
5. Intégration WhatsApp Cloud API officielle.
6. Centralisation des conversations et reprise humaine.
7. Assistant IA connecté aux données métier.
8. Automatisations commerciales essentielles.
9. Gestion des livraisons avec interface mobile (PWA).
10. Suivi opérationnel des encaissements (et suivi de caisse essentiel).
11. Reporting essentiel et tableaux de bord opérationnels.

### 7.2. V1 Extended — Fonctionnalités complémentaires

Elles peuvent être développées ou activées après validation du noyau opérationnel V1 Core :

- Analyse avancée des conversations.
- Campagnes ciblées de réactivation.
- Automatisations commerciales plus élaborées (et relances avancées).
- Exports et rapports avancés.
- Fonctionnalités complémentaires de gestion terrain.
- Paramétrages avancés des workflows.

### 7.3. Phase 2 — Extensions futures

Les possibilités suivantes ne doivent pas être considérées comme des obligations de la première version :

- Comptabilité générale complète.
- Gestion avancée des fournisseurs et achats.
- Gestion multi-entrepôts complexe.
- Optimisation algorithmique des tournées.
- Applications mobiles natives.
- Intelligence prédictive avancée.
- Analyse avancée des campagnes publicitaires.
- Connecteurs multiples de paiement.
- Connecteurs ERP avancés et tiers.
- Gestion multi-pays et multi-devises.
- Place de marché (marketplace) d'extensions.
- Administration centralisée avancée des instances clientes.

### 7.4. Chevauchements et arbitrages de frontière à affiner dans le PRD

La réorganisation des 12 priorités initiales en *V1 Core* et *V1 Extended* fait apparaître plusieurs zones de chevauchement que le PRD devra délimiter avec précision :

1. **Automatisations essentielles (V1 Core) vs Automatisations élaborées et campagnes ciblées (V1 Extended) :** préciser quelles notifications événementielles et relances individuelles relèvent du V1 Core, et quel périmètre minimal de campagnes de réactivation est requis pour un pilote client.
2. **Assistant IA connecté aux données métier (V1 Core) vs Capacités vocales, multimodales et analyse avancée des conversations (V1 Extended) :** clarifier dans le PRD le statut (*obligatoire*, *optionnel* ou *conditionné par fournisseur*) de la transcription vocale, de l'analyse d'images et de la détection automatique des prospects à relancer.
3. **Suivi opérationnel des encaissements et reporting essentiel (V1 Core) vs Finances opérationnelles détaillées et exports avancés (V1 Extended) :** trancher la frontière exacte pour le suivi des dépenses, le calcul des marges et les exports Excel/PDF.
4. **Gestion des livraisons mobile (V1 Core) vs Fonctionnalités complémentaires terrain (V1 Extended) :** définir le niveau minimal de mode hors-ligne, de preuves de livraison et de notifications de secours dans le V1 Core.
5. **Exigences de cycle de vie des instances dès la V1 (§5.4) vs Administration centralisée avancée des instances (Phase 2) :** distinguer les mécanismes techniques reproductibles requis dès la V1 (provisionnement, configuration, migrations, mises à jour/rollback) d'un portail avancé de pilotage de parc reporté en Phase 2.

### 7.5. Cas d'usage pilote

Un déploiement pilote constitue un cas d'usage de référence.

Il permet de valider un parcours concret :

`Prospect WhatsApp → Qualification → Consultation catalogue → Commande → Réservation de stock → Préparation → Livraison → Encaissement → Reporting`

Ses particularités ne doivent pas être codées en dur dans le produit.

Les règles métier propres à chaque entreprise doivent être paramétrables. Le PRD doit assurer la cohérence entre le découpage *V1 Core / V1 Extended* de Tchoply et les engagements fonctionnels retenus pour chaque déploiement.

---

## 8. Intégrations externes et dépendances

Tchoply doit pouvoir communiquer avec des services tiers sans perdre la maîtrise de son fonctionnement métier.

### 8.1. WhatsApp

Intégration prioritaire : **WhatsApp Business Platform / Cloud API officielle de Meta**.

Responsabilités de Tchoply :

- Gestion des webhooks.
- Réception et traitement des messages.
- Gestion des conversations.
- Envoi de messages autorisés.
- Gestion des templates.
- Historisation.
- Automatisation.
- Gestion des erreurs et statuts.
- Respect des politiques Meta.

Tchoply ne doit jamais supposer que WhatsApp autorise tous les types d'envoi à tout moment.

### 8.2. Intelligence artificielle — Gouvernance technique et couche d'abstraction

Les fournisseurs de modèles IA doivent être intégrés derrière une **couche d'abstraction technique** permettant de faire évoluer ou remplacer les fournisseurs sans impacter les règles métier.

La gouvernance technique de l'IA doit couvrir :

- Le choix et la configuration du ou des fournisseurs.
- La configuration des modèles disponibles (par type de traitement : texte, vocal, médias).
- Les paramètres de génération et le routage des requêtes.
- Le suivi des consommations et des coûts d'utilisation.
- Les plafonds budgétaires et les limites de consommation.
- La journalisation des interactions et des appels de fonctions métier.
- La gestion des erreurs et des indisponibilités.
- Des mécanismes de fallback (bascule de modèle, mode dégradé ou transfert vers un opérateur humain).
- L'activation ou la désactivation granulaire des capacités IA par instance.
- Les mécanismes de contrôle serveur interdisant toute écriture critique non vérifiée.

Les capacités vocales et multimodales ne doivent pas être présumées disponibles de manière uniforme chez tous les fournisseurs externes. Le PRD qualifiera explicitement quelles capacités IA sont **obligatoires**, **optionnelles** ou **conditionnées par les fournisseurs externes**.

### 8.3. Paiements

Les paiements automatisés dépendront des API et des autorisations disponibles auprès des opérateurs ou agrégateurs.

Les paiements Mobile Money ne doivent pas être considérés comme automatiquement intégrés à WhatsApp.

### 8.4. Autres intégrations

L'architecture pourra accueillir progressivement :

- Facebook et Instagram.
- Sites web.
- Formulaires de génération de prospects.
- Services de paiement.
- Services d'envoi d'e-mails.
- Services de stockage.
- Solutions comptables ou ERP.
- Outils d'analyse.

---

## 9. Modèle économique envisagé

Tchoply doit pouvoir être commercialisé sans imposer obligatoirement un abonnement SaaS mutualisé.

Modèle privilégié :

1. Frais d'installation et de déploiement.
2. Licence d'utilisation ou droit d'exploitation.
3. Personnalisation et configuration.
4. Maintenance et assistance.
5. Évolutions fonctionnelles sur devis.
6. Services d'intégration et de migration.

Les coûts d'infrastructure, d'API WhatsApp, d'intelligence artificielle et des autres fournisseurs externes doivent être clairement distingués des frais de licence et de développement.

Une offre d'hébergement et de maintenance récurrente pourra être proposée, mais elle ne doit pas être confondue avec une obligation d'abonnement au produit.

---

## 10. Objectifs et indicateurs de réussite

La réussite de Tchoply doit être évaluée selon deux niveaux.

### 10.1. Valeur métier chez les entreprises clientes

- Réduction du temps consacré aux tâches manuelles.
- Réduction des erreurs de stock et de commande.
- Amélioration du taux de conversion.
- Réduction du nombre de prospects oubliés.
- Amélioration du délai de réponse.
- Amélioration de la visibilité sur les livraisons.
- Meilleure traçabilité des encaissements.
- Amélioration de la productivité des équipes.

### 10.2. Qualité du produit

- Disponibilité et stabilité.
- Intégrité des données.
- Absence de fuite entre environnements clients.
- Fiabilité des automatisations.
- Taux de réussite des synchronisations.
- Temps de réponse des interfaces.
- Capacité de restauration des sauvegardes.
- Facilité de déploiement d'une nouvelle instance.
- Facilité de mise à jour du socle commun.
- Coût d'exploitation maîtrisé.

Les objectifs quantitatifs précis seront définis dans les documents de spécifications et de recette.

---

## 11. Contraintes et risques structurants

### 11.1. Dépendance à Meta

Les fonctionnalités WhatsApp dépendent des API, politiques, validations, quotas et conditions commerciales de Meta.

Le produit doit intégrer ces contraintes dans ses workflows.

### 11.2. Coût de l'intelligence artificielle

Les appels IA, la transcription et le traitement des médias génèrent des coûts variables.

Le système doit proposer des mécanismes de limitation, de suivi et de contrôle des consommations.

### 11.3. Cohérence des données

Les commandes, stocks, paiements et livraisons sont des objets métier critiques.

Ils doivent être gérés par des transactions et des contrôles côté serveur.

### 11.4. Connectivité

Les interfaces terrain doivent prendre en compte les interruptions réseau et la synchronisation différée.

### 11.5. Sécurité

Chaque instance doit bénéficier de contrôles d'accès, de protections des données, de sauvegardes, de journalisation et d'une stratégie de mise à jour sécurisée.

### 11.6. Maintenabilité

Le produit doit être conçu pour être développé et maintenu dans la durée par une équipe réduite, sans complexité architecturale inutile.

---

## 12. Principes d'architecture à respecter

Ces principes orientent le futur document d'architecture technique sans figer prématurément tous les choix d'implémentation.

- Architecture modulaire.
- Backend responsable des règles métier.
- Base de données relationnelle centrale par instance.
- API documentées.
- Séparation des responsabilités.
- Traitements asynchrones pour les opérations longues.
- Gestion des événements et webhooks.
- Idempotence des opérations critiques.
- Journalisation des actions.
- Gestion sécurisée des secrets.
- Sauvegardes externalisées.
- Tests automatisés.
- Déploiement, provisionnement et mise à jour reproductibles des instances (avec rollback).
- Configuration privilégiée par rapport aux branches de code spécifiques client.
- Versionnement des migrations de base de données.
- Documentation technique maintenue.

Le produit doit privilégier un **monolithe modulaire** dans sa première phase, sauf justification technique démontrant la nécessité d'une architecture distribuée.

---

## 13. Hors périmètre de la vision initiale

Tchoply n'a pas vocation, à court terme, à devenir :

- Une marketplace généraliste.
- Un réseau social.
- Un outil de comptabilité réglementaire complet.
- Un système bancaire ou un établissement de paiement.
- Un concurrent direct de tous les ERP internationaux.
- Une plateforme de développement no-code.
- Une solution nécessitant obligatoirement un abonnement mutualisé.
- Un système reposant entièrement sur les décisions autonomes d'une IA.

---

## 14. Principes de gouvernance produit

Le développement doit suivre les règles suivantes :

1. Toute fonctionnalité doit répondre à un besoin métier identifié.
2. Les besoins spécifiques d'un client ne doivent pas automatiquement devenir des règles globales.
3. Les fonctionnalités configurables sont préférées aux personnalisations permanentes.
4. Les règles métier critiques doivent être documentées avant leur implémentation.
5. Les changements d'architecture doivent être justifiés et documentés.
6. Les migrations de données doivent être contrôlées.
7. Chaque module doit disposer de tests adaptés.
8. Les critères de recette doivent être définis avant la livraison.
9. La documentation doit évoluer avec le code.
10. Les décisions structurantes doivent être consignées dans des Architecture Decision Records (ADR).

---

## 15. Orientation stratégique finale

Tchoply ambitionne de fournir aux entreprises un système opérationnel qu'elles peuvent véritablement maîtriser.

Sa différenciation ne repose pas uniquement sur l'intégration de l'intelligence artificielle ou de WhatsApp.

Elle repose sur la continuité entre les conversations, les ventes, les stocks, les opérations et les données de pilotage.

L'objectif est de construire un produit suffisamment générique pour être déployé auprès de plusieurs entreprises, suffisamment modulaire pour s'adapter à leurs organisations et suffisamment robuste pour gérer leurs opérations quotidiennes.

**Tchoply : les conversations deviennent des opérations, et les opérations deviennent des données exploitables.**

---

## Historique des versions

| Version | Date | Changements |
| :---: | :--- | :--- |
| **1.0** | 20 décembre 2026 | Création et intégration du document fondateur initial de Tchoply (vision, modèle d'instance dédiée, piliers fonctionnels, principes d'architecture et gouvernance). |
| **1.1** | 20 décembre 2026 | Consolidation stratégique intégrant quatre amendements : (1) clarification du périmètre en *V1 Core*, *V1 Extended* et *Phase 2* avec identification des chevauchements ; (2) formalisation du cycle de vie des instances clientes (socle commun, indépendance, provisionnement, mises à jour/rollback, personnalisations) ; (3) structuration des capacités IA en quatre catégories (texte, vocal, images/médias, actions métier contrôlées) et gouvernance technique associée ; (4) affirmation de la propriété exclusive de l'éditeur sur le code source du socle Tchoply et clarification du modèle de licence. |
| **1.2** | 20 décembre 2026 | Références au déploiement pilote rendues génériques afin de séparer la plateforme réutilisable de chaque entreprise cliente. |
| **1.3** | 21 décembre 2026 | Rétablissement définitif de la dénomination officielle **Tchoply** (correction d'un renommage erroné en v1.2) et confirmation de l'anonymisation complète du référentiel produit. |

---

**Statut du document :** Référence fondatrice du produit (version 1.3).  
**Documents spécialisés :** Leurs statuts et dépendances figurent dans la [Product Documentation Roadmap](./PRODUCT_DOCUMENTATION_ROADMAP.md).
