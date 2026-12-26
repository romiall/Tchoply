# TCHOPLY — 04. Modélisation des données

| Attribut | Valeur |
| --- | --- |
| **Produit** | Tchoply |
| **Document** | 04 — Modélisation des données / Domain Model & Database Design |
| **Version** | 0.4 |
| **Statut** | Validé — Référence de modélisation officielle |
| **Date** | 26 décembre 2026 |
| **Niveau documentaire** | Niveau 3 — Modèle métier et données |
| **Référence produit** | [PRD v1.4 validé](../product/PRD.md) |
| **Architecture** | [Architecture & Technical Design Document v0.4 validé](./ARCHITECTURE_AND_TECHNICAL_DESIGN.md) |
| **Vision produit** | [Product Vision & Product Charter v1.3](../product/PRODUCT_VISION_AND_CHARTER.md) |
| **Comportements métier** | [Business Rules & Workflow Specifications v0.3 validé](../product/BUSINESS_RULES_AND_WORKFLOWS.md) |
| **Intrant terrain** | Déploiement pilote anonymisé *(référence terrain)* |

---

## 1. Objet et portée

Ce document propose le modèle de domaine et le schéma relationnel logique de Tchoply. Il précise les objets métier, leurs relations, les données qui font autorité, les états, l’historique et les transactions qui protègent les opérations critiques.

Le modèle est validé comme référence d’implémentation. Il traduit le PRD v1.4, l’architecture v0.4 et les règles métier v0.3, en intégrant les arbitrages socle actés (`DEC-001`–`003`, `DEC-010`, `DEC-013`–`016`) tout en laissant paramétrables les options d’instance et de fournisseurs externes.

Ce document ne définit pas les écrans, les payloads complets de l’API ni les scripts SQL finaux. Les champs ci-dessous forment le contrat de données logique; les migrations préciseront types, index, contraintes SQL et compatibilité au moment de l’implémentation.

### 1.1. Références de périmètre

- Le PRD définit les exigences, priorités et critères d’acceptation.
- Le Charter définit la source de vérité, le déploiement par instance, la propriété du socle et les principes d’intégrité.
- La conception technique v0.4 fixe PostgreSQL par instance, un monolithe modulaire, des sessions PostgreSQL, un temps réel SSE et une PWA synchronisable.
- Les intrants d’un déploiement pilote illustrent un parcours terrain. Les valeurs propres à une entreprise — devise, téléphone, zones, frais, rôles, modes de paiement, preuves et données importées — relèvent exclusivement de la configuration ou de la migration de son instance.

---

## 2. Principes du modèle

1. **Une base métier par instance.** Les tables décrites ici résident dans la base exclusive d’une entreprise. Les tables métier n’ont pas besoin d’un tenant_id commun à plusieurs clients.
2. **PostgreSQL fait autorité.** Les caches d’interface, Redis et le stockage objet ne remplacent jamais l’état métier enregistré dans PostgreSQL.
3. **Les faits financiers et de stock sont traçables.** Les mouvements et déclarations ne sont pas supprimés ou réécrits silencieusement.
4. **Les confirmations sont transactionnelles.** Prix, quantités, droits, réservations, montants et transitions sont recalculés ou contrôlés côté serveur dans une transaction.
5. **Les intégrations sont idempotentes.** Webhooks, commandes répétées et synchronisations hors-ligne utilisent des identifiants stables et des contraintes d’unicité.
6. **Les données client restent exportables.** Les exports préservent les identifiants métier, références et relations nécessaires à leur interprétation.
7. **La configuration reste typée.** Les valeurs métiers fréquentes ont des champs et tables dédiés. JSONB sert aux attributs extensibles bornés et aux payloads techniques versionnés.
8. **Le pilote ne dicte pas le schéma global.** Une règle propre à une entreprise est représentée par une configuration ou une donnée, jamais par une constante codée dans le modèle.

---

## 3. Conventions de stockage

| Sujet | Convention proposée |
| --- | --- |
| Identifiants internes | UUID généré côté application; identifiants externes du fournisseur conservés séparément |
| Temps | Horodatages UTC avec fuseau; fuseau d’affichage configuré par instance |
| Argent | Entier en unités mineures, code devise et exposant de devise; aucune arithmétique monétaire en flottant |
| Quantités | Numérique décimal avec précision validée par unité de mesure; une quantité indivisible doit être entière |
| États | Code stable de domaine et libellé configurable; les transitions restent contrôlées |
| Suppression | Archivage pour les référentiels; mouvements, paiements et historiques conservés |
| JSONB | Attributs produit configurables et payloads externes versionnés, avec politique de rétention |
| Fichiers | Binaire dans le stockage objet privé; métadonnées, taille, empreinte et droits dans PostgreSQL |

Le modèle prend en charge toute devise ISO 4217 configurée par l’instance (y compris les devises à 0 décimale ou à 2 décimales) ainsi que son symbole d’affichage ; aucune devise n’est codée en dur dans le schéma. Les montants d’une commande et de ses paiements conservent le code et l’exposant utilisés lors de l’opération.

---

## 4. Vue relationnelle d’ensemble

Le diagramme présente les principales relations dans une base d’instance. Il omet les liens de configuration et d’audit secondaires pour rester lisible.

~~~mermaid
erDiagram
    USER ||--o{ USER_ROLE : reçoit
    USER ||--o{ USER_SESSION : authentifie
    ROLE ||--o{ USER_ROLE : regroupe
    ROLE ||--o{ ROLE_PERMISSION : accorde
    PERMISSION ||--o{ ROLE_PERMISSION : autorise

    CONTACT ||--o{ CONTACT_IDENTITY : possède
    CONTACT ||--o{ OPPORTUNITY : qualifie
    CONTACT ||--o{ CONVERSATION : échange
    CONTACT ||--o{ SALES_ORDER : achète
    CONVERSATION ||--o{ MESSAGE : contient
    MESSAGE ||--o{ MESSAGE_MEDIA : joint
    MEDIA_ASSET ||--o{ MESSAGE_MEDIA : référence

    PRODUCT_CATEGORY ||--o{ PRODUCT : classe
    PRODUCT ||--|{ PRODUCT_VARIANT : propose
    PRODUCT_VARIANT ||--o{ PRODUCT_PRICE : tarif
    PRODUCT_VARIANT ||--o{ STOCK_BALANCE : stocke
    STOCK_LOCATION ||--o{ STOCK_BALANCE : situe
    PRODUCT_VARIANT ||--o{ STOCK_MOVEMENT : journalise

    SALES_ORDER ||--|{ ORDER_LINE : contient
    PRODUCT_VARIANT ||--o{ ORDER_LINE : vendu
    SALES_ORDER ||--o{ STOCK_RESERVATION : réserve
    STOCK_RESERVATION ||--|{ RESERVATION_LINE : détaille
    SALES_ORDER ||--o{ ORDER_RETURN : retourne
    ORDER_RETURN ||--|{ ORDER_RETURN_LINE : détaille
    SALES_ORDER ||--o{ DELIVERY_MISSION : exécute
    DELIVERY_MISSION ||--|{ DELIVERY_MISSION_LINE : transporte
    DELIVERY_MISSION ||--o{ DELIVERY_PROOF : prouve
    MEDIA_ASSET ||--o{ DELIVERY_PROOF : documente

    SALES_ORDER ||--o{ PAYMENT : règle
    DELIVERY_MISSION ||--o{ PAYMENT : collecte
    PAYMENT ||--o{ REFUND : compense
    CASH_REMITTANCE ||--o{ REMITTANCE_LINE : contient
    PAYMENT ||--o{ REMITTANCE_LINE : remet
    CASH_REMITTANCE ||--o{ CASH_DISCREPANCY : signale

    AUTOMATION_DEFINITION ||--o{ AUTOMATION_EXECUTION : déclenche
    CAMPAIGN ||--o{ CAMPAIGN_RECIPIENT : cible
    CONTACT ||--o{ CAMPAIGN_RECIPIENT : reçoit
    CONVERSATION ||--o{ AI_INTERACTION : assiste
~~~

---

## 5. Catalogue des entités

### 5.1. Instance, configuration et accès

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **company_profile** | nom, identité visuelle, adresse, pays, devise, fuseau, langue | Une ligne principale par base d’instance |
| **instance_setting** | clé stable, valeur typée ou JSONB validé, version | Paramètres métier non secrets; changements audités |
| **module_activation** | module, activation, origine licence/configuration | Désactiver un module masque ses fonctions sans effacer ses données |
| **numbering_rule** | type de document, préfixe, format, période, prochain numéro | Séquence verrouillée en transaction; aucun calcul par maximum existant |
| **delivery_zone** | code, nom, parent, état, frais et règle de calcul | Hiérarchie configurable; la commande conserve les frais appliqués |
| **payment_method** | code, libellé, type, état, mode de confirmation | Un mode de transfert mobile configuré ne signifie pas qu’une API de paiement externe est connectée |
| **pipeline_stage** | code, libellé, ordre, catégorie de résultat | Les libellés sont configurables; les codes de résultat restent interprétables |
| **delivery_status_definition** | code stable, libellé, ordre, terminal, transitions permises | Libellés configurables; graphe d’états contrôlé |
| **proof_requirement** | type, obligation par état de mission, périmètre | Photo, code ou commentaire sont des types configurables |
| **user** | nom, identifiant de connexion, état, profil | Compte propre à l’instance; désactivation bloque les sessions futures |
| **user_session** | utilisateur, jeton haché, création, expiration, révocation, motif, contexte client | Persistée dans PostgreSQL (`ADR-0011`); révocation immédiate garantie |
| **role** | code, libellé, état | Preset modifiable; pas de liste de rôles codée en dur |
| **permission** | module, action, portée | Codes contrôlés par le socle, affectés par configuration RBAC |
| **user_role** | utilisateur, rôle, dates | Clé unique utilisateur/rôle |
| **role_permission** | rôle, permission, portée autorisée | Clé unique rôle/permission/portée |
| **audit_event** | acteur, action, entité, avant/après expurgé, date, corrélation | Append-only; certaines références d’entité sont polymorphes |

La configuration des comptes Meta, fournisseurs IA et stockage objet comporte un identifiant de secret ou de credential, jamais la valeur brute du secret en clair dans ces tables. Les mots de passe résident sous forme de hachage adaptatif dans le domaine d’identité.

La proposition pilote présente sept rôles; le PRD propose huit presets. Les utilisateurs, rôles et permissions sont modélisés séparément pour permettre leur mapping sans imposer le même nombre de rôles aux autres instances.

### 5.2. Contacts et opportunités

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **contact** | nom, type, état prospect/client/archivé, champs extensibles, dates | L’historique commercial survit au passage prospect-client |
| **contact_identity** | type, valeur originale, valeur normalisée, vérifiée, principale | Plusieurs numéros ou identifiants par contact; rapprochement avant création |
| **acquisition_source** | code, libellé, canal, état | WhatsApp direct, recommandation ou source configurée |
| **contact_source_event** | contact, source, conversation/import, référence externe, date | Conserve l’origine et les corrections d’attribution |
| **opportunity** | contact, étape, responsable, valeur estimée, dates, état | Plusieurs opportunités peuvent concerner un contact |
| **opportunity_stage_history** | ancienne/nouvelle étape, acteur, motif, date | Historique append-only des changements |
| **contact_assignment_history** | contact/opportunité, ancien/nouveau commercial, acteur, date | Permet de reconstruire les affectations |
| **contact_note** | contact, auteur, texte, visibilité, date | Note interne, jamais transformée en message client |
| **follow_up** | contact ou opportunité, échéance, état, canal, propriétaire | Relance individuelle; campagne distincte |
| **contact_tag** | contact, tag configurable, acteur, date | Segmentation simple; filtres avancés en V1 Extended |
| **contact_merge** | contact source, contact cible, acteur, motif, date | L’identité source est conservée comme alias; historiques non supprimés |

La normalisation d’un numéro suit l’indicatif pays et la règle internationale configurés par l’instance, sans constante géographique codée dans le schéma. Un identifiant partagé ou ambigu déclenche un rapprochement manuel plutôt qu’une fusion automatique destructive.

### 5.3. Conversations, messages et consentement

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **channel_integration** | canal, compte/numéro, état, référence de credential, version API | Identifiants propres à l’instance; secrets hors table |
| **conversation** | contact, intégration, état de cycle, mode de prise en charge, priorité, affecté, dernière entrée | Mode IA/humain distinct de l’état ouverte/résolue |
| **conversation_assignment_history** | conversation, ancien/nouveau responsable, acteur, date | Journal de transfert et d’affectation |
| **conversation_event** | état/mode précédent et suivant, acteur, raison, version | Audit de pause, reprise humaine et reprise IA |
| **message** | conversation, sens, auteur, origine, texte, ID fournisseur, dates | Entrées/sorties chronologiques; note interne séparée |
| **message_status_event** | message, état fournisseur, date, référence webhook | Append-only; état courant dérivable |
| **conversation_note** | conversation, auteur, texte, date | Jamais transmis au client; permission distincte |
| **media_asset** | clé objet, type MIME, taille, empreinte, état, dates, rétention | Objet privé; accès contrôlé par l’API |
| **message_media** | message, média, rôle, ordre | Plusieurs médias par message |
| **message_template** | canal, référence fournisseur, langue, catégorie, statut | Statuts Meta et internes conservés |
| **communication_consent** | contact, canal, finalité, état courant, source, date | Clé unique contact/canal/finalité; inconnu ne vaut pas consentement marketing |
| **consent_event** | ancien/nouvel état, preuve/source, acteur, date | Append-only; l’opt-out bloque les envois concernés |

WhatsApp ne fournit pas nécessairement un identifiant de conversation métier. Tchoply crée ses propres fils internes à partir de l’identité de canal et du contact. La fenêtre de service et les références de message fournisseur sont conservées pour appliquer les règles d’envoi; les statuts fournisseur viennent de l’API externe.

### 5.4. Catalogue et tarifs

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **product_category** | nom, code, parent, ordre, état | Arbre facultatif |
| **product** | référence, nom, description, catégorie, état, attributs configurables | Archivage; exclusion des nouvelles commandes par défaut |
| **product_variant** | produit, SKU, unité, attributs configurables, état | Un produit sans variante explicite possède une variante par défaut stockable |
| **product_price** | variante, type vente/promo/coût, montant, période, auteur | Tarif versionné; une seule valeur active applicable |
| **product_media** | produit ou variante, média, ordre, usage | Image produit, garantie ou documentation selon configuration |

Les variantes simples ont une entité dédiée pour que catalogue, prix, stock et commande pointent vers une référence vendable unique. Les attributs flexibles (par exemple puissance ou capacité) utilisent JSONB validé par la configuration du catalogue. La profondeur des variantes reste l’arbitrage DEC-016; lots, numéros de série et nomenclatures complexes ne sont pas requis par le V1.

Un prix courant n’est jamais recopié depuis le navigateur ou l’IA. Lorsqu’un prix change, un nouveau tarif est ajouté avec sa période d’effet. Les droits d’accès aux prix de coût sont distincts des droits sur les prix de vente.

### 5.5. Stocks et inventaires

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **stock_location** | code, libellé, type, état, zone éventuelle | Plusieurs emplacements possibles; un seul peut être activé au départ |
| **stock_balance** | variante, emplacement, quantité physique, quantité réservée, version | Projection maintenue en transaction; unicité variante/emplacement |
| **stock_movement** | variante, emplacement, type, delta physique/réservé, motif, acteur, date, source | Journal append-only |
| **stock_reservation** | commande, état, dates, dérogation et approbateur éventuels | Réservation libérée ou consommée par les transitions autorisées |
| **reservation_line** | réservation, ligne de commande, variante, emplacement, quantité | Quantité affectée par référence stockable |
| **inventory_count** | emplacement, état, auteur, dates, approbateur | Écarts validés avant écriture |
| **inventory_count_line** | inventaire, variante, quantité système, quantité comptée, écart | Toute correction produit un mouvement |

Le journal de mouvements est la source historique des changements. Le solde est une projection de lecture mise à jour dans la même transaction que le journal; il peut être rapproché ou recalculé. Une mutation directe du solde sans mouvement est interdite.

| Type de mouvement | Delta physique | Delta réservé | Effet |
| --- | ---: | ---: | --- |
| Entrée | positif | 0 | Augmente la quantité présente |
| Sortie définitive/livraison | négatif | négatif | Consomme la réservation et diminue le stock physique atomiquement |
| Réservation | 0 | positif | Réduit la disponibilité sans diminuer le stock physique |
| Libération | 0 | négatif | Rend disponible une quantité non sortie |
| Retour | positif après validation | 0 | Réintègre une quantité contrôlée; toute nouvelle réservation est enregistrée séparément |
| Perte | négatif | 0 | Enregistre une perte avec motif et permission |
| Ajustement | positif ou négatif | 0 | Correction approuvée avec motif |

La disponibilité est calculée selon le PRD : quantité physique moins quantité réservée. En configuration normale, une réservation supérieure au disponible échoue. Une dérogation n’est possible que si l’instance l’autorise et que l’acteur possède la permission; elle est enregistrée sur la réservation et dans l’audit.

### 5.6. Commandes, retours et numérotation

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **sales_order** | contact, conversation source facultative, numéro, état (`order_status`), état retour (`none \| partial \| full`), devise, totaux, adresse/frais snapshot, créateur, version | Toujours rattachée à un contact |
| **order_line** | commande, variante, quantité, prix snapshot, remise, total, coût snapshot facultatif | Snapshot indépendant du tarif catalogue courant |
| **order_transition** | commande, ancien/nouvel état, acteur/processus, motif, date, version | Journal append-only et contrôle des transitions |
| **order_return** | commande, état (`requested \| inspected \| restocked \| rejected`), motif, créateur, validateur, dates | Dossier de retour post-livraison ; ne supprime jamais la commande ni la sortie initiale |
| **order_return_line** | retour, ligne de commande, variante, quantité retournée, état du bien, décision remise en stock, lien `stock_movement` | Mouvement physique positif écrit uniquement après validation de l’état du bien |
| **quote** *(V1 Extended)* | contact, numéro dédié, état (`draft \| sent \| accepted \| expired \| converted \| cancelled`), date de validité, devise, totaux | Cycle formel de devis dédié (`FR-CMD-011`) ; la conversion en commande relit tarifs et stocks courants si expiré |
| **quote_line** *(V1 Extended)* | devis, variante, quantité, prix proposé, remise, total | Lignes rattachées à un devis formel |

> **Numérotation :** les séquences atomiques de commandes, retours et devis s’appuient sur l’entité `numbering_rule` définie en §5.1 (module `M02` Configuration d’instance).

Le récapitulatif préparatoire peut être enregistré en brouillon (`draft` / `awaiting_confirmation`). Le cycle formel de devis dédié (`quote` / `quote_line`) relève du V1 Extended (`FR-CMD-011`). La commande conserve prix, remises, frais, adresse et devise appliqués à la confirmation. Une modification après confirmation crée une transition et recalcule les réservations dans la même transaction.

Les formats `ORD-2026-000001`, les périodes et les préfixes sont des paramètres d’instance. Le numéro n’est pas obtenu par `MAX(order_number)+1`; le compteur est incrémenté atomiquement afin d’éviter les doublons concurrents.

### 5.7. Livraisons et preuves

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **delivery_mission** | commande, état (`mission_status`), zone/adresse snapshot, livreur courant, version, dates | Une commande peut avoir plusieurs missions de reprise ou re-livraison |
| **delivery_mission_line** | mission, ligne de commande, variante, quantité planifiée, quantité remise, quantité refusée/manquante | Permet le contrôle des quantités remises et la gestion des livraisons partielles |
| **mission_assignment_history** | mission, ancien/nouveau livreur, acteur, motif, date | Historique d’affectation |
| **mission_transition** | mission, état précédent/suivant, acteur, origine online/offline, date, UUID local | Transition rejouable sans doublon |
| **delivery_proof** | mission, type, média ou valeur de code, auteur, capture/upload, validation | Respecte les preuves configurées |
| **delivery_incident** | mission, motif, description, acteur, date, résolution | Un échec maintient la réservation par défaut jusqu’à décision explicite |

Les huit codes de domaine de mission (`planned`, `assigned`, `in_transit`, `arrived`, `delivered`, `failed`, `rescheduled`, `cancelled`) et leurs transitions sont contrôlés par la machine d’état (alignés avec Business Rules & Workflows v0.3 §5.2). Les libellés mobiles affichés restent configurables par instance.

### 5.8. Encaissements, remises, remboursements et dépenses

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **payment** | commande, mission facultative, méthode, montant, devise, déclarant, référence, état | Déclaration distincte de vérification et de paiement API |
| **payment_transition** | ancien/nouvel état, acteur, motif, date | Trace vérifications, rejets et corrections |
| **refund** | commande, paiement ou retour lié, montant positif, devise, méthode, motif, état, auteur, validateur | Écriture financière compensatoire ou remboursement explicite ; aucun montant négatif sur `payment` |
| **cash_remittance** | livreur, période, montant attendu, montant déclaré, montant vérifié, état, receveur, validateur | Séparation des responsabilités selon permissions |
| **remittance_line** | remise, paiement, montant alloué | Un paiement ne peut pas être rapproché au-delà de son montant |
| **cash_discrepancy** | remise, montant attendu, montant constaté, écart, motif, état (`open \| resolved`), auteur résolution, preuve/écriture de clôture | Trace et clôture les écarts de caisse sans altérer le paiement client |
| **expense** | montant, devise, catégorie, justificatif facultatif (`media_asset`), auteur, date, motif | Activée si le périmètre V1 Extended est retenu |

Les modes de paiement observés (espèces, transfert mobile, virement ou autre moyen local) sont des valeurs configurées par instance. Le V1 enregistre une déclaration et sa vérification; il ne suppose pas qu’un transfert mobile est confirmé par API. Une future intégration peut associer une référence externe unique.

Les marges sont dérivées des snapshots de vente et des coûts disponibles. Un coût manquant produit une marge inconnue; il n’est pas remplacé par zéro.

### 5.9. Automatisations, campagnes et IA

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **automation_definition** | événement, conditions versionnées, action autorisée, état, créateur | Catalogue borné d’actions; modification versionnée |
| **automation_execution** | définition/version, événement source, état, essais, résultat, dates | Unicité définition/version/événement/action |
| **campaign** | audience/critères, template, créateur, approbateur, état, calendrier | Toute campagne groupée requiert validation humaine |
| **campaign_recipient** | campagne, contact, état d’envoi, consentement snapshot, message fournisseur | Opt-out actuel revérifié immédiatement avant l’envoi |
| **ai_configuration** | catégorie (`text \| voice \| media \| tools`), fournisseur primaire, modèle primaire, fournisseur/modèle de fallback, état d’activation, plafond budgétaire, seuils d’alerte, référence de secret | Une configuration par catégorie/instance; secrets hors table |
| **ai_prompt_profile** | version, instructions métier, ton de communication, FAQ / base de référence, règles d’escalade, actions autorisées, auteur, dates | Versionnée et éditable sans modification de code ; référencée par chaque `ai_interaction` |
| **ai_interaction** | conversation, message source, catégorie, profil prompt, fournisseur/modèle, état, coût, dates | Trace l’appel et fallback; conservation des contenus limitée |
| **ai_tool_call** | interaction, outil autorisé, résultat, validation, acteur | Arguments expurgés ou empreinte; aucun accès direct à la base |

Les campagnes, analyses avancées et exports enrichis sont V1 Extended dans le socle. Leur activation reste un paramètre propre à chaque instance.

### 5.10. Intégrations, imports et événements techniques

| Entité | Données principales | Règles et relations |
| --- | --- | --- |
| **webhook_inbox** | intégration, fournisseur, identifiant événement/message, empreinte, état, dates | Unique par intégration et ID externe |
| **outbox_event** | agrégat, type/version, payload expurgé, état, essais | Écrit dans la transaction métier; dispatch après commit |
| **idempotency_record** | portée, clé, empreinte de requête, état/réponse, expiration | Même requête renvoie le résultat initial; payload différent refusé |
| **import_batch** | type, fichier/empreinte, version mapping, état, compteurs, auteur | Générique, sans dépendance à un logiciel externe particulier dans le socle |
| **import_row** | batch, numéro, données staging, erreurs, état | Ligne intégrée une fois; rapport conservé |
| **export_job** | demandeur, filtre, format, état, média résultat, expiration | Permission vérifiée à la demande et au téléchargement |

Le payload externe brut d’un webhook n’est pas une donnée de domaine. Il peut être purgé après normalisation et diagnostic selon la rétention configurée. Les événements métier de l’outbox portent un type stable et une version de schéma.

---

## 6. États et transitions

Les machines ci-dessous décrivent le socle et sont alignées sur [Business Rules & Workflow Specifications v0.3](../product/BUSINESS_RULES_AND_WORKFLOWS.md). Les libellés visibles peuvent être configurés. Une configuration ne peut pas ajouter une transition qui contourne le stock, les droits ou une validation.

### 6.1. Commande et réservation

~~~mermaid
stateDiagram-v2
    [*] --> draft
    draft --> awaiting_confirmation : récapitulatif prêt
    draft --> cancelled : abandon autorisé
    awaiting_confirmation --> draft : modification / révision
    awaiting_confirmation --> confirmed : confirmation et contrôles serveur
    awaiting_confirmation --> cancelled : abandon autorisé
    confirmed --> preparing : prise en charge stock
    confirmed --> cancelled : libération réservation
    preparing --> ready : préparation terminée
    preparing --> cancelled : libération réservation
    ready --> in_delivery : mission démarrée
    ready --> cancelled : libération réservation
    in_delivery --> delivered : livraison acceptée et sortie stock atomique
    in_delivery --> delivery_issue : incident, échec ou report
    delivery_issue --> ready : retour préparation / reprogrammation
    delivery_issue --> in_delivery : nouvelle tentative ou réaffectation
    delivery_issue --> cancelled : annulation autorisée et libération réservation
~~~

> **Retours post-livraison :** `delivered` est l’état d’exécution final de la commande. Tout retour après livraison est traité par un dossier dédié (`order_return` / `order_return_line`) qui met à jour l’indicateur `sales_order.return_status` (`none | partial | full`) et génère un mouvement compensatoire après contrôle qualité, sans réécrire la sortie initiale ni annuler la commande.

| État réservation | Entrée | Sortie |
| --- | --- | --- |
| Active | Commande confirmée; quantité disponible ou dérogation approuvée | Consommée à la livraison; libérée par annulation ou changement autorisé |
| Consommée | Sortie définitive validée | État final; retour traité par `order_return` et mouvement compensatoire |
| Libérée | Commande annulée ou réservation modifiée | État final |

Le statut de stock n’est pas déduit du seul statut de commande. La transition et les mouvements associés sont persistés atomiquement.

### 6.2. Mission de livraison

Le modèle utilise les huit codes de domaine canoniques alignés avec Business Rules & Workflows v0.3 : `planned`, `assigned`, `in_transit`, `arrived`, `delivered`, `failed`, `rescheduled` et `cancelled`. Les libellés mobiles affichés peuvent varier par instance, mais les codes et transitions permises restent contrôlés côté serveur.

| Transition | Préconditions | Effets atomiques |
| --- | --- | --- |
| `planned` → `assigned` | Commande éligible, mission non annulée, responsable autorisé | Historiser l’affectation et émettre l’événement |
| `assigned` → `in_transit` | Livreur affecté et mission active | Ajouter transition, passer la commande à `in_delivery` si requis, notification optionnelle |
| `in_transit` → `arrived` | Livreur affecté | Ajouter transition et horodatage d’arrivée |
| `arrived` / `in_transit` → `delivered` | Quantités par ligne vérifiées, preuves exigées présentes | Confirmer mission, consommer réservation et stock atomiquement, enregistrer encaissement déclaré éventuel |
| `in_transit` / `arrived` → `failed` | Motif configuré requis | Enregistrer incident, passer commande en `delivery_issue`, **maintenir la réservation par défaut** |
| `failed` → `rescheduled` | Responsable autorisé et nouvelle date / réaffectation | Conserver l’historique et maintenir la réservation jusqu’à livraison ou annulation explicite |
| Non terminée → `cancelled` | Responsable autorisé et motif | Clôturer la mission ; la commande passe ou reste en `delivery_issue`/`ready` jusqu’à reprogrammation ou annulation explicite |

> **Règle par défaut sur échec ou report (`ADR-0009`) :** Un échec (`failed`) ou un report (`rescheduled`) maintient la réservation active par défaut afin de protéger la commande pendant sa reprogrammation ; la réservation n’est libérée que sur annulation ou réduction explicite et autorisée de la commande.

### 6.3. Conversation et prise en charge

Le cycle et le mode de prise en charge sont deux dimensions.

| Dimension | Valeurs proposées |
| --- | --- |
| Cycle | Nouvelle, ouverte, en attente, résolue, fermée |
| Mode | IA active, prise en charge humaine, pause IA |
| Affectation | Utilisateur ou équipe autorisée; historique distinct |
| Priorité | Valeur configurable, notamment normale ou urgente |

À la reprise humaine, le backend incrémente la version de prise en charge. Tout job IA porte la version observée au démarrage. Avant envoi, le worker relit la conversation et compare mode/version; une réponse périmée est annulée, même si le fournisseur a déjà répondu.

### 6.4. Paiement, remise et dépense

| Objet | Codes canoniques (`snake_case`) et libellés | Règle |
| --- | --- | --- |
| Paiement (`payment`) | `declared` (déclaré), `verified` (vérifié), `rejected` (rejeté), `compensated` (annulé par écriture compensatoire) | La déclaration terrain n’est pas la validation financière finale |
| Remise de caisse (`cash_remittance`) | `draft` (brouillon), `submitted` (soumise), `under_review` (en vérification), `validated` (validée), `validated_with_discrepancy` (validée avec écart), `rejected` (rejetée) | Un acteur autorisé vérifie ; un écart crée une entrée `cash_discrepancy` (`open \| resolved`) conservant montant attendu et montant constaté |
| Dépense (`expense`) | `draft` (brouillon), `validated` (validée), `compensated` (annulée par compensation) | Activée si le périmètre V1 Extended est retenu |

Les règles peuvent interdire au livreur de valider sa remise. Un paiement déclaré ne peut pas être alloué à plusieurs remises au-delà du montant enregistré.

### 6.5. Import, automatisation, campagne et IA

| Objet | Codes canoniques (`snake_case`) et libellés |
| --- | --- |
| Import (`import_batch`) | `created` (créé), `previewed` (prévisualisé), `validated` (validé), `processing` (en traitement), `completed` (terminé), `completed_with_rejections` (terminé avec rejets), `failed` (échoué), `cancelled` (annulé) |
| Exécution d’automatisation (`automation_execution`) | `pending` (en attente), `running` (en cours), `succeeded` (réussie), `skipped` (ignorée avec motif), `retryable` (réessayable), `failed` (échec définitif), `cancelled` (annulée) |
| Campagne (`campaign`) | `draft` (brouillon), `audience_ready` (audience préparée), `pending_approval` (en approbation), `approved` (approuvée), `sending` (en envoi), `completed` (terminée), `paused` (suspendue), `cancelled` (annulée) |
| Interaction IA (`ai_interaction`) | `requested` (demandée), `running` (en cours), `completed` (terminée), `fallback` (mode dégradé), `failed` (échouée), `cancelled_by_takeover` (annulée par reprise humaine) |

L’approbation de campagne conserve approbateur et date. Le worker vérifie consentement et désinscription actuelle avant chaque envoi.

---

## 7. Relations cardinales et règles d’intégrité

### 7.1. Relations importantes

- Un contact possède plusieurs identités, opportunités, conversations, commandes, notes, relances et événements de consentement.
- Une conversation appartient à un contact et à une intégration de canal; elle contient messages, notes et interactions IA.
- Une commande appartient à un contact, contient au moins une ligne et peut provenir d’une conversation.
- Une ligne pointe vers une variante vendable et conserve un snapshot du prix appliqué.
- Une commande confirmée peut avoir une réservation composée de lignes par variante et emplacement.
- Une mission appartient à une commande; elle a un historique d’affectation, des transitions, preuves, incidents et paiements déclarés.
- Un produit possède une ou plusieurs variantes; chaque variante peut avoir des prix versionnés et des soldes dans plusieurs emplacements.
- Une remise contient des allocations de paiements déclarés; l’allocation évite le double rapprochement.
- Les événements d’audit, outbox et idempotence se rattachent aux opérations sans remplacer les entités métier.

### 7.2. Contraintes d’unicité

| Périmètre | Unicité |
| --- | --- |
| Utilisateur | Identifiant de connexion normalisé unique dans l’instance |
| Identité contact | Type et identifiant normalisé uniques lorsqu’ils sont confirmés et non fusionnés |
| Variante produit | Référence/SKU unique dans l’instance |
| Prix courant | Au plus un prix actif par variante, type et période applicable |
| Balance stock | Une ligne par variante et emplacement |
| Mouvement stock | UUID d’opération source unique pour un mouvement externe ou rejouable |
| Numéro de commande | Unique dans l’instance, y compris après archivage |
| Réservation active | Une allocation active par commande/ligne/variante/emplacement |
| Message externe | ID fournisseur unique dans l’intégration concernée |
| Webhook | ID d’événement fournisseur unique par intégration |
| Consentement courant | Un état courant par contact/canal/finalité; historique multiple |
| Automatisation | Une action logique par définition/version/événement source |
| Opération PWA | UUID local unique par instance et type d’opération |

Une identité contact peut être ambiguë lorsqu’un téléphone est partagé. Une collision provoque un rapprochement; le système ne supprime pas une fiche pour satisfaire automatiquement l’index.

### 7.3. Contraintes de valeur et clés étrangères

- Quantités de commande, réservation et mouvement respectent la précision de l’unité configurée.
- Une quantité de commande est strictement positive; une correction de stock utilise un mouvement signé avec motif.
- Un montant de paiement entrant ne peut pas être négatif. Un remboursement est une opération distincte.
- Frais, remises et totaux sont recalculés côté serveur et vérifiés avant enregistrement.
- Les lignes et paiements d’une commande utilisent sa devise snapshot.
- Une période de prix promotionnel a une date de début antérieure à la date de fin, lorsqu’elle est bornée.
- Preuves et lignes d’inventaire appartiennent à leur mission/inventaire.
- La suppression physique des commandes confirmées, mouvements, paiements et remises est refusée.
- Les liens vers un utilisateur désactivé restent lisibles dans les historiques.

Les contraintes SQL simples sont déclarées dans PostgreSQL. Les règles qui nécessitent plusieurs agrégats, le consentement courant ou des permissions sont vérifiées dans la transaction métier.

---

## 8. Transactions critiques

Toutes les écritures du navigateur, worker ou IA passent par les cas d’usage serveur. Chaque opération ci-dessous constitue une unité atomique par agrégat.

### 8.1. Confirmer une commande et réserver le stock

Dans une seule transaction PostgreSQL :

1. Vérifier la clé d’idempotence, les droits et l’état de commande.
2. Relire produits, tarifs/promotion actifs, frais et devise.
3. Verrouiller les soldes concernés dans un ordre stable.
4. Vérifier disponible, emplacement et éventuelle dérogation autorisée.
5. Allouer le numéro par compteur atomique.
6. Écrire les snapshots des lignes, frais, remises et totaux calculés côté serveur.
7. Créer réservation/lignes, mouvement de réserve et mise à jour du solde de projection.
8. Passer la commande à confirmée, écrire transition et audit.
9. Ajouter les événements outbox de notification/automatisation.
10. Valider la transaction puis mettre les effets externes en file.

Une erreur annule l’unité. Deux confirmations concurrentes sur la dernière unité ne peuvent pas toutes les deux réussir.

### 8.2. Confirmer une livraison en ligne ou synchronisée

Pour une opération terrain munie d’un UUID local :

1. Insérer ou retrouver la clé d’idempotence; refuser une clé réutilisée avec un autre payload.
2. Vérifier utilisateur, mission, affectation, version, statut et preuves.
3. Ajouter transition et preuves.
4. Si la mission devient livrée, consommer une fois la réservation et écrire le mouvement physique de sortie.
5. Créer une déclaration d’encaissement si un montant est fourni; ne pas la marquer vérifiée automatiquement.
6. Ajouter outbox et marquer l’opération acceptée.
7. Retourner un résultat par opération : confirmé, déjà traité, refusé avec cause métier ou conflit.

Un lot PWA peut contenir plusieurs opérations. Chaque opération est atomique et le lot peut retourner des résultats mixtes; la PWA retire seulement les opérations confirmées. Une preuve encore locale est marquée en attente et n’est pas présentée comme reçue par le serveur.

### 8.3. Vérifier une remise de caisse

Dans une transaction, vérifier permission et état soumis, verrouiller remise et paiements alloués, vérifier qu’aucun montant n’est déjà remis au-delà du disponible, enregistrer montant vérifié et écart, écrire transition/audit, puis publier l’événement de caisse. Un validateur distinct du livreur est requis si la règle de séparation des tâches l’impose.

### 8.4. Traiter un webhook ou envoyer un message

- **Webhook :** persister l’entrée dans l’inbox; contrainte d’unicité par ID externe; normaliser les événements et écrire l’outbox dans la transaction métier. Une répétition renvoie un état stable.
- **Envoi :** créer une demande persistée et idempotente; revérifier fenêtre Meta, template, consentement et opt-out avant l’envoi; conserver ID fournisseur et statuts reçus.
- Une panne Redis ou fournisseur ne perd pas la demande métier déjà enregistrée.

### 8.5. Importer des données

L’import commence en staging. Champs, doublons et références sont validés avant intégration. Chaque ligne conserve état et erreurs. Une ligne valide est appliquée dans une transaction cohérente; un échec ne laisse pas de demi-entité. Le rapport peut indiquer succès et rejets ensemble. Les transformations propres à un outil historique externe relèvent d’un mapping d’instance, jamais d’une règle codée dans le module générique.

---

## 9. Historique, audit et événements

### 9.1. État courant et historique

Les tables principales exposent l’état courant pour l’usage quotidien. Des tables append-only enregistrent transitions et changements sensibles. Les historiques ne sont pas des copies complètes de chaque table à chaque modification.

Les entités ayant un historique de domaine explicite sont :

- Statut et affectation de contact/opportunité.
- État, prise en charge et affectation de conversation.
- Statuts de message retournés par le canal.
- Prix et périodes d’effet.
- Mouvements, réservations et ajustements de stock.
- Numérotation et transitions de commande.
- Affectation, transitions, preuves et incidents de mission.
- Déclarations, validations, rejets et écarts de paiement/remise.
- Consentement et opt-out.
- Exécutions d’automatisation/campagne et interactions/outils IA.
- Changements de configuration, rôles et permissions.

### 9.2. Journal d’audit

L’audit conserve l’acteur, son type (utilisateur, worker, intégration), l’action, l’entité, la date UTC, le motif éventuel, l’identifiant de corrélation et un diff expurgé. Secrets, jetons, mots de passe, contenus vocaux bruts et payloads complets des fournisseurs sont exclus.

Une correction produit une nouvelle écriture compensatoire avec référence à l’opération initiale. Les utilisateurs d’exploitation ne modifient pas l’historique directement.

### 9.3. Inbox, outbox et jobs

L’inbox garde les événements externes et leur résultat de traitement. L’outbox est écrite avec la mutation métier et peut être transmise plusieurs fois. Les exécutions d’automatisation et jobs donnent le suivi. La déduplication côté consommateur complète la file.

Les événements persistés portent un type stable, une version de schéma, un agrégat, un identifiant unique et un contenu minimal. Une mise à jour gère explicitement les versions encore en file.

---

## 10. Cohérence entre les modules

| Situation | Source faisant autorité | Données dérivées |
| --- | --- | --- |
| Prix annoncé | Tarif actif et configuration catalogue PostgreSQL | Réponse IA, panier affiché |
| Stock disponible | Mouvements et solde de projection transactionnel | Alertes, tableau de bord, réponse IA |
| Total de commande | Snapshots des lignes et calcul serveur | Conversation, notification, rapport |
| Livraison | Transition acceptée par le serveur | Statut commande et notification |
| Paiement | Déclaration/validation et devise snapshot | Solde dû, indicateur d’encaissement |
| Consentement | État courant et historique | Audience campagne, autorisation d’envoi |
| Présentation IA | Données accessibles via services métier | Suggestion; aucune écriture sans cas d’usage autorisé |
| Rapport | Entités sources filtrées par permission | Résultat calculé et export |

Les caches et index peuvent être reconstruits. Une donnée de rapport n’est jamais corrigée directement depuis son écran; l’entité source est mise à jour par un cas d’usage audité.

---

## 11. Index, verrous et lecture

Index à prévoir au minimum :

- Recherche contact par identité normalisée, nom et propriétaire autorisé.
- Conversation par état, affectation, priorité et dernière activité.
- Message par conversation/date et ID fournisseur.
- Catalogue par SKU, nom normalisé, catégorie et état.
- Stock par variante/emplacement et alertes sous seuil.
- Commandes par numéro, contact, état, dates et affectation.
- Missions par livreur, état, date prévue et zone.
- Paiements/remises par état, livreur, commande et période.
- Inbox, outbox et jobs par état, date de prochain essai et agrégat.

Les recherches et rapports utilisent pagination, filtres et index adaptés. Les transactions de vente ne sont pas bloquées par les rapports coûteux.

Pour le stock, la transaction verrouille les soldes de variantes/emplacements dans un ordre stable et recalcule le disponible sous verrou. Une version optimiste peut être exposée à l’API; le contrôle final demeure une contrainte transactionnelle PostgreSQL. Les collisions sont reprises ou renvoyées comme conflit contrôlé.

---

## 12. Archivage, portabilité et protection

- Les contacts peuvent être archivés ou fusionnés avec conservation des historiques.
- Les produits désactivés restent visibles dans les anciennes commandes mais ne sont pas sélectionnables par défaut.
- Commandes, paiements, mouvements et audits sont conservés selon la politique de l’instance; corrections et retours sont de nouvelles opérations.
- Les médias sont isolés, rattachés par identifiant opaque, accessibles par autorisation et supprimés selon la configuration.
- Les exports incluent données métier, clés de relation, événements nécessaires à l’interprétation et manifeste des médias autorisés.
- La permission est vérifiée à la création d’un export et au téléchargement.
- La PWA ne conserve que les missions et preuves nécessaires; les données locales sont purgées après confirmation, déconnexion ou révocation connue.
- Les sauvegardes sont chiffrées et séparées de l’environnement source. Les objectifs de reprise restent à décider.

Les durées de conservation, demandes de suppression/anonymisation et responsabilités des fournisseurs seront précisées dans le document sécurité et exploitation.

---

## 13. Migration et évolution du schéma

Les migrations PostgreSQL sont versionnées avec le code et exécutées par instance. Le registre des migrations note version, nom, date de réussite et release associée. Une migration appliquée est immuable; une correction crée une migration suivante.

Les changements utilisent autant que possible les étapes expand/contract : ajouter les structures, déployer du code compatible, migrer les données, puis retirer l’ancien format lors d’une release ultérieure. Les sauvegardes précèdent les migrations sensibles. Toute migration destructive documente restauration ou correction et conditions de retour arrière.

Les migrations d’import client sont distinctes des migrations du schéma. Le mapping d’un outil source externe produit un batch générique; source, mapping, empreinte du fichier et rapport sont auditables.

---

## 14. Décisions du modèle à confirmer

| ID | Décision | Proposition du modèle | Confirmation attendue |
| --- | --- | --- | --- |
| DEC-003 | Emplacements de stock | **Acté (socle) :** modèle multi-emplacement actif dès le V1 Core (`stock_location`) avec 1 emplacement par défaut et activation simple d’emplacements supplémentaires sans transferts complexes | Paramétrage par instance au provisionnement |
| DEC-004 | Vocal | Média audio obligatoire et consultable; transcription via IA conditionnée | Valider fournisseur, qualité, rétention et critère de recette avant `J3` |
| DEC-005 | Image | Média reçu et consultable; analyse sémantique facultative | Définir l’usage attendu pour les images lors d’un déploiement |
| DEC-006 | Campagnes | Campagne, destinataires, approbation et recontrôle du consentement modélisés | Confirmer calendrier d’activation V1 Extended |
| DEC-007 | Dépenses/marges | Entités séparées des paiements; calcul basé sur coûts renseignés | Confirmer profondeur du périmètre activé |
| DEC-008 | Exports | Modèle d’export asynchrone, format configurable | Confirmer Excel/PDF et rapports activés |
| DEC-009 | Hors-ligne | UUID, révision mission, opérations idempotentes et résolution par conflit | Confirmer extensions offline éventuelles avant `J4` |
| DEC-016 | Variantes | **Acté (socle) :** produit parent + variantes simples à 1 niveau d’attributs JSONB + SKU/prix/stock par variante (variante par défaut transparente) | Aucune refonte requise pour le V1 |
| DEC-017 | Import | Batch staging générique avec mapping | Fixer formats d’import source et normalisation sans code client permanent |

### 14.1. Décisions de stockage actées (ADR)

Les décisions structurantes du modèle sont désormais actées :

- Journal append-only des mouvements de stock avec solde de lecture maintenu dans la même transaction ([ADR-0009](../adr/ADR-0009-journal-stock-et-reservations.md)).
- Sessions serveur persistées dans PostgreSQL (`user_session`) avec révocation immédiate et compatibilité PWA hors-ligne ([ADR-0011](../adr/ADR-0011-sessions-postgresql.md)).
- Diffusion d’événements temps réel par SSE avec rattrapage REST ([ADR-0010](../adr/ADR-0010-temps-reel-sse.md)).
- Snapshot des tarifs, frais et montants sur la commande confirmée.
- Identifiants d’idempotence persistés pour webhooks, opérations PWA et commandes critiques.
- Historique explicite des transitions pour commande, retour, mission, conversation, paiement, remboursement, remise et écart.
- Montants entiers en unités mineures avec code devise ISO et exposant.

Ces propositions établissent les garde-fous du V1 sans fermer les décisions de périmètre du pilote.

---

## 15. Critères de cohérence du modèle

Le modèle sera prêt à guider le développement lorsque :

- Chaque exigence PRD possède une entité, relation, configuration ou événement correspondant.
- Aucune commande confirmée ne peut exister sans lignes cohérentes et règles de stock appliquées.
- Les confirmations simultanées ne sur-réservent pas le stock.
- La livraison déduit le stock une seule fois et conserve preuves et déclarations terrain.
- Une répétition de webhook ou d’opération offline ne crée ni message, ni livraison, ni paiement en double.
- La reprise humaine rend obsolète toute réponse IA en cours.
- Le consentement et l’opt-out sont revérifiés avant l’envoi marketing.
- Les historiques de stock et caisse reconstruisent les corrections sans effacer les faits initiaux.
- L’import signale lignes intégrées et rejetées sans état partiel incohérent.
- Données, médias, credentials et sauvegardes sont propres à l’instance et exportables selon leurs droits.
- Migrations et restaurations sont versionnées et vérifiables.

---

## 16. Documents suivants

- [Business Rules & Workflow Specifications v0.3](../product/BUSINESS_RULES_AND_WORKFLOWS.md) précise les transitions exactes et règles de stock, livraison, paiement, consentement et reprise IA.
- [UX/UI Specification v0.3](../ux/UX_UI_SPECIFICATION.md) précise les données visibles, actions offline et résolution des conflits.
- [Product Backlog & Implementation Roadmap v1.1](../product/BACKLOG_AND_IMPLEMENTATION_ROADMAP.md) convertit les entités et invariants en épics, stories et jalons.
- [QA, Security & Deployment Plan v1.0](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) définit les tests de concurrence, idempotence, isolation, mise à jour et restauration.

---

## 17. Historique et statut

| Version | Date | Changements |
| --- | --- | --- |
| 0.1 | 20 décembre 2026 | Première version candidate du modèle métier et relationnel alignée sur le PRD v1.1, le Charter et la conception technique v0.1. |
| 0.2 | 20 décembre 2026 | Généralisation des références terrain et lien avec l’ADR-0009. |
| 0.3 | 21 décembre 2026 | Rétablissement de **Tchoply**, anonymisation complète (retrait de toute référence géographique ou logicielle spécifique), alignement exact de la machine à états commande (§6.1) et des 8 codes mission (§6.2) sur Business Rules & Workflows v0.2, ajout des entités manquantes (`user_session`, `delivery_mission_line`, `order_return`/`order_return_line`, `refund`, `cash_discrepancy`, `ai_prompt_profile`) et intégration des ADR-0010 et ADR-0011. |
| 0.4 | 26 décembre 2026 | Corrections d’audit : déduplication de `numbering_rule` (§5.1/§5.6), ajout des lignes `quote` et `quote_line` *(V1 Extended)* en §5.6, ajout de l’état `skipped` (`ignorée`) sur `automation_execution` (§6.5), clarification `validated_with_discrepancy` (`validée avec écart`) sur `cash_remittance` (§6.4), standardisation en codes `snake_case` de §6.4–§6.5, généralisation de `payment_method` (§5.1), clôture socle `DEC-003`/`DEC-016` et actualisation au présent de §16. |

**Statut : validé (v0.4) — référence de modélisation officielle (validé le 26 décembre 2026).** Les types physiques SQL et migrations Prisma finales seront générés lors de l’initialisation technique (`J0`).
