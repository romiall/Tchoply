# TCHOPLY — 06. Expérience utilisateur

| Attribut | Valeur |
| --- | --- |
| **Produit** | Tchoply |
| **Document** | 06 — UX/UI Specification |
| **Version** | 0.3 |
| **Statut** | Spécification consolidée — prête pour validation finale |
| **Date** | 26 décembre 2026 |
| **Niveau documentaire** | Niveau 2 — Expérience et interfaces |
| **PRD** | [PRD v1.4 consolidé](../product/PRD.md) |
| **Comportements métier** | [Business Rules & Workflow Specifications v0.3 consolidé](../product/BUSINESS_RULES_AND_WORKFLOWS.md) |
| **Modèle de données** | [Domain Model & Database Design v0.4 consolidé](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md) |
| **Architecture** | [Architecture & Technical Design Document v0.4 consolidé](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md) |
| **Vision produit** | [Product Vision & Product Charter v1.3](../product/PRODUCT_VISION_AND_CHARTER.md) |

---

## 1. Objectif et portée

Tchoply doit permettre à une équipe de passer d’une conversation à une action commerciale puis à son exécution terrain sans perdre le contexte ni confondre une action en attente avec une action confirmée. Cette spécification décrit l’arborescence, la navigation, les écrans, les composants, les tableaux de bord, l’espace Discussions, la PWA livreur et les règles communes du design system.

Elle s’adresse au design, au développement front-end, au produit et à la recette. Les écrans respectent les rôles et permissions du PRD; ils ne remplacent jamais les contrôles serveur. Les textes, états, frais, devises, catégories, rôles, preuves et fonctions activées restent propres à la configuration de chaque instance.

### 1.1. Sources de conception

- Le [PRD](../product/PRD.md) fixe les rôles, modules, priorités, parcours et exigences d’expérience.
- Les [Business Rules & Workflow Specifications](../product/BUSINESS_RULES_AND_WORKFLOWS.md) fixent les préconditions, transitions, erreurs, conflits et états de validation.
- Le [Domain Model](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md) fixe les données métier affichables et leur source de vérité.
- L’[Architecture](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md) fixe le back-office responsive, la PWA, les limites offline et les interfaces serveur.

---

## 2. Principes d’expérience

1. **Montrer l’action suivante.** Chaque écran met en évidence son action principale sans masquer les contrôles secondaires nécessaires.
2. **Rendre les états explicites.** Les statuts distinguent brouillon, en attente, confirmé, en erreur et en conflit. Une action locale ou envoyée n’est jamais présentée comme confirmée avant la réponse serveur.
3. **Préserver le contexte.** Dans Discussions, l’opérateur voit les messages, la fiche contact, l’opportunité et les commandes pertinentes dans une même vue.
4. **Donner la priorité humaine.** L’état IA est visible et la prise en main humaine est directe. Le système indique les réponses en cours ou bloquées.
5. **Limiter les erreurs irréversibles.** Les actions qui changent le stock, une commande, un paiement ou une remise montrent leurs effets et demandent une confirmation lorsque nécessaire.
6. **Adapter l’interface au rôle.** Les menus et commandes s’adaptent aux droits. Les API vérifient les droits même lorsque l’interface masque un élément.
7. **Servir les usages terrain.** Les zones tactiles, contrastes, contenus essentiels et retours d’action restent lisibles sur un téléphone et en connectivité faible.
8. **Garder une identité multi-instance.** Le logo et l’accent de marque peuvent varier par instance; les conventions de statut, d’erreur et de confirmation restent cohérentes dans le produit.

---

## 3. Architecture de l’information

### 3.1. Arborescence du back-office

```text
Tchoply
├── Tableau de bord
├── Discussions
│   ├── Toutes les conversations accessibles
│   ├── À traiter / non lues
│   ├── Affectées à moi
│   ├── En attente
│   └── En reprise humaine
├── Commercial
│   ├── Contacts
│   ├── Pipeline
│   ├── Relances
│   └── Historique d’activité
├── Catalogue
│   ├── Produits et variantes
│   ├── Prix et promotions (si autorisés)
│   └── Catégories
├── Stocks
│   ├── Disponibilités
│   ├── Mouvements
│   ├── Alertes
│   └── Inventaires
├── Commandes
│   ├── Toutes les commandes accessibles
│   ├── À préparer
│   ├── À livrer
│   ├── Brouillons
│   └── Retours
├── Livraisons
│   ├── Missions
│   ├── Affectations
│   ├── Incidents / reports
│   └── Preuves
├── Finances
│   ├── Encaissements déclarés
│   ├── Paiements à vérifier
│   ├── Remises de caisse
│   ├── Écarts
│   └── Dépenses (si activées)
├── Automatisations
│   ├── Notifications et règles
│   ├── Relances individuelles
│   └── Campagnes (si activées)
├── Rapports
├── Imports et exports
│   ├── Imports CSV/Excel
│   ├── Rapports d’import
│   └── Exports et portabilité
└── Administration
    ├── Utilisateurs et rôles
    ├── Paramètres d’entreprise
    ├── Canaux et templates
    ├── IA, consignes et plafonds
    ├── Preuves et statuts
    └── Audit et sécurité
```

Les catégories absentes de l’offre ou désactivées dans une instance ne sont pas affichées comme des rubriques utilisables. Un utilisateur sans droit de consultation ne voit pas les données correspondantes dans les résultats de recherche, les tableaux de bord ou les exportations.

### 3.2. Navigation par contexte

Le shell du back-office comprend :

- **Barre supérieure :** logo/nom de l’entreprise, recherche globale autorisée, état des notifications et menu de compte.
- **Navigation latérale desktop :** modules accessibles, libellés français, icône simple et indication limitée des éléments nécessitant une action.
- **Titre de page :** nom du module, fil d’Ariane lorsqu’il aide à retrouver le contexte, commande principale et commandes secondaires.
- **Contenu :** liste, tableau, détail ou formulaire correspondant à la tâche; les filtres actifs et la portée du résultat sont visibles.
- **Panneau latéral contextuel :** uniquement lorsqu’il permet de garder un parent ouvert, par exemple le détail d’une conversation ou d’une commande.

Sur petit écran, la navigation latérale devient un menu accessible depuis la barre supérieure. Une barre inférieure donne accès aux destinations fréquentes définies par le profil de rôle; le reste des modules reste dans le menu. Les libellés restent visibles, pas seulement les icônes.

### 3.3. Navigation de la PWA livreur

La PWA terrain a un shell plus court, distinct du back-office :

```text
PWA livreur
├── Mes missions
│   ├── Aujourd’hui
│   ├── À venir
│   └── Terminées
├── Ma caisse / Remises
│   ├── Encaissements déclarés
│   └── Soumettre une remise
├── Synchronisation
│   ├── En attente
│   ├── Conflits
│   └── Échecs à reprendre
└── Compte
```

Le livreur n’accède pas à la navigation CRM, catalogue complet, administration ou rapports financiers globaux. Il voit uniquement les missions qui lui sont affectées, ses propres encaissements déclarés à remettre et sa file de synchronisation. Les destinations principales sont accessibles sans devoir ouvrir le menu système du téléphone.

### 3.4. Routes fonctionnelles proposées

| Zone | Route indicative | Accès |
| --- | --- | --- |
| Tableau de bord | `/dashboard` | Selon rôle |
| Discussions | `/discussions` et `/discussions/:id` | Commercial et rôles autorisés *(flux temps réel SSE)* |
| Contacts / pipeline | `/commercial/contacts`, `/commercial/pipeline` | Permissions CRM |
| Catalogue / stocks | `/catalogue`, `/stocks` | Permissions catalogue/stock |
| Commandes / retours | `/commandes`, `/commandes/:id`, `/commandes/retours` | Permissions commande / retour |
| Missions back-office | `/livraisons/missions`, `/livraisons/missions/:id` | Logistique et suivi autorisé |
| Finances | `/finances/encaissements`, `/finances/remises`, `/finances/ecarts` | Permissions financières |
| Automatisations | `/automatisations` | Selon modules et rôle |
| Rapports | `/rapports` | Permissions reporting / direction / finances |
| Imports et portabilité | `/imports-exports` | Administration ou permissions import/export |
| Administration | `/administration/*` | Administrateur ou permissions ciblées |
| PWA livreur | `/terrain/missions`, `/terrain/remises`, `/terrain/synchronisation` | Livreur authentifié |

Ces routes sont des repères de conception. Les URL finales et le routage sont à figer dans l’implémentation.

---

## 4. Tableau de bord et synthèse

### 4.1. Tableau de bord dirigeant

Le tableau de bord présente des informations vérifiables, datées et filtrables par période ou périmètre autorisé. Les tuiles proposées sont :

| Tuile | Définition visible | Action de détail |
| --- | --- | --- |
| Commandes | Volume par statut et période | Ouvrir la liste filtrée |
| Ventes confirmées | Total des commandes confirmées, période affichée | Voir les commandes et totaux |
| Encaissements vérifiés | Paiements vérifiés uniquement, séparés des déclarations | Ouvrir les paiements |
| À remettre par les agents | Encaissements déclarés/vérifiés non encore rapprochés selon la règle active | Ouvrir les remises de caisse |
| Alertes stock | Références sous le seuil ou indisponibles | Ouvrir le stock filtré |
| Livraisons | Missions en cours, en échec ou à traiter | Ouvrir les missions |
| Pipeline commercial | Opportunités accessibles par étape | Ouvrir le pipeline |
| À traiter | Conversations non lues, conflits offline et validations en attente selon droits | Ouvrir la file correspondante |

Chaque indicateur affiche sa période, son heure de mise à jour et sa règle de calcul accessible depuis un détail ou une aide courte. Les paiements déclarés, paiements vérifiés, remises et chiffre d’affaires ne sont jamais présentés comme un même montant.

### 4.2. Variantes de tableau de bord par rôle

- **Commercial :** conversations à traiter, prospects affectés, relances prévues, brouillons à confirmer et commandes récentes de son périmètre.
- **Gestionnaire de stock :** réservations à préparer, alertes, mouvements récents et inventaires en attente.
- **Responsable logistique :** missions non affectées, missions actives, retards selon les règles d’instance, incidents et synchronisations à examiner.
- **Livreur :** l’écran d’accueil est la liste de missions, pas un tableau financier global.
- **Comptable :** encaissements déclarés à vérifier, remises à contrôler, écarts ouverts et paiements validés.
- **Administrateur :** état des intégrations, utilisateurs et tâches en erreur accessibles, sans exposer de secrets.

Un écran vide explique l’absence de données et propose l’action permise la plus utile. Un chargement n’affiche pas de zéros provisoires comme s’ils étaient des valeurs confirmées.

---

## 5. Spécifications des écrans clés

### 5.1. Connexion et première configuration

| Élément | Spécification |
| --- | --- |
| Objectif | Ouvrir la session dans l’instance d’entreprise dédiée et démarrer une configuration administrateur autorisée |
| Contenu | Identité visuelle de l’instance, champs identifiant et mot de passe, aide de connexion, erreurs accessibles |
| États | Prêt, saisie invalide, authentification en cours, compte désactivé/verrouillé, service indisponible |
| Règles | Ne pas révéler si un identifiant existe; ne jamais afficher un secret; la première configuration ne contourne pas le RBAC |

L’écran de connexion ne présente pas un sélecteur de clients mutualisé. Le domaine ou l’URL identifie l’instance. Le parcours de première configuration est réservé au provisionnement autorisé et ne crée pas de compte administrateur depuis une page publique sans contrôle.

### 5.2. Discussions — boîte de réception

Sur grand écran, la vue comprend trois zones redimensionnables :

1. **File de conversations :** recherche, filtres et lignes avec contact, aperçu du dernier message, heure, priorité, statut et affectation.
2. **Fil actif :** messages chronologiques, médias, états de livraison, date/heure, notes internes visuellement distinctes et commandes de réponse.
3. **Contexte contact :** identité et source, affectation, opportunité, commandes pertinentes, informations métier autorisées et historique utile.

Sur téléphone, la liste et le fil sont des vues successives. Le contexte contact s’ouvre dans un panneau/drawer; il ne réduit pas le composeur au point de le rendre inutilisable.

#### Commandes de la boîte de réception

| Commande | Résultat |
| --- | --- |
| Filtrer par non lue, état, équipe, affectation ou priorité | Actualise la file; les filtres actifs restent visibles et peuvent être effacés |
| Ouvrir une conversation | Affiche les messages, le contrôle IA/humain et le contexte autorisé |
| Affecter / réaffecter | Choisit un utilisateur ou une équipe admissible et conserve l’historique |
| Prendre la main | Met l’IA en pause immédiatement, invalide les réponses en cours et marque l’opérateur responsable |
| Ajouter une note | Insère un bloc interne non transmissible, distingué du message client par libellé, icône et couleur |
| Réactiver l’IA | Demande une action explicite, vérifie les droits puis affiche le mode actif |
| Résoudre / mettre en attente | Change le cycle de conversation; ne réactive pas l’IA implicitement |

#### Fil et composeur

- Les bulles distinguent client, réponse Tchoply, opérateur et note interne; auteur et heure restent consultables.
- Les médias affichent type, aperçu si disponible, état de chargement et action ouvrir/télécharger selon permissions. Pour les **notes vocales**, la bulle intègre un lecteur audio, affiche la **transcription IA** lorsqu’elle est activée et disponible, ou un indicateur explicite de **fallback vocal** (avec accès direct à la prise en charge humaine) si la transcription est désactivée ou en échec.
- Le panneau de contexte contact propose une action directe **« Préparer une commande »** (selon permissions) qui ouvre l’éditeur de brouillon pré-rattaché au contact et à la conversation courante sans perdre le fil.
- Un indicateur discret signale l’état du **flux temps réel SSE** (`ADR-0010`) et déclenche un rattrapage visible en cas de coupure temporaire.
- Un message en cours, envoyé, livré, lu ou en erreur reprend les statuts du fournisseur lorsqu’ils existent. Le libellé clarifie le degré de certitude.
- Le composeur propose texte et médias autorisés; l’envoi montre le destinataire et l’identité active. Un échec conserve le texte saisi et indique la cause.
- La commande d’envoi est désactivée si aucun destinataire, aucun droit ou aucune voie d’envoi admissible n’est disponible.
- Pour un template, l’interface indique nom, langue, catégorie, variables à remplir et statut d’approbation; un contenu non approuvé ne peut pas être envoyé.
- Une réponse IA suggérée est marquée comme suggestion. L’opérateur peut la modifier ou la rejeter; une action qui écrit en base demande la validation prévue par les règles métier.

#### États à représenter

`non lue`, `nouvelle`, `ouverte`, `en attente`, `résolue`, `fermée`; modes `IA active`, `prise en charge humaine`, `IA en pause`; priorité et erreur fournisseur. Le cycle et le mode ne doivent pas être fusionnés dans un seul badge ambigu.

### 5.3. Contacts et pipeline

- **Liste contacts :** nom/téléphone selon permission, type ou étape, source, responsable, dernière activité et filtres sauvegardables si la fonction est activée.
- **Fiche contact :** coordonnées, consentement/opt-out, opportunité, conversations, commandes, historique des changements et notes autorisées.
- **Pipeline :** colonnes correspondant aux étapes configurées; chaque carte montre contact, valeur si autorisée, propriétaire, prochaine action et date de dernière activité.
- Le glisser-déposer d’une carte n’est pas obligatoire. Toute transition de pipeline affiche l’étape cible et demande un motif si la règle l’impose.
- Les contacts proches ou doublons s’ouvrent dans un flux de rapprochement. Une fusion montre les données conservées et l’historique transféré avant confirmation.

### 5.4. Catalogue et stocks

- **Catalogue :** recherche par nom/référence, catégorie, statut actif/archivé, prix accessible et disponibilité indicative.
- **Détail produit :** description, médias, variantes, prix applicables et emplacements autorisés; les coûts ne sont visibles qu’aux rôles habilités.
- **Stock :** vues séparées pour physique, réservé et disponible; le tableau détaille emplacement, seuil, unité, date et mouvement associé.
- Les filtres et unités restent affichés; les valeurs de stock insuffisamment récentes sont marquées « mise à jour en cours » ou « date de consultation ».
- Une entrée, sortie, perte, correction ou inventaire utilise un formulaire avec quantité, emplacement, motif obligatoire et récapitulatif des effets. Une action de correction ne ressemble jamais à une simple édition de champ.
- Les écrans peuvent montrer le stock disponible, mais indiquent que seule la confirmation serveur réserve réellement les unités.

### 5.5. Commandes

La liste propose recherche par numéro/contact, statut, période, responsable, état de paiement et livraison selon les droits. Les colonnes sont configurables en ordre limité et se replient en cartes sur téléphone.

Le détail est organisé en sections :

- **Résumé :** numéro, statut, contact, propriétaire, dates et prochaine action autorisée.
- **Articles et prix :** variantes, quantités, prix snapshot, remises, frais et totaux; les valeurs de coût sont cachées aux rôles non autorisés.
- **Stock :** emplacement, quantité réservée, dérogation et historique lié.
- **Livraison :** missions, affectations, statuts, preuves et incidents.
- **Paiements :** sommes déclarées, vérifiées et restant dû dans des zones séparées.
- **Historique :** auteur et date de chaque transition ou modification importante.

L’éditeur de commande distingue clairement **Brouillon** de **Récapitulatif client**. Avant confirmation, il affiche les lignes, montants, frais, coordonnées et révision du récapitulatif. Une confirmation serveur en cours bloque un double clic et affiche la vérification. En cas d’indisponibilité, les champs restent récupérables; la commande n’est pas marquée confirmée.

### 5.6. Livraisons back-office

Le responsable logistique voit une liste ou un tableau groupé par état (à affecter, affectée, en cours, incident/report, terminée). Les filtres couvrent période, livreur, zone, statut et commande. Une carte mission affiche l’adresse utile, le créneau si configuré, le contact, les quantités, preuves requises et état de synchronisation connu.

Le détail d’une mission montre son affectation et historique, les transitions possibles, preuves reçues, déclarations d’encaissement et incidents. L’action **Réaffecter** demande un motif quand la politique le requiert. Les missions terrain reçues hors-ligne apparaissent comme déclarations en attente, jamais comme une livraison confirmée.

### 5.7. PWA livreur — missions terrain

La PWA est conçue pour l’usage au téléphone, avec une action principale par écran, commandes tactiles larges et informations de visite compactes.

#### Liste des missions

Chaque carte montre : état métier, heure ou ordre si configuré, nom du client, secteur/adresse courte, référence commande, quantité ou colis et indicateur d’action ou de synchronisation. Le téléphone et les détails client ne sont accessibles que pour les missions autorisées. Les vues « Aujourd’hui », « À venir » et « Terminées » n’impliquent aucune donnée financière globale.

#### Détail de mission

1. **Client et destination :** nom, adresse, accès utile, action appeler si autorisée, et informations minimales nécessaires.
2. **Commande :** référence, colis/lignes à remettre et consignes; prix/coût non nécessaires masqués.
3. **Preuves demandées :** checklist explicite avec état manquant, capturé localement ou reçu par Tchoply.
4. **Action de statut :** bouton principal correspondant à la transition autorisée; les autres transitions apparaissent dans une action secondaire.
5. **Encaissement :** montant et mode de paiement configuré; libellé « Déclarer un encaissement », pas « Valider le paiement ».
6. **Incident/report :** motif choisi dans la liste d’instance, quantité affectée si utile, commentaire et prochaine étape proposée.

Avant une livraison définitive, le livreur voit le récapitulatif des quantités, preuves et éventuel montant déclaré. Si le réseau est absent, la commande devient **À synchroniser** avec heure locale; une explication rappelle que le serveur doit confirmer l’état final.

#### Synchronisation et résolution

Un indicateur permanent distingue :

| État visible | Sens | Action possible |
| --- | --- | --- |
| Synchronisé | Le serveur a confirmé l’opération | Consulter le résultat |
| En attente | Saisie locale conservée, serveur pas encore confirmé | Réessayer la synchronisation |
| Échec temporaire | Le serveur ou le réseau n’a pas confirmé | Réessayer avec le même identifiant |
| Conflit | La mission ou sa révision a changé | Lire la cause et contacter le responsable ou soumettre une mise à jour compatible |

Une opération en conflit ne propose pas de bouton « forcer » générique. Les données saisies et preuves locales restent consultables jusqu’à résolution; une suppression explicite demande une confirmation et respecte la rétention configurée.

#### Déclaration de remise de caisse depuis la PWA (`FR-FIN-006`)

L’onglet **Ma caisse / Remises** permet au livreur de consulter ses encaissements déclarés non encore remis, de voir le total attendu calculé par le serveur par méthode (non éditable silencieusement), puis de soumettre une déclaration de remise (montant remis, bénéficiaire, date, commentaire). L’écran indique clairement que la remise reste en état **`soumise`** jusqu’à vérification par un responsable distinct ; le livreur ne dispose jamais du bouton de validation finale.

#### Continuité de session hors-ligne (`ADR-0011`)

Si la session expire pendant une tournée hors-ligne, la PWA conserve la file locale IndexedDB et affiche une invite de reconnexion sur le même compte avant de reprendre la synchronisation avec les mêmes UUID. Si le compte a été explicitement révoqué, l’interface affiche une alerte bloquante et indique de contacter le responsable logistique.

### 5.8. Finances et remises

Les écrans financiers séparent visuellement : montant dû, paiement déclaré (`declared`), paiement vérifié (`verified`), montant à remettre, remise soumise (`submitted`), remise validée (`validated`), remise validée avec écart (`validated_with_discrepancy`) et écart ouvert/résolu (`cash_discrepancy`). Les totaux sont filtrables et expliquent les statuts inclus.

La liste des remises affiche déclarant, période, méthodes, total attendu, total déclaré, différence, statut et validateur. Le détail présente les encaissements affectés, l’historique et les motifs. Un validateur voit une comparaison côte à côte; il valide ou enregistre un écart sans modifier le paiement source.

Un utilisateur sans droit financier ne voit pas de montants dans le tableau de bord, les détails mission, les notifications ou les exports.

### 5.9. Automatisations et relances

L’écran de règle présente déclencheur, conditions, action, canal, audience individuelle ou groupée, statut actif/pause et dernière exécution. Chaque execution affiche son résultat : envoyé, ignoré avec raison, échec temporaire ou échec définitif.

Pour une relance individuelle, l’utilisateur voit le contact, le déclencheur, le message/template, l’échéance et le consentement connu. Pour une campagne, l’interface ajoute les critères d’audience, le volume estimé, template, cadence, résumé des exclusions et une action d’approbation clairement distincte de « Enregistrer le brouillon ».

Après approbation, une modification de l’audience ou du message demande une nouvelle validation. Le tableau de campagne différencie les statuts fournisseur et n’affiche pas « livré » lorsqu’il ne possède qu’un accusé de mise en file.

### 5.10. Administration et paramètres d’instance

Les paramètres sont organisés par tâche : identité et locale, utilisateurs/permissions, numérotation, catalogue, stock, livraison, paiements, WhatsApp, IA, automatisations et médias. Les champs donnent un exemple neutre, une unité et un aperçu de l’effet lorsque celui-ci est important.

Les secrets d’intégration ne sont jamais réaffichés en clair. La page montre connecté/non connecté, date du dernier contrôle, capacité disponible et lien vers la configuration protégée. Les actions de désactivation ou de rotation expliquent les effets attendus.

La vue dédiée **IA, consignes et plafonds** expose :
- l’activation ou la désactivation granulaire par capacité (`texte`, `vocal`, `images/médias`, `actions métier`, `assistance interne`) ;
- la sélection du fournisseur/modèle primaire et de fallback par catégorie (sans exposer les clés API) ;
- l’éditeur versionné des consignes métier, du ton, de la FAQ et des conditions de transfert humain (`ai_prompt_profile`) ;
- le tableau de suivi de consommation par catégorie avec jauges de plafond budgétaire, seuils d’alerte et état de dégradation active si un plafond est atteint.

### 5.11. Rapports et exports analytiques

L’écran **Rapports** (`/rapports`) présente les vues analytiques accessibles selon le rôle (activité commerciale, performance équipe, stocks, livraisons, finances opérationnelles et consommation IA), avec filtres de période, emplacement, commercial ou livreur. Chaque rapport précise sa date de calcul, les statuts pris en compte et le périmètre de données appliqué. Lorsque les exports avancés (V1 Extended, `FR-REP-005`/`FR-IMP-007`) sont activés et autorisés, l’utilisateur déclenche un export asynchrone (`export_job`), suit sa progression et télécharge le fichier via un lien sécurisé temporaire.

### 5.12. Imports de données et portabilité (`FR-IMP-001` à `FR-IMP-006`)

L’espace **Imports et exports** (`/imports-exports`) formalise deux parcours distincts :
1. **Import guidé en 5 étapes :** choix du type de données (contacts, catalogue, stocks initiaux) → téléversement du fichier CSV/Excel → mapping des colonnes vers les champs Tchoply → **prévisualisation** avec compteur de lignes valides, doublons détectés et erreurs bloquantes ligne par ligne → confirmation et **rapport d’import** consultable et téléchargeable (lignes intégrées et rejetées).
2. **Export de portabilité :** réservé aux rôles habilités, il permet de lancer un export structuré complet des données métier de l’instance et du manifeste des médias autorisés, avec suivi d’état asynchrone et traçabilité dans le journal d’audit.

---

## 6. Composants communs

| Composant | Contrat d’usage |
| --- | --- |
| `AppShell` | Contexte instance, barre supérieure, navigation permise, contenu et zone d’annonces accessibles |
| `PageHeader` | Titre, fil d’Ariane optionnel, description courte, commande principale |
| `DataTable` | En-têtes explicites, tri et sélection accessibles, pagination, version mobile en cartes; aucune information ne dépend seulement du survol |
| `FilterBar` | Recherche, filtres, filtres actifs, effacement et état vide |
| `StatusBadge` | Libellé lisible et icône/forme; couleur non utilisée seule |
| `MoneyValue` | Montant, devise et état (déclaré/vérifié/écart) présentés sans mélange |
| `PermissionGate` | Retire ou désactive l’action selon rôle et fournit une raison sans exposer de données interdites |
| `ConfirmDialog` | Action, objet, conséquences, annulation et confirmation clairement nommée |
| `ReasonField` | Motif obligatoire lorsqu’une transition ou correction l’exige |
| `ActivityTimeline` | Événements ordonnés, auteur/source, date et lien vers l’objet concerné |
| `MessageBubble` | Auteur, message/média, heure, statut d’envoi, contenu interne distinct |
| `ConversationComposer` | Message texte/média/template, destinataire, droit et fenêtre de service |
| `AIControl` | Mode IA/humain/pausé, action de reprise, indication des tâches annulées ou bloquées |
| `SyncIndicator` | Synchronisé, en attente, échec, conflit, heure et action de reprise |
| `ProofCapture` | Types de preuve exigés, capture, aperçu, permission d’accès et état de synchronisation |
| `EmptyState` | Cause compréhensible, action principale autorisée ou explication d’absence d’accès |
| `Toast` / `InlineAlert` | Confirmation concise pour résultat simple; alerte persistante pour erreur, conflit ou validation requise |

Les composants partagent les mêmes libellés d’état et règles clavier. Un toast ne remplace pas une erreur qui demande une résolution durable.

---

## 7. Design system

### 7.1. Identité et thèmes

Le nom de plateforme est **Tchoply**. L’identité d’une instance peut fournir un logo et un accent de marque configuré. L’accent ne change pas les couleurs sémantiques d’erreur, de succès, d’avertissement ou d’information. Si une personnalisation réduit le contraste, l’interface choisit une variante lisible et conserve les autres signaux textuels.

Palette de référence candidate, à valider avec une identité visuelle avant diffusion :

| Jeton | Valeur proposée | Usage |
| --- | --- | --- |
| `brand.primary` | `#245B78` | Action principale et liens de marque |
| `brand.primary-hover` | `#19465F` | Survol/pression de l’action principale |
| `surface.canvas` | `#F5F7F9` | Fond général |
| `surface.default` | `#FFFFFF` | Cartes, panneaux, menus |
| `text.primary` | `#17212B` | Texte principal |
| `text.secondary` | `#536170` | Descriptions et métadonnées |
| `border.default` | `#D8DEE5` | Séparateurs et contours |
| `status.success` | `#16794B` | Opération confirmée |
| `status.warning` | `#9A5B00` | Attention ou action en attente |
| `status.danger` | `#B42318` | Erreur ou opération destructive |
| `status.info` | `#175CD3` | Information ou synchronisation |

Les valeurs sont des tokens initiaux, pas une identité graphique finale. Les couleurs de texte sur fond sémantique disposent de variantes de contraste; les états affichent toujours aussi un libellé ou une icône.

### 7.2. Typographie et densité

- Famille UI : `Inter, system-ui, sans-serif` avec repli système.
- Texte courant : 14–16 px selon densité; 16 px cible sur PWA/mobile lorsque l’espace le permet.
- Titre de page : 24–28 px desktop et 22–24 px mobile; niveaux suivants 18–20 px puis 16 px.
- Métadonnées : 12–13 px avec contraste suffisant; aucun texte essentiel en petit format uniquement.
- Montants et quantités : chiffres tabulaires lorsque disponibles, alignés pour faciliter la comparaison.
- Interligne courant : 1,4 à 1,55; les messages et aides restent faciles à lire.

### 7.3. Espacement, formes et responsive

Échelle d’espacement de base en multiples de 4 px : `4, 8, 12, 16, 24, 32, 40, 48`. Les contrôles ont un contour visible, une cible tactile d’environ 44 × 44 px sur mobile et un état focus nettement visible. Les rayons sont sobres (6–12 px) et les ombres restent légères, réservées aux panneaux superposés.

| Mode de mise en page | Largeur indicative | Règles |
| --- | --- | --- |
| Mobile | < 768 px | Une colonne, navigation condensée, formulaires empilés, actions principales persistantes si nécessaire |
| Tablette | 768–1199 px | Navigation compacte, deux panneaux lorsque le contenu le permet, listes adaptées |
| Desktop | ≥ 1200 px | Navigation latérale, panneaux simultanés pour Discussions, tableaux et détails côte à côte |

Les seuils guident le design responsive; le contenu décide de la rupture effective. Les tableaux denses passent à des cartes structurées plutôt qu’à un défilement horizontal global. Un tableau peut défiler horizontalement uniquement si l’alignement des colonnes est nécessaire et si les en-têtes restent compréhensibles.

### 7.4. Iconographie, boutons et états

- Une icône est accompagnée d’un libellé pour les actions métier qui pourraient être ambiguës.
- **Primaire :** une commande principale par zone d’action; **secondaire :** action fréquente sans priorité; **tertiaire :** lien ou action discrète; **destructive :** couleur et confirmation explicites.
- Les boutons indiquent le chargement et empêchent le double envoi; leur texte garde le nom de l’action.
- Les statuts utilisent une combinaison de libellé, couleur et signal graphique. Aucun statut n’est transmis par la couleur seule.
- Les formulaires associent chaque contrôle à un libellé, unité, valeur attendue et erreur. L’erreur apparaît près du champ et dans le résumé si plusieurs champs bloquent la soumission.

### 7.5. Langue, dates et formats

Le français est la langue initiale de l’interface; l’architecture de contenu laisse place à d’autres langues par instance. Les dates, heures, devise, séparateurs et formats de téléphone viennent des paramètres d’entreprise. Le stockage utilise les conventions serveur définies par le modèle de données; le rendu précise le fuseau lorsque l’heure peut prêter à confusion.

---

## 8. Comportements d’interface transversaux

### 8.1. Chargement, absence de données et erreurs

- **Chargement :** garder la structure stable et indiquer l’attente; éviter le clignotement de faux totaux.
- **Vide :** expliquer pourquoi la liste est vide et proposer une action autorisée, comme créer un contact ou retirer un filtre.
- **Droits insuffisants :** masquer l’action ou l’objet interdit. Pour une route directe, afficher une page d’accès refusé sans fuite de contenu.
- **Erreur métier :** garder les champs saisis et afficher le problème précis, les lignes touchées et l’action de correction.
- **Erreur réseau :** afficher une alerte persistante si l’état serveur est incertain; éviter de promettre une réussite.
- **Conflit :** montrer la version serveur et les données locales pertinentes, sans appliquer automatiquement une écriture plus ancienne.

### 8.2. Recherche et tableaux

La recherche indique son périmètre et peut filtrer les objets que l’utilisateur est autorisé à consulter. Les filtres ne remplacent pas les permissions. Tri, pagination, filtres actifs et total visible restent cohérents au changement d’écran.

Les colonnes par défaut privilégient identité, statut, propriétaire, date et prochaine action. Les montants et champs sensibles ne sont inclus que si le rôle y a accès. La sélection multiple ne rend disponibles que les actions compatibles avec tous les éléments sélectionnés.

### 8.3. Confirmations et annulations

Une confirmation est requise lorsque l’action annule une commande, libère un stock, valide un paiement ou une remise, change une affectation active, lance une campagne ou supprime/expire une preuve. Le dialogue décrit l’objet, l’effet sur d’autres modules et le fait que l’action est réversible ou non. Les motifs requis ne sont pas préremplis avec une valeur générique.

---

## 9. Accessibilité, sécurité visuelle et confidentialité

- Les parcours principaux sont utilisables au clavier; ordre de tabulation, focus et menus restent prévisibles.
- Les champs, boutons, onglets, dialogues, statut de synchronisation et messages d’erreur ont un nom accessible.
- Les contrastes sont vérifiés pour le texte, les contours, les états focus et les badges. L’information importante ne repose pas uniquement sur la couleur, le placement ou une animation.
- Les zones tactiles mobiles sont assez espacées pour limiter les appuis accidentels; l’utilisateur peut zoomer le contenu.
- Les médias ont un texte alternatif ou une description lorsque leur contenu transmet une information utile. Les preuves peuvent être ouvertes seulement par des rôles autorisés.
- Le livreur ne voit que les coordonnées et consignes nécessaires à ses missions; l’interface ne conserve pas durablement des données locales après synchronisation, déconnexion ou révocation.
- Les notifications à l’écran et aperçus de messages évitent les informations sensibles lorsque le téléphone peut être visible par d’autres personnes.
- Les erreurs techniques sont traduites en texte compréhensible; les détails de debug et secrets restent dans les logs d’exploitation protégés.

---

## 10. Critères de recette UX/UI

1. Un utilisateur voit les modules compatibles avec ses permissions et ne récupère pas de contenu interdit par recherche ou URL directe.
2. Sur desktop, un commercial peut lire la file, le fil et le contexte contact sans perdre la conversation; sur mobile, le fil et le composeur restent utilisables.
3. Une note interne est visuellement distincte et ne peut pas être envoyée au client par erreur.
4. Le bouton de prise en charge humaine affiche l’état de l’IA et confirme immédiatement sa pause; une réponse IA périmée ne s’affiche pas comme envoyée.
5. Un récapitulatif de commande présente révision, produits, quantités, frais et total avant confirmation.
6. Une indisponibilité de stock est associée aux lignes concernées et n’est pas présentée comme une simple erreur technique.
7. La PWA distingue visuellement les données de mission reçues du serveur et les opérations locales en attente.
8. Un livreur peut capturer chaque type de preuve configuré, voir son état local/serveur et retrouver une opération qui échoue.
9. Une déclaration d’encaissement n’est pas confondue avec un paiement vérifié ou une remise validée.
10. Un responsable voit et traite un conflit, une remise en écart et une erreur de notification avec une action ou raison explicite.
11. Les états, alertes et champs restent compréhensibles sans couleur seule, au clavier et avec une taille d’affichage agrandie.
12. Les montants, dates et fuseaux correspondent à la configuration d’instance; le tableau de bord indique période et définition des mesures.

---

## 11. Décisions à confirmer

| Sujet | Proposition de conception | Validation attendue |
| --- | --- | --- |
| Accent de marque | Token accent configurable par instance, palette sémantique stable | Identité visuelle et logo de référence |
| Navigation mobile back-office | Barre inférieure limitée aux destinations fréquentes + menu complet | Priorités par rôle et espace de navigation disponible |
| Densité des listes | Tableaux desktop, cartes mobile; colonnes par rôle | Colonnes de commande/CRM/finance réellement utiles à chaque rôle |
| Dashboard | Indicateurs par rôle avec définitions explicites et montants financiers séparés | Mesures prioritaires V1 et éventuel reporting Extended |
| Discussions | Trois zones desktop; liste puis conversation/context drawer sur mobile | Besoin de disposition et ordre des panneaux après prototype |
| Interface livreur | Missions (`Aujourd’hui` / `À venir` / `Terminées`), remises PWA, preuves, encaissement, incident et file de synchronisation ; 8 codes canoniques `planned`..`cancelled` | Libellés locaux d’affichage et périmètre offline final (`DEC-009`, `DEC-010`) |
| Accessibilité | Parcours clavier, libellés accessibles, contraste et zoom comme critères de recette | Niveau formel de conformité à adopter avant lancement |
| Notifications mobiles | Indicateurs dans l’application; canal de secours si l’arrière-plan mobile est limité | Besoin, canal et règles par instance (`DEC-011`) |
| Campagnes | Écrans d’audience et d’approbation derrière une activation explicite | Activation pilote et frontière V1 Core/Extended (`DEC-006`) |

Ces points ne bloquent pas la structure de navigation ni le premier prototype des écrans métier. Les changements de portée doivent être répercutés dans le PRD, les workflows et la recette.

---

## 12. Documents suivants

- [Product Backlog & Implementation Roadmap v1.1](../product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md) transforme ces écrans et composants en lots de réalisation.
- [QA, Security & Deployment Plan v1.0](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) vérifie les parcours par rôle, responsive, accessibilité, mode offline, erreurs et conflits.
- Les prototypes visuels et tests utilisateurs préciseront l’accent de marque, la densité des listes et la priorité des widgets ; ils ne remplaceront pas les règles métier déjà définies.

---

## 13. Historique et statut

| Version | Date | Changements |
| --- | --- | --- |
| 0.1 | 20 décembre 2026 | Première spécification UX/UI candidate couvrant l’arborescence, la navigation, les écrans principaux, la PWA livreur, Discussions et le design system. |
| 0.2 | 21 décembre 2026 | Rétablissement de **Tchoply**, anonymisation complète, ajout des modules **Imports et exports** (§5.12) et **Rapports** (§5.11) dans l’arborescence et les routes, harmonisation de la PWA livreur (`Aujourd’hui` / `À venir` / `Terminées`, déclaration de remise de caisse et continuité session `ADR-0011`), enrichissement de Discussions (lecteur vocal/transcription/fallback, création directe de commande, état SSE `ADR-0010`) et détail de l’administration IA/plafonds (§5.10). |
| 0.3 | 26 décembre 2026 | Alignement terminologique des statuts financiers sur Domain Model v0.4 (`validated_with_discrepancy`) et actualisation des références croisées (PRD v1.4, Workflows v0.3, Architecture/Domain Model v0.4, Backlog v1.1, QA v1.0). |

**Statut : spécification consolidée (v0.3) — prête pour validation finale.** Les seuils responsive et tokens visuels sont des valeurs de départ ; l’identité de marque finale et les points de section 11 restent configurables avant la réalisation.
