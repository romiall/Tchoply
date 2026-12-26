# TCHOPLY — 05. Comportements métier

| Attribut | Valeur |
| --- | --- |
| **Produit** | Tchoply |
| **Document** | 05 — Business Rules & Workflow Specifications |
| **Version** | 0.3 |
| **Statut** | Spécification consolidée — prête pour validation finale |
| **Date** | 26 décembre 2026 |
| **Niveau documentaire** | Niveau 2 — Règles métier et processus |
| **PRD** | [PRD v1.4 consolidé](./PRD.md) |
| **Architecture** | [Architecture & Technical Design Document v0.4 consolidé](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md) |
| **Modèle de données** | [Domain Model & Database Design v0.4 consolidé](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md) |
| **Vision produit** | [Product Vision & Product Charter v1.3](./PRODUCT_VISION_AND_CHARTER.md) |
| **Intrant terrain** | Déploiement pilote anonymisé *(référence terrain)* |

---

## 1. Objet et portée

Ce document transforme les exigences du PRD en règles exécutables et en parcours métier détaillés. Il définit les préconditions, les acteurs autorisés, les transitions, les effets de bord, les erreurs et les preuves conservées pour les opérations qui relient les conversations aux ventes et aux opérations terrain.

Les domaines couverts sont la réception et l’envoi des messages WhatsApp, la qualification et les relances, la préparation et la confirmation de commande, les réservations de stock, la livraison, les déclarations d’encaissement, les remises de caisse et la prise en charge humaine d’une conversation.

Le document applique la vision Tchoply et le périmètre du PRD. Les libellés de statuts, les seuils, les rôles livrés, les tarifs, les frais et les règles de fonctionnement d’une instance sont configurables. Les contrôles d’autorisation, de cohérence, de consentement, d’idempotence et de traçabilité ne peuvent pas être désactivés par configuration.

### 1.1. Conventions

- **DOIT** exprime une règle nécessaire à la cohérence ou à la sécurité du produit.
- **PEUT** exprime une option permise sous réserve des droits et de la configuration active.
- Un statut de domaine a un code stable; son libellé, sa traduction et son affichage peuvent être configurés.
- Toute heure métier est enregistrée en UTC puis affichée selon le fuseau de l’instance.
- Une réponse, suggestion ou classification d’IA est une proposition tant qu’un cas d’usage serveur n’a pas validé l’action correspondante.
- Une déclaration terrain est distinguée d’une validation financière ou métier lorsque la règle l’exige.

### 1.2. Références fonctionnelles

Les exigences détaillées et critères d’acceptation sont dans les sections du PRD correspondant aux commandes, stocks, WhatsApp, conversations, IA, automatisations, livraisons et finances. Le modèle de données fixe les objets, états persistés, historiques, transactions et clés d’idempotence. L’architecture précise la frontière serveur, l’outbox, les workers, les adaptateurs externes et la synchronisation PWA.

---

## 2. Acteurs, responsabilités et règles communes

| Acteur | Responsabilités métier courantes | Contrôles principaux |
| --- | --- | --- |
| Client ou prospect | Demander une information, confirmer un récapitulatif, répondre à une relance, demander un humain ou se désinscrire | Une confirmation est rattachée au bon contact et à la version du récapitulatif présenté |
| Assistant IA | Comprendre un message, chercher dans les données autorisées, qualifier, proposer une réponse ou préparer un brouillon | Capacités activées, droits délégués, données serveur, limites budgétaires, contrôle de mode humain |
| Commercial | Qualifier, affecter, répondre, préparer ou modifier un brouillon de commande | Accès à la conversation, prix/remise permis, transition autorisée |
| Gestionnaire de stock | Réceptionner, préparer, inventorier et enregistrer un mouvement autorisé | Emplacement, permission, motif requis, journal append-only |
| Responsable logistique | Créer et affecter une mission, suivre les incidents, réassigner | Commande éligible, livreur actif, historique d’affectation |
| Livreur | Consulter ses missions, transmettre les statuts, preuves, incidents et montants déclarés | Mission assignée, transition permise, données utiles limitées, synchronisation idempotente |
| Responsable financier ou comptable | Vérifier un paiement déclaré, une remise et un écart | Séparation des tâches configurée, montant non alloué deux fois, correction compensatoire |
| Administrateur | Configurer l’instance, les règles et les droits; traiter les exceptions autorisées | Permission explicite; toute dérogation critique est justifiée et auditée |

### 2.1. Invariants transversaux

1. Le serveur est l’autorité finale pour les prix, permissions, états, stock, totaux, paiements validés et consentements.
2. Chaque mutation métier est validée contre l’état courant, pas uniquement contre l’état affiché ou mis en cache.
3. Une transition non permise est refusée sans effet partiel. L’erreur explique l’action attendue ou l’objet à corriger.
4. Une répétition avec la même clé d’idempotence retourne le résultat initial. La même clé avec une charge utile différente est refusée.
5. Tout changement d’état important conserve l’acteur, l’heure, l’état précédent, le nouvel état, le motif et la source lorsque disponibles.
6. Un message externe, un job ou une opération hors-ligne peut être livré plusieurs fois. Le traitement métier doit rester sans doublon.
7. Une correction financière ou de stock ajoute une opération compensatoire; elle ne réécrit pas le fait initial.
8. L’indisponibilité de WhatsApp ou d’un fournisseur IA ne doit pas annuler une commande ou une déclaration déjà enregistrée dans Tchoply.

---

## 3. Vue de bout en bout

```mermaid
flowchart LR
    A[Message ou demande] --> B[Contact et conversation]
    B --> C[Qualification par IA ou humain]
    C --> D[Brouillon de commande]
    D --> E{Récapitulatif confirmé ?}
    E -- non --> D
    E -- oui --> F[Contrôles serveur et réservation atomique]
    F --> G[Préparation]
    G --> H[Mission affectée]
    H --> I[Livraison et preuves]
    I --> J[Déclaration de paiement éventuelle]
    J --> K[Validation financière et remise]
    K --> L[Historique et indicateurs]
    B -. demande ou besoin d'escalade .-> M[Prise en charge humaine]
    M --> C
```

La préparation d’une commande ne garantit ni le prix final ni le stock. La confirmation côté serveur est le point de contrôle qui fixe le snapshot financier et réserve les quantités. Une livraison enregistrée localement par la PWA reste en attente tant que le serveur ne l’a pas acceptée.

---

## 4. Commande et réservation de stock

### 4.1. Cycle de commande

| Code de domaine proposé | Signification | Transitions autorisées |
| --- | --- | --- |
| `draft` | Lignes et coordonnées en préparation | `awaiting_confirmation`, `cancelled` |
| `awaiting_confirmation` | Récapitulatif envoyé ou présenté; attente de confirmation explicite | `confirmed`, `draft`, `cancelled` |
| `confirmed` | Contrôles serveur réussis, numéro attribué et stock réservé selon la politique | `preparing`, `cancelled` |
| `preparing` | Préparation des lignes en cours | `ready`, `cancelled` |
| `ready` | Articles préparés, prêts pour mission | `in_delivery`, `cancelled` |
| `in_delivery` | Une mission de livraison est en cours | `delivered`, `delivery_issue` |
| `delivery_issue` | Échec, report ou incident à traiter | `ready`, `in_delivery`, `cancelled` |
| `delivered` | Livraison acceptée et sortie de stock faite une fois | état d’exécution final; tout retour post-livraison crée un dossier `order_return` et met à jour `sales_order.return_status` (`none \| partial \| full`) |
| `cancelled` | Commande abandonnée ou annulée de façon autorisée | état final; nouvelle vente créée séparément |

Ces neuf codes de domaine (`order_status`) sont identiques à ceux du [Domain Model v0.4 §6.1](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md). L’instance peut ajuster les libellés visibles et configurer certains états intermédiaires d’affichage, mais ne peut pas autoriser une transition qui contourne la confirmation, la réservation ou les contrôles de livraison.

### 4.2. Création et préparation du récapitulatif

1. Le commercial ou l’assistant autorisé ouvre un brouillon rattaché à un contact existant ou nouvellement identifié.
2. Chaque ligne référence une variante vendable, une quantité positive et une unité admise. Une ligne libre de catalogue exige une permission et un motif.
3. Tchoply calcule un aperçu à partir des prix et frais configurés. Le navigateur ou l’IA ne fournit jamais le total faisant autorité.
4. Une remise ou une modification manuelle du prix est autorisée seulement selon les plafonds et permissions de l’instance; l’auteur et le motif sont tracés.
5. Le récapitulatif envoyé au client comprend les articles, quantités, prix, réductions, frais, montant total, coordonnées de livraison et délai annoncé si celui-ci est connu.
6. Toute modification après présentation invalide l’ancienne confirmation et produit un nouveau récapitulatif identifié par sa révision.

Un devis formel, sa durée de validité et sa conversion sont hors du flux minimal, sauf si le module Extended correspondant est activé.

### 4.3. Confirmation et réservation atomiques

Une confirmation est acceptée si les droits sont valides, le contact et les lignes sont complets, le client a confirmé la révision courante du récapitulatif (ou un utilisateur autorisé confirme manuellement), les prix et frais sont valides et la politique de stock autorise l’allocation.

Lorsque l’instance active la **confirmation client autonome sur WhatsApp**, celle-ci s’effectue exclusivement via un outil serveur dédié (`confirm_order_from_customer_approval`) lié à l’identifiant et à la révision exacte du récapitulatif présenté (ou à un bouton interactif WhatsApp) ; cet outil applique l’intégralité de la transaction atomique ci-dessous sans jamais permettre à l’IA de forcer un prix, une remise ou une dérogation hors stock. Par défaut, si cette option n’est pas activée sur l’instance, la confirmation finale requiert un clic commercial autorisé.

Dans une même transaction serveur, Tchoply :

1. déduplique la commande de confirmation;
2. relit les prix, promotions, frais et règles actifs;
3. verrouille les soldes de stock concernés dans un ordre déterministe;
4. recalcule les montants et vérifie les limites de remise;
5. vérifie le disponible par ligne et emplacement;
6. attribue le numéro par séquence atomique;
7. écrit les snapshots de prix, frais, remise et total;
8. écrit les réservations, leurs lignes, les mouvements et les soldes projetés;
9. passe la commande à `confirmed`, enregistre la transition et l’audit;
10. écrit les demandes de notification dans l’outbox avant de valider.

Si un contrôle échoue, toute la transaction est annulée : aucun numéro confirmé, aucune réservation partielle et aucune notification de confirmation n’est créée. L’interface conserve le brouillon et retourne les lignes concernées.

### 4.4. Politique de stock et dérogation

La règle normale est `disponible = physique - réservé`. Une quantité indisponible bloque la confirmation. Une dérogation hors stock n’est possible que si l’instance l’autorise et si l’acteur a la permission correspondante. Le serveur exige un motif et, si configuré, un approbateur distinct. La commande et la réservation portent le marqueur de dérogation; le mouvement et l’audit gardent l’acteur, l’approbateur et le motif.

Une dérogation ne crée pas d’inventaire physique. Le disponible peut donc devenir négatif dans le cas explicitement autorisé; le système signale cet état et bloque toute réservation ordinaire supplémentaire sur ces unités. L’instance décide si les commandes hors stock sont automatiquement placées en attente d’approvisionnement ou si elles peuvent entrer en préparation.

Deux confirmations concurrentes pour le dernier article ne peuvent pas toutes deux consommer la même disponibilité. Le contrôle est réalisé dans la transaction PostgreSQL, indépendamment de la valeur affichée dans l’interface ou du résultat d’une recherche IA.

### 4.5. Modification, annulation et retour

| Action | Règle |
| --- | --- |
| Modifier un brouillon | Autorisée selon les droits; montants recalculés à chaque modification |
| Modifier une commande confirmée avant sortie | Permission requise; le delta de réservation est calculé et appliqué dans une seule transaction; les snapshots concernés sont remplacés par une nouvelle révision historisée |
| Modifier pendant une livraison | Refus par défaut; le responsable traite d’abord la mission ou crée une opération complémentaire autorisée |
| Annuler avant sortie définitive | Motif et permission selon configuration; libère seulement les quantités encore réservées, une seule fois |
| Annuler après sortie définitive | L’annulation simple est interdite; lancer un retour, remboursement ou avoir autorisé avec écritures compensatoires distinctes |
| Retour produit | Créer un dossier/événement de retour avec quantité, motif, contrôle et décision de remise en stock; le mouvement physique positif n’est écrit qu’après validation de l’état du bien |

Une annulation ou un retour ne supprime ni la commande initiale, ni la sortie de stock, ni le paiement initial. L’historique montre les opérations inverses et leur lien avec l’événement d’origine.

---

## 5. Préparation, mission et livraison

### 5.1. Éligibilité et affectation

Une mission peut être créée pour une commande confirmée, préparée ou explicitement admise à la livraison par configuration. Elle référence une seule commande, une adresse de livraison applicable, les lignes/quantités à transporter, les consignes utiles et les preuves exigées. Une commande annulée ou déjà entièrement livrée ne peut pas recevoir une mission active.

Le responsable logistique affecte une mission à un livreur actif et autorisé. Une réaffectation conserve l’ancien et le nouvel acteur, la date et le motif. Le livreur ne voit que les missions auxquelles son rôle ou son affectation lui donne accès.

### 5.2. Transitions de mission

Les huit codes de domaine canoniques (`mission_status`), alignés avec le [Domain Model v0.4 §6.2](../architecture/DOMAIN_MODEL_AND_DATABASE_DESIGN.md), sont : `planned`, `assigned`, `in_transit`, `arrived`, `delivered`, `failed`, `rescheduled` et `cancelled`.

| Transition canonique | Conditions | Effets |
| --- | --- | --- |
| `planned` → `assigned` | Mission éligible, livreur actif et autorisé | Affectation historisée (`mission_assignment_history`), notification optionnelle |
| `assigned` → `in_transit` | Le livreur affecté démarre la mission | Transition historisée, commande passée à `in_delivery` si non déjà fait, message client optionnel après contrôle WhatsApp |
| `in_transit` → `arrived` | Acteur autorisé ; position ou heure éventuellement enregistrée si activée | Transition et contexte opérationnel |
| `arrived` / `in_transit` → `delivered` | Quantités par ligne (`delivery_mission_line`) vérifiées, preuves obligatoires présentes, acteur autorisé, révision valide | Mission et commande avancent ; réservation consommée et stock diminué une seule fois ; montant reçu déclaré séparément |
| `in_transit` / `arrived` → `failed` | Motif configuré requis | Incident enregistré (`delivery_incident`), commande passée en `delivery_issue` ; aucune sortie de stock ni paiement implicite ; **réservation maintenue par défaut** |
| `failed` → `rescheduled` | Responsable autorisé, nouvelle date ou décision de réaffectation fournie | Historique et affectation conservés ; **réservation maintenue par défaut** jusqu’à nouvelle livraison ou annulation explicite de la commande |
| Mission non terminée → `cancelled` | Responsable autorisé et motif | Mission clôturée ; commande placée ou maintenue en `delivery_issue`/`ready` ; la réservation n’est libérée que sur annulation ou réduction explicite et autorisée de la commande |

Les libellés affichés sur mobile et les motifs d’échec/report restent configurables par instance, mais les codes canoniques et les garde-fous de transition sont imposés côté serveur. La règle par défaut de maintien de la réservation sur `failed` ou `rescheduled` (`ADR-0009`) protège la commande pendant sa reprogrammation ; une libération automatique ne peut intervenir que sur une annulation explicite et auditée de la commande.

### 5.3. Preuves et effets de la livraison

Les preuves obligatoires sont configurées par type de mission : photo, code, signature, commentaire ou autre justificatif autorisé. Une preuve locale non synchronisée n’est pas considérée comme reçue par le serveur. Le serveur vérifie la présence des preuves obligatoires avant de confirmer `delivered`.

Lorsqu’une livraison est acceptée :

- la sortie de stock et la consommation de réservation sont atomiques;
- une répétition de la même opération ne crée pas une deuxième sortie;
- les quantités livrées sont bornées par le contenu de mission ou passent par un flux de livraison partielle autorisé;
- les sommes indiquées par le livreur créent une déclaration d’encaissement en état `declared`, jamais un paiement vérifié implicite;
- les notifications client sont envoyées après validation métier et uniquement si le canal et le statut de conversation le permettent.

Si une partie des quantités est refusée, manquante ou retournée lors du passage, le livreur enregistre les quantités remises et l’incident. La commande ne peut pas être clôturée comme entièrement livrée tant que le serveur n’a pas appliqué la règle de livraison partielle ou de retour correspondante.

### 5.4. Travail hors-ligne et conflits

1. La PWA conserve localement seulement les missions assignées et les données nécessaires à l’intervention.
2. Chaque opération locale reçoit un UUID, l’identité de mission, la révision connue, l’heure locale et les éléments de preuve.
3. L’interface affiche clairement « en attente de synchronisation » et n’annonce pas une transition définitive.
4. Au retour du réseau, la PWA transmet des opérations idempotentes. Chaque opération obtient un résultat indépendant : confirmée, déjà traitée, refusée ou conflit.
5. Le serveur revalide l’identité, les permissions, l’affectation courante, le statut, la révision, les preuves et les quantités.
6. Une opération sur une mission réaffectée, annulée ou déjà terminée devient un conflit; le système conserve la déclaration locale pour résolution, sans écraser l’état serveur.
7. Les preuves ne sont retirées de la file locale qu’après accusé de réception durable du serveur. Les réessais conservent le même UUID.
8. En cas d’**expiration normale de session** pendant une perte de réseau (`ADR-0011`), la file locale IndexedDB est préservée jusqu’à reconnexion sur le même compte, puis la synchronisation reprend avec les mêmes UUID. En cas de **révocation explicite du compte ou changement d’utilisateur**, le serveur rejette toute soumission sous l’ancien compte, journalise l’incident d’accès et la PWA isole ou purge les données locales sensibles ; le responsable logistique clôture ou réaffecte manuellement la mission concernée.

Le mode hors-ligne ne permet pas de confirmer une nouvelle commande, de garantir un stock, de valider une remise ou d’autoriser une dérogation financière.

---

## 6. Paiements déclarés, encaissements et remises de caisse

### 6.1. Séparer les faits financiers

Tchoply distingue quatre faits qui ne se remplacent pas :

1. **Montant dû par le client** : total de commande moins les paiements vérifiés et les corrections financières validées.
2. **Encaissement déclaré** : somme qu’un opérateur ou livreur dit avoir reçue, avec commande, mission, mode, heure et référence éventuelle.
3. **Paiement vérifié** : somme acceptée par une personne ou une procédure autorisée après contrôle des justificatifs et règles de l’instance.
4. **Remise de caisse** : transfert de fonds détenus par un opérateur vers un responsable; sa validation apure le montant à remettre, sans créer une seconde vente ou un second paiement client.

Les paiements automatisés par API de banque, Mobile Money ou agrégateur ne font pas partie du flux V1 manuel, sauf décision de périmètre distincte. La saisie d’un mode « Mobile Money » signifie une déclaration observée, pas une confirmation par le fournisseur.

### 6.2. Déclaration et vérification d’un paiement

Un utilisateur autorisé peut déclarer un paiement rattaché à une commande; un livreur peut le faire dans le contexte de sa mission. L’entrée conserve montant positif, devise de la commande, méthode configurée, date, auteur, référence et source. Un doublon d’opération PWA ou de formulaire doit être idempotent.

Un paiement `declared` apparaît dans les sommes à vérifier et dans le solde d’encaissement de l’opérateur. Il ne réduit pas le montant dû validé du client tant qu’il n’est pas `verified`. Une personne autorisée peut le vérifier ou le rejeter avec motif. Une erreur après vérification se corrige par une écriture compensatoire liée au paiement initial.

Le paiement partiel est accepté si la configuration le permet. Le serveur refuse un montant négatif, une devise différente ou une allocation qui dépasserait le montant restant, sauf correction explicitement autorisée. Le total affiché et le restant dû sont recalculés à partir des paiements vérifiés et des écritures de correction.

### 6.3. Déclaration et validation d’une remise

1. Le livreur ou l’agent ouvre une remise pour une période/lot et sélectionne les encaissements concernés.
2. Tchoply calcule le total attendu par méthode à partir des montants déclarés ou vérifiés non remis, selon la politique configurée; l’utilisateur ne peut pas l’écraser silencieusement.
3. L’agent indique le montant remis, la date, le bénéficiaire et une référence/commentaire éventuel, puis soumet la remise.
4. Le responsable autorisé compare montant attendu, montant remis et fonds reçus. Il valide, rejette ou enregistre un écart avec motif et montant constaté.
5. Une remise validée réserve définitivement ses encaissements au lot, sans qu’ils puissent être remis de nouveau.
6. Un écart ne modifie pas le paiement client. Il reste un fait de caisse à résoudre séparément.

Le validateur doit être distinct du déclarant lorsque la séparation des tâches est configurée comme obligatoire. Une remise soumise n’est pas éditée; elle est rejetée ou corrigée par une nouvelle opération historisée. La résolution d’un écart identifie son auteur, sa preuve et l’écriture de correction.

---

## 7. Messages WhatsApp, consentement et relances

### 7.1. Réception d’un webhook entrant

```mermaid
sequenceDiagram
    participant Client
    participant Meta as WhatsApp Cloud API
    participant Tchoply
    participant IA as Assistant IA
    participant Humain as Opérateur
    Client->>Meta: Message texte ou média
    Meta->>Tchoply: Webhook signé
    Tchoply->>Tchoply: Vérifier, dédupliquer, persister
    Tchoply-->>Meta: Accusé après persistance
    Tchoply->>Tchoply: Identifier contact et conversation
    alt Conversation sous contrôle humain ou IA en pause
        Tchoply->>Humain: Signaler le nouveau message
    else IA activée et autorisée
        Tchoply->>IA: Analyser le message et le contexte utile
        IA-->>Tchoply: Proposition de réponse ou outil
        Tchoply->>Tchoply: Revalider mode, droits et données
        Tchoply->>Meta: Envoyer si canal autorise
    end
```

1. Vérifier la signature, l’instance destinataire et la structure du webhook. Persister l’événement dans l’inbox avec son identifiant externe avant d’accuser réception.
2. Dédupliquer l’événement. Une répétition n’ajoute pas un second message ni un second déclenchement métier.
3. Normaliser l’identifiant du canal et rapprocher le contact par identité disponible. En cas d’ambiguïté, ne pas fusionner automatiquement deux fiches; présenter une revue autorisée.
4. Rattacher le message à la conversation active adéquate ou en créer une. Conserver l’ordre, les horodatages fournisseur, le contexte d’attribution et les statuts retournés.
5. Pour un média, autoriser le type, récupérer le contenu auprès de Meta, stocker les métadonnées et le binaire dans l’espace isolé de l’instance; l’analyse IA est facultative et doit être activée.
6. Appliquer immédiatement les demandes d’opt-out avant tout travail de relance ou de campagne en attente.
7. Si le mode humain est actif, signaler le message sans lancer une réponse IA. Sinon, lancer l’IA uniquement si la capacité et les budgets de l’instance le permettent.

Un événement malformé ou non authentifié n’est pas converti en message métier. Une panne de traitement après persistance est reprise par job; l’ID externe et la clé métier empêchent un doublon.

### 7.2. Envoi d’un message

Avant chaque envoi, y compris un envoi mis en file précédemment, Tchoply revérifie :

- le canal, l’identité destinataire et le statut de connexion;
- la fenêtre de service WhatsApp et les règles Meta en vigueur;
- l’existence, la langue, la catégorie et l’approbation du template si celui-ci est requis;
- le consentement et l’opt-out applicables au type de message;
- le mode de conversation, la dernière version de contrôle humain et l’absence d’annulation;
- les permissions de l’acteur ou l’autorisation de la règle d’automatisation;
- la clé d’idempotence, les limites de cadence, les quotas et l’état du fournisseur.

Un message marketing ou une relance est bloqué si le contact s’est désinscrit ou si l’autorisation requise manque. Un message transactionnel (par exemple une mise à jour de livraison) suit les règles du canal et les préférences applicables; il n’est pas assimilé automatiquement à une campagne marketing. L’échec conserve la cause lisible, le statut fournisseur et le nombre de tentatives, sans boucle de renvoi incontrôlée.

### 7.3. Relance individuelle

Une relance individuelle est une action planifiée au niveau d’un contact ou d’une conversation, déclenchée par une règle active. Elle n’est jamais lancée simplement parce qu’un modèle IA a détecté un prospect « à relancer ».

Préconditions minimales :

1. la règle de relance est active et son déclencheur est satisfait;
2. la conversation ou opportunité est dans un état admissible et n’a pas déjà été convertie en commande confirmée;
3. aucune réponse client, prise en charge humaine, suppression, report ou relance plus récente n’a invalidé le job;
4. le contact est joignable sur le canal, autorise le type de message et n’est pas en opt-out;
5. le message libre ou template répond aux règles de la fenêtre WhatsApp;
6. les limites de fréquence, plages horaires et budgets configurés sont respectés;
7. la version du job et la clé d’idempotence n’ont pas déjà produit un envoi.

Le job revalide toutes les préconditions juste avant envoi. Si elles ne sont plus vraies, il termine en `skipped` avec une raison, sans retenter. Un échec fournisseur temporaire peut être réessayé selon une politique bornée; un rejet permanent ou un opt-out annule les tentatives suivantes.

Une réponse entrante annule les relances non envoyées de la même séquence. Elle réouvre ou actualise la conversation et remet son traitement au routage IA/humain configuré.

### 7.4. Campagne groupée

Une campagne de réactivation relève du périmètre Extended ou d’une activation pilote explicitement décidée. Avant l’envoi, un opérateur autorisé examine l’audience, les critères d’inclusion/exclusion, le template approuvé, la cadence, le volume estimé et le coût éventuel. Une validation humaine explicite est requise.

Après approbation, le système crée des éléments d’envoi individuels. Il recontrôle l’opt-out, la joignabilité, les limites Meta et l’état du contact pour chaque destinataire. L’approbation de la campagne n’annule pas les règles individuelles. Toute modification du template, de l’audience ou des paramètres importants invalide l’approbation et exige une nouvelle validation.

---

## 8. Conversation, IA et intervention humaine

### 8.1. Dimensions de la conversation

Le cycle de vie de la conversation et son mode de prise en charge sont indépendants.

| Dimension | Codes proposés | Utilisation |
| --- | --- | --- |
| Cycle | `new`, `open`, `waiting`, `resolved`, `closed` | Suivi du traitement commercial |
| Contrôle | `ai_active`, `human_active`, `ai_paused` | Autorité autorisée à répondre |
| Affectation | utilisateur ou équipe, avec historique | Responsabilité opérationnelle |
| Priorité | valeur d’instance, par exemple normale/urgente | Ordonnancement de la boîte de réception |

L’ouverture, fermeture et les libellés visibles peuvent être ajustés par configuration. Le fait qu’une conversation soit `resolved` ou `closed` ne réactive pas l’IA automatiquement.

### 8.2. Déclencheurs d’escalade

Le système propose ou effectue un transfert vers un opérateur lorsque :

- le client demande explicitement un humain;
- la confiance ou les informations disponibles sont insuffisantes après le fallback prévu;
- la demande concerne une exception de prix, une dérogation de stock, une annulation sensible, un remboursement ou un litige;
- un message ou média ne peut pas être compris par les capacités activées;
- le fournisseur IA est indisponible, un plafond est atteint ou une règle configurée l’exige;
- un opérateur active la reprise humaine.

Une demande d’escalade est visible, affectable et historisée. L’IA ne répète pas une réponse générique indéfiniment. Si aucun opérateur n’est disponible, Tchoply accuse réception dans les limites du canal et place la conversation en attente, sans prétendre qu’un humain a répondu.

### 8.3. Reprise humaine immédiate

Au clic de prise en charge, ou à la réception d’une demande de transfert prioritaire :

1. la transaction passe le mode à `human_active` ou `ai_paused` et incrémente la version de contrôle;
2. les jobs IA non commencés sont annulés;
3. chaque job IA en cours porte sa version initiale et, avant tout envoi, doit revérifier mode et version;
4. une réponse produite pour une version ancienne est bloquée, même si l’appel fournisseur vient de réussir;
5. le nouvel événement est présenté dans la boîte de réception avec le contexte et l’historique autorisés;
6. l’opérateur répond par une demande d’envoi qui suit les règles WhatsApp ordinaires.

Un message humain déjà transmis au fournisseur ne peut pas être retiré. Toute réponse automatique non encore remise au fournisseur doit être annulée. Les statuts fournisseur restent conservés pour expliquer la chronologie.

### 8.4. Reprise explicite de l’IA

Seul un utilisateur ayant la permission peut réactiver l’IA. Le système vérifie que la conversation n’est pas supprimée/fermée selon une règle bloquante, qu’aucun opérateur n’est encore responsable en exclusivité et que la capacité IA est active. La réactivation enregistre l’acteur et incrémente la version de contrôle. Les anciens jobs ne sont pas relancés automatiquement; un nouveau message ou déclencheur autorisé est nécessaire.

### 8.5. Actions métier proposées par l’IA

L’assistant peut consulter le catalogue, les prix applicables, le stock disponible et le contexte de contact autorisé ; il peut qualifier un prospect, proposer une réponse, remplir un brouillon, soumettre un récapitulatif et — uniquement si l’option d’instance est activée et après approbation explicite du client sur la révision courante — solliciter l’outil serveur `confirm_order_from_customer_approval`. Toute action passe par un service métier serveur.

L’IA ne peut pas :

- inventer un prix, une remise, un stock, un délai ou un statut de paiement;
- écrire directement dans la base de données;
- confirmer une commande hors des règles de confirmation et des droits autorisés;
- contourner la permission du commercial, du gestionnaire de stock ou du responsable financier;
- effectuer une dérogation de stock, une validation de paiement ou de caisse;
- envoyer un message lorsque l’humain a repris la conversation, lorsque l’opt-out bloque l’envoi ou lorsque Meta l’interdit.

Un outil sensible doit retourner une explication exploitable en cas de refus, sans exécuter partiellement l’opération. Les demandes et résultats d’outils sont tracés avec fournisseur, version de capacité, acteur/contexte, coût et statut selon les règles de conservation.

---

## 9. Matrice des exceptions et reprises

| Situation | Comportement obligatoire | Reprise / responsabilité |
| --- | --- | --- |
| Prix ou frais modifiés depuis la préparation | Ne pas confirmer l’ancien montant; produire un nouveau récapitulatif | Commercial ou client confirme la nouvelle révision |
| Stock consommé par une autre commande | Refuser la transaction sans réservation partielle; exposer les lignes indisponibles | Commercial choisit une quantité/variante alternative ou demande une dérogation autorisée |
| Réservation répétée | Retourner le résultat existant pour la même clé; ne pas réserver deux fois | Aucune action utilisateur si le statut est déjà confirmé |
| Annulation après livraison | Refuser l’annulation simple | Responsable ouvre le retour ou la correction financière appropriée |
| Webhook WhatsApp reçu plusieurs fois | Dédupliquer selon ID externe et conserver un résultat stable | Automatique; supervision si échec permanent |
| Média absent ou type non pris en charge | Garder le message, signaler le type et demander un format alternatif | Opérateur ou client reformule; aucune analyse inventée |
| IA indisponible ou plafond atteint | Suspendre l’analyse automatique, conserver le message et proposer le fallback configuré | Opérateur traite la conversation ou service réessaie selon la politique bornée |
| Humain prend la conversation pendant une génération IA | Incrémenter la version de contrôle et bloquer toute réponse IA périmée | L’opérateur continue avec l’historique complet |
| Opt-out reçu pendant une relance planifiée | Annuler les relances et messages marketing non transmis | L’opt-out est visible et pris en compte immédiatement |
| Template rejeté ou fenêtre fermée | Ne pas remplacer silencieusement par un message libre; afficher l’erreur | Opérateur choisit un template valide ou attend une nouvelle fenêtre |
| Mission modifiée avant synchronisation offline | Retourner un conflit sans écraser l’état serveur; préserver la saisie locale | Responsable/logistique examine et décide de reprendre ou d’abandonner l’opération |
| Preuve obligatoire absente | Refuser l’état définitif `delivered` | Livreur ajoute la preuve ou le responsable applique une exception autorisée et auditée |
| Montant encaissé supérieur au solde restant | Signaler la différence et bloquer ou demander une permission selon configuration | Responsable vérifie la monnaie, l’acompte ou le montant erroné |
| Écart de remise de caisse | Enregistrer les deux montants et le motif (`cash_discrepancy`) ; ne pas modifier les paiements client | Responsable financier suit l’écart et le clôt par opération tracée |
| Échec de notification après confirmation | Ne pas annuler commande, stock ou livraison | Outbox réessaie selon politique; opérateur voit l’erreur et peut choisir un canal autorisé |
| Fusion de deux contacts avec consentements divergents | Conserver l’historique et appliquer la priorité absolue à l’`opt-out` (`consent_event`) | Responsable CRM autorisé confirme la fusion ; aucun envoi marketing n’est réactivé silencieusement |
| Révocation d’un livreur avec opérations hors-ligne en attente | Refuser la synchronisation sous session révoquée (`ADR-0011`), tracer l’incident et protéger les données locales | Responsable logistique réaffecte ou clôture manuellement la mission |
| Produit archivé présent dans un brouillon de commande | Bloquer la confirmation serveur et signaler les lignes archivées | Commercial remplace l’article ou obtient une dérogation explicite si autorisée |

---

## 10. Processus complémentaires : contacts, catalogue, inventaires et imports

### 10.1. Rapprochement et fusion de contacts doublons (`FR-CRM-003`)

1. Lors de la détection d’un doublon probable (notamment sur numéro normalisé), Tchoply propose un rapprochement contrôlé ; aucune fusion destructive automatique n’est exécutée.
2. Seul un utilisateur autorisé peut fusionner une fiche source dans une fiche cible avec un motif tracé (`contact_merge`).
3. Les identités de la fiche source (`contact_identity`) sont conservées comme alias rattachés à la fiche cible ; les conversations, opportunités, commandes, relances et notes sont rattachées sans perte d’historique.
4. **Priorité stricte du consentement négatif :** si l’une des fiches fusionnées comporte un `opt-out` actif sur un canal ou une finalité donnée, le statut `opt-out` prévaut systématiquement sur la fiche résultante et un `consent_event` est enregistré.

### 10.2. Tarifs, promotions et archivage produit (`FR-CAT-001` à `FR-CAT-007`)

- Une variante possède au plus un prix de vente actif et au plus un prix promotionnel actif sur une période donnée ; aucune superposition silencieuse de promotions n’est autorisée.
- Lors de la préparation et de la confirmation d’une commande, le serveur applique le prix promotionnel actif s’il est valide à l’horodatage UTC de la transaction, sinon le prix de vente actif.
- L’archivage d’un produit ou d’une variante empêche son ajout à de nouvelles commandes et bloque la confirmation d’un brouillon existant qui le référençait, tout en préservant la lecture intégrale des commandes déjà confirmées.

### 10.3. Inventaires, ajustements et pertes de stock (`FR-STK-006`, `FR-STK-011`)

1. Un inventaire suit le cycle `draft` → `submitted` → `approved` | `rejected`.
2. Chaque ligne (`inventory_count_line`) compare la quantité comptée à la quantité physique système à la date de comptage et calcule l’écart.
3. Aucun écart d’inventaire ne modifie `stock_balance` avant validation par un utilisateur disposant de la permission d’approbation ; la validation génère atomiquement les mouvements compensatoires (`adjustment`) dans `stock_movement` (`ADR-0009`).
4. Les pertes (`loss`) et ajustements manuels exigent un emplacement, un motif obligatoire et une permission dédiée, et sont inscrits dans le journal d’audit.

### 10.4. Import générique de données (`FR-IMP-001` à `FR-IMP-006`)

1. Un import suit le cycle `created` → `previewed` → `validated` → `processing` → `completed` | `completed_with_rejections` | `failed` | `cancelled`.
2. Les données chargées passent obligatoirement par un staging (`import_batch` / `import_row`) avec mapping de colonnes, contrôle de formats et détection de doublons (SKU, identité contact normalisée) avant toute écriture métier.
3. Chaque ligne valide est appliquée transactionnellement sans laisser d’entité partielle ; les lignes invalides sont rejetées avec cause explicite dans le rapport d’import.
4. Les données importées respectent les mêmes règles d’intégrité serveur que la saisie directe (unicité, prix positifs, stock initial tracé par mouvement `initial_entry`).

---

## 11. Historique, journalisation et notifications

Chaque transition importante conserve au minimum l’objet, le code d’état avant/après, l’acteur (humain, système, fournisseur ou IA), la date UTC, la raison ou source, l’identifiant de corrélation et la clé d’idempotence lorsqu’elle existe.

Les journaux ne doivent pas exposer des secrets, tokens Meta, contenus sensibles ou médias non nécessaires. Les preuves et fichiers sont contrôlés par permission et reliés par des références privées. Une suppression/expiration de média suit la politique d’instance sans effacer l’événement métier qui prouve son existence.

Les notifications sont produites par événement après validation métier. Une notification n’est pas l’état faisant autorité. Un échec d’envoi est visible et réessayable sans rejouer l’opération source.

Événements pouvant déclencher une notification selon la configuration : confirmation ou annulation de commande, préparation, affectation ou départ du livreur, incident/report, livraison, paiement vérifié, demande d’intervention et résultat de remise. Chaque règle de notification précise son canal, son destinataire, son template, son consentement requis, sa condition d’envoi et son comportement en échec.

---

## 12. Points configurables et décisions ouvertes

| Sujet | Invariant du socle | Valeur ou décision à confirmer |
| --- | --- | --- |
| RBAC | Toute action est autorisée côté serveur et auditée ; 8 presets livrés (`DEC-001`, `DEC-002` actés socle) | Adaptation des rôles et séparation des tâches par instance |
| Emplacements | Réservation et sortie cohérentes par emplacement (`DEC-003` acté socle : 1 emplacement par défaut + emplacements simples configurables) | Nombre d’emplacements activés au provisionnement de chaque instance |
| Confirmation commande et délai de suivi | Aucune réservation sur brouillon ; réservation créée à `confirmed` sans expiration silencieuse ; confirmation par commercial ou via `confirm_order_from_customer_approval` si activé | Activation de la confirmation client autonome par canal ; seuil d’alerte opérationnelle (en jours) sur commande confirmée non livrée pour arbitrage manuel |
| Hors stock | Blocage normal; dérogation permissionnée et tracée | Comportement de préparation et d’approvisionnement après dérogation |
| Modifications après confirmation | Delta de stock et snapshots traités atomiquement | Champs modifiables par rôle et politique de revalidation client |
| Livraison | 8 codes canoniques (`planned`..`cancelled`), contrôles, preuves configurées et réservation maintenue par défaut sur échec/report | Libellés d’affichage mobiles et motifs d’échec/report par instance |
| Livraison partielle | Quantités réellement remises et restantes sont séparées (`delivery_mission_line`) | Activation et effet sur commande, réservation, encaissement et nouvelle mission (à trancher avant `J4`) |
| Hors-ligne | UUID stable, validation serveur, conflit explicite, aucune confirmation locale (`ADR-0006`, `ADR-0011`) | Extensions éventuelles des opérations autorisées hors-ligne et expiration de cache (`DEC-009`) |
| Paiement déclaré | Séparé du paiement vérifié, du remboursement (`refund`) et de la remise de caisse | Rôles, pièces justificatives, seuils et éventuelle validation distincte selon méthode |
| Relance | Revalidation pré-envoi, consentement, idempotence, arrêt à la réponse | Délais, plages horaires, nombre d’essais, ton et règles par étape |
| Campagne | Approbation humaine, contrôles individuels au moment d’envoyer | Activation dans l’offre/instance, volume, quotas et recette (`DEC-006`) |
| Vocal et image | Fallback explicite; aucune capacité n’est supposée sans fournisseur | Fournisseurs, critères qualité, coût et rétention (`DEC-004`, `DEC-005`, `DEC-012`) |
| Export et finance enrichie | Les paiements restent traçables et séparés de la comptabilité générale | Dépenses, marges et formats avancés dans le périmètre activé (`DEC-007`, `DEC-008`) |

Une décision de configuration ne peut pas supprimer l’idempotence, transformer une déclaration en validation implicite, contourner un opt-out ou permettre à l’IA de contourner un droit.

---

## 13. Critères de recette métier

Les scénarios suivants servent à préparer la recette fonctionnelle. Chaque scénario doit être exécuté avec les permissions et règles d’instance applicables.

1. Deux commerciaux confirment simultanément une commande pour la dernière unité : au plus un réussit sans dérogation.
2. Le serveur détecte un changement de prix après envoi du récapitulatif : l’ancienne confirmation ne confirme pas le nouveau montant.
3. Une commande confirmée est annulée avant livraison : sa réservation est libérée une seule fois et le stock physique ne bouge pas.
4. Une livraison acceptée consomme la réservation et le stock physique atomiquement; le rejeu de l’opération ne répète pas la sortie.
5. Une livraison est envoyée hors-ligne puis la mission est réaffectée avant synchronisation : Tchoply signale un conflit et conserve la saisie locale.
6. Une preuve obligatoire manque : l’état final `delivered` est refusé.
7. Un montant est déclaré par le livreur : il apparaît comme déclaration et n’est pas automatiquement marqué vérifié.
8. Une remise de caisse est validée : les encaissements affectés ne peuvent pas être inclus dans une seconde remise.
9. Une remise présente un écart : le montant, le motif et le validateur sont conservés (`cash_discrepancy`); le paiement client initial reste inchangé.
10. Un webhook WhatsApp est répété : un seul message métier et un seul traitement d’entrée sont visibles.
11. Une demande de désinscription arrive pendant qu’une relance attend dans la file : cette relance ne part pas.
12. Une conversation passe au mode humain pendant que l’IA génère une réponse : aucun message issu de l’ancien job n’est envoyé après la prise en charge.
13. Une IA suggère une remise ou un stock : le serveur refuse toute valeur qui ne provient pas des règles et données validées.
14. Un template WhatsApp requis est indisponible : le système présente l’échec et ne substitue pas silencieusement un texte libre.
15. Une notification échoue après une confirmation de commande : la commande reste confirmée et la demande de notification peut être reprise sans effet de bord métier.
16. Deux contacts dont l’un est en `opt-out` sont fusionnés : le contact résultant conserve l’`opt-out` et bloque les envois marketing.
17. Un livreur est révoqué alors que des opérations attendent en local : la synchronisation sous session révoquée est refusée et tracée.
18. Un écart d’inventaire est soumis sans validation : le stock physique ne change pas tant que l’approbateur autorisé ne valide pas.

### 13.1. Couverture des exigences PRD

| Domaine | Exigences principales couvertes |
| --- | --- |
| Authentification et accès | FR-AUTH-001 à FR-AUTH-004 |
| CRM et fusion contacts | FR-CRM-001 à FR-CRM-008 |
| Catalogue et promotions | FR-CAT-001 à FR-CAT-007 |
| Commande, retours et stock | FR-CMD-001 à FR-CMD-011 ; FR-STK-001 à FR-STK-012 |
| WhatsApp | FR-WHA-001 à FR-WHA-012 |
| Conversations et reprise | FR-CONV-001 à FR-CONV-009 |
| IA et assistance interne | FR-IA-001 à FR-IA-023 |
| Automatisations et relances | FR-AUTO-001 à FR-AUTO-009 |
| Livraison et PWA | FR-LIV-001 à FR-LIV-010 |
| Encaissement, caisse, dépenses et marges | FR-FIN-001 à FR-FIN-011 |
| Imports et portabilité | FR-IMP-001 à FR-IMP-007 |
| Fiabilité, sécurité et hors-ligne | NFR-REL-002 à NFR-REL-004, NFR-SEC, NFR-OFF, NFR-IA |

---

## 14. Documents suivants

- [UX/UI Specification v0.3](../ux/UX_UI_SPECIFICATION.md) traduit ces règles en écrans, actions par rôle, erreurs, confirmations et états de synchronisation.
- [Product Backlog & Implementation Roadmap v1.1](./BACKLOG_AND_IMPLEMENTATION_ROADMAP.md) transforme ces règles en capacités livrables, dépendances et critères de démonstration.
- [QA, Security & Deployment Plan v1.0](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) définit les tests fonctionnels, concurrence, rejeu, sécurité, interruption réseau et reprise.
- Les arbitrages de périmètre ou choix structurants sont consignés dans le PRD et les ADR (`ADR-0001` à `ADR-0011`).

---

## 15. Historique et statut

| Version | Date | Changements |
| --- | --- | --- |
| 0.1 | 20 décembre 2026 | Première spécification candidate des comportements et workflows, alignée sur le PRD, la conception technique et le modèle de données. |
| 0.2 | 21 décembre 2026 | Rétablissement de **Tchoply**, anonymisation complète, alignement exact avec Domain Model v0.3 (`order_status`, `order_return`, `delivery_mission_line`, `cash_discrepancy`), ajout des 8 codes canoniques de mission (`planned`..`cancelled`), règle par défaut de maintien de réservation sur échec/report (`ADR-0009`), articulation sessions/révocation PWA (`ADR-0011`), ajout des workflows manquants (§10 : fusion doublons/opt-out, tarifs/promotions/archivage, inventaires/pertes, imports staging) et couverture complète PRD (§13.1). |
| 0.3 | 26 décembre 2026 | Corrections d’audit : correction de la coquille `ADR-011` → `ADR-0011` (§12), clarification du mécanisme de confirmation autonome client via outil serveur contrôlé `confirm_order_from_customer_approval` (§4.3, §8.5), clarification de la politique sans expiration silencieuse de réservation (§12) et alignement des versions (PRD v1.4, Architecture/Domain Model v0.4, UX/UI v0.3, Backlog v1.1, QA v1.0). |

**Statut : spécification consolidée (v0.3) — prête pour validation finale.** Les paramètres d’instance listés en section 12 restent configurables par entreprise sans remettre en cause les invariants du socle.
