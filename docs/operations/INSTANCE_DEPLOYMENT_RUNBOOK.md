# TCHOPLY — Runbook de Déploiement, d'Onboarding et d'Exploitation d'Instance Dédiée (`EP-16`)

| Attribut | Valeur |
| :--- | :--- |
| **Produit** | **Tchoply** |
| **Document** | Guide opérationnel de mise en service et d'exploitation d'une instance cliente |
| **Version** | 1.0 |
| **Statut** | Opérationnel — Prêt pour l'onboarding client (`J6` / `EP-16`) |
| **Date** | 28 décembre 2026 |
| **Références** | [Charter v1.3](../product/PRODUCT_VISION_AND_CHARTER.md) · [Architecture v0.4](../architecture/ARCHITECTURE_AND_TECHNICAL_DESIGN.md) · [QA, Security & Deployment Plan v1.0](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) · `ADR-0001`, `ADR-0008`, `ADR-0009`, `ADR-0010`, `ADR-0011` |

---

## 1. Principes fondamentaux d'une instance dédiée

Chaque entreprise cliente reçoit une **installation isolée de bout en bout** exécutant le **socle commun versionné Tchoply** sans aucun fork ni branche spécifique (`NFR-MNT-008`) :

- **Code commun immuable** : images OCI taguées (`tchoply-api:vX.Y.Z`, `tchoply-worker:vX.Y.Z`, `tchoply-web:vX.Y.Z`) issues de la même release officielle ayant franchi la **Gate V1 Core**.
- **Isolation absolue (`ADR-0001`)** : base PostgreSQL et rôle SQL dédiés, Redis dédié, buckets S3 privés séparés (médias et sauvegardes), domaine propre, certificat TLS propre, secrets applicatifs et intégrations externes propres.
- **Zéro secret dans Git ni dans les images** : toute variable sensible est injectée au runtime via le fichier `.env` protégé de l'instance (`chmod 600`) ou un gestionnaire de secrets.
- **Propriété intellectuelle & portabilité (`DEC-018`)** : le code source reste la propriété exclusive de l'éditeur ; les données métier appartiennent au client et sont exportables à tout moment via `POST /api/v1/exports/portability`.

---

## 2. Prérequis avant provisionnement (`US-16.01`)

### 2.1. Choix du palier d'exploitation (`DEC-014`, `DEC-015`)

| Palier | Topologie Compose | Disponibilité cible | RPO cible | RTO cible |
| :--- | :--- | :---: | :---: | :---: |
| **Standard** *(défaut)* | `docker-compose.base.yml` sur serveur Linux dédié + backups chiffrés externalisés | `99,0 %` / mois | `≤ 24 h` *(≤ 1 h avec archivage WAL)* | `≤ 4 h` |
| **Haute Disponibilité** | `docker-compose.base.yml` + `docker-compose.ha.override.yml` + PostgreSQL PITR & Redis managés | `99,5 %` / mois | `≤ 15 min` | `≤ 1 h` |

### 2.2. Liste de contrôle des prérequis techniques

- [ ] **Hôte Linux durci** : Docker Engine `≥ 26`, Docker Compose v2 `≥ 2.24` (support `!reset`), pare-feu n'exposant que `80/tcp`, `443/tcp` et SSH restreint.
- [ ] **Nom de domaine & DNS** : enregistrement `A`/`AAAA` pointant vers l'hôte de l'instance (`APP_DOMAIN`, ex. `app.entreprise.invalid`), permettant à Caddy d'émettre automatiquement le certificat TLS `1.2+`.
- [ ] **Stockage objet privé compatible S3** :
  - 1 bucket privé pour les médias d'instance (`S3_BUCKET`, accès public strictement bloqué) ;
  - 1 bucket / préfixe séparé pour les sauvegardes PostgreSQL chiffrées (`BACKUP_S3_URI`) ;
  - clés d'accès IAM cantonnées exclusivement à cette instance.
- [ ] **Secrets uniques générés** (`openssl rand -hex 32` pour chacun) :
  - `POSTGRES_PASSWORD`, `REDIS_PASSWORD` (en Palier Standard) ou `EXTERNAL_DATABASE_URL`, `EXTERNAL_REDIS_URL` (en Palier HA) ;
  - `SESSION_SECRET` (`≥ 32` caractères), `CSRF_SECRET` (`≥ 32` caractères) ;
  - `BACKUP_ENCRYPTION_PASSPHRASE` (conservée dans le coffre sécurisé hors du serveur d'instance).
- [ ] **Comptes tiers détenus par l'entreprise (optionnels au bootstrap, requis avant Go-Live)** :
  - Compte Meta Business vérifié, numéro WhatsApp Cloud API dédié, `META_VERIFY_TOKEN`, `META_APP_SECRET`, `META_ACCESS_TOKEN` ;
  - Clé fournisseur IA dédiée (`AI_PROVIDER_API_KEY`) si l'assistant IA est activé.

---

## 3. Provisionnement reproductible en 6 étapes (`US-16.01`)

Tous les fichiers d'exploitation se trouvent dans `infra/compose/` et `infra/operations/`.

### Étape 1 — Préparer le répertoire et le fichier `.env` protégé

```bash
mkdir -p /opt/tchoply-instance && cd /opt/tchoply-instance
cp /chemin/socle/infra/compose/docker-compose.base.yml .
cp /chemin/socle/infra/compose/docker-compose.ha.override.yml .
cp /chemin/socle/infra/compose/Caddyfile .
cp /chemin/socle/infra/compose/.env.example .env
chmod 600 .env
```

Renseigner dans `.env` :
- `INSTANCE_ID` (minuscules alphanumériques, ex. `client-alpha-prod`)
- `TCHOP_RELEASE_TAG` (tag officiel validé, ex. `v1.0.0`)
- `APP_DOMAIN`, `APP_PUBLIC_NAME`
- Secrets PostgreSQL, Redis, `SESSION_SECRET`, `CSRF_SECRET`, S3, `BACKUP_ENCRYPTION_PASSPHRASE`
- `BOOTSTRAP_ADMIN_EMAIL` et `BOOTSTRAP_ADMIN_PASSWORD` (`≥ 12` caractères) pour la création initiale du premier compte administrateur.

Valider la syntaxe Compose avant tout démarrage :

```bash
# Palier Standard
docker compose --env-file .env -f docker-compose.base.yml config --quiet

# Palier Haute Disponibilité
docker compose --env-file .env -f docker-compose.base.yml -f docker-compose.ha.override.yml config --quiet
```

### Étapes 2 à 6 — Exécuter le script de provisionnement automatisé

```bash
# Palier Standard
COMPOSE_DIR=/opt/tchoply-instance ENV_FILE=/opt/tchoply-instance/.env \
  bash /chemin/socle/infra/operations/provision_instance.sh

# Palier Haute Disponibilité
HA_MODE=true COMPOSE_DIR=/opt/tchoply-instance ENV_FILE=/opt/tchoply-instance/.env \
  bash /chemin/socle/infra/operations/provision_instance.sh
```

Le script orchestre automatiquement :
1. Validation des variables obligatoires et de la longueur des secrets (`≥ 32` caractères).
2. Tirage des images OCI versionnées et démarrage sécurisé (`postgres`/`redis` confinés sur `tchoply_internal` sans port hôte ; `worker` doté de `tchoply_egress` pour les appels sortants S3/Meta/IA sans exposition sur `tchoply_edge`).
3. Application des migrations Prisma (`npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma`) puis exécution du seed socle idempotent compilé (`node apps/api/dist/run-seed.js` : 8 rôles standards, permissions, modules V1 Core actifs / V1 Extended désactivés, emplacement `MAIN`, statuts livraison, pipeline, modes de paiement, règles de numérotation et administrateur initial).
4. Contrôle de santé complet via `smoke_instance.sh` (`/health/live`, `/health/ready`, coquille Web `/`, rejet `401` sur média non authentifié, présence de `x-correlation-id`).
5. Exécution de la première sauvegarde chiffrée externalisée (`backup_instance.sh`).

> **Hygiène post-bootstrap obligatoire** : après la première connexion de l'administrateur et la création de son mot de passe définitif, vider `BOOTSTRAP_ADMIN_PASSWORD=` dans `.env` puis redémarrer `api` (`docker compose up -d api`).

---

## 4. Paramétrage métier initial et reprise de données (`US-16.02`)

Réalisés intégralement via le Back-Office (`/parametres`, `/equipe`, `/catalogue`, `/stocks`, `/imports`) sans jamais toucher au code source :

1. **Identité et localisation (`company_profile`)** : nom commercial, couleur d'accent, code pays, indicatif téléphonique par défaut, devise (`currencyCode`, `currencyExponent`, `currencySymbol`), fuseau horaire IANA.
2. **Numérotation & règles opérationnelles** : préfixes de commandes, retours, devis, inventaires, missions et remises ; zones et frais de livraison ; modes de paiement ; types de preuves de livraison obligatoires ; politique dérogation hors-stock (`false` par défaut) ; confirmation autonome IA (`false` par défaut).
3. **Activation granulaire des modules (`module_activation`)** : vérifier les modules V1 Core actifs ; n'activer les modules V1 Extended (`M06_QUOTES`, `M10_CAMPAIGNS`, `M12_EXPENSES`, `M13_EXPORTS_ADV`) qu'en fonction du périmètre convenu.
4. **Équipe et rôles (`M01`)** : créer les comptes utilisateurs réels (mots de passe `≥ 12` caractères), assigner les rôles standards ou personnalisés, vérifier les portées (`assigned_only` vs `all`) et le masquage des coûts d'achat (`cost`).
5. **Intégration Meta WhatsApp (`M08`)** : configurer dans Meta Developer l'URL webhook `https://<APP_DOMAIN>/webhooks/meta/whatsapp` avec `META_VERIFY_TOKEN`, enregistrer l'intégration dans Tchoply (`PUT /api/v1/whatsapp/integrations`), synchroniser les templates approuvés et vérifier la réception d'un message de test signé HMAC.
6. **Gouvernance IA (`M09`)** : configurer par capacité (`text`, `voice`, `media`), définir le plafond mensuel (`monthlyBudgetMinor`), le seuil d'alerte (`80 %`), les consignes métier (`AiPromptProfile`) et le fournisseur de secours avant d'activer l'assistant.
7. **Reprise des données initiales par staging (`US-13.02`)** :
   - Préparer les fichiers CSV UTF-8 (`contacts`, `catalog`, `initial_stock`).
   - Importer via `POST /api/v1/imports` (validation en tables de staging sans écriture partielle), analyser les éventuelles lignes en erreur, corriger et valider la transaction d'engagement.
   - Exécuter `GET /api/v1/stocks/reconcile` et vérifier `isConsistent: true` (`drifts: []`).

---

## 5. Formation terrain et recette utilisateur (`US-16.03`)

Avant ouverture complète, conduire une session pratique par profil sur des données de test ou de pré-production :

- **Dirigeant & Administrateur** : lecture du tableau de bord (`/rapports`), gestion des accès/révocation de session, suivi du budget IA, consultation du journal d'audit et déclenchement d'un export de portabilité.
- **Responsable commercial & Commerciaux** : espace Discussions temps réel (`/discussions`), reprise humaine 1 clic, séparation notes internes vs messages clients, création/confirmation de commande et gestion des erreurs stock actionnables.
- **Gestionnaire de stock** : entrées/ajustements/pertes (`/stocks`), préparation commandes (`preparing` → `ready_for_delivery`), inventaire physique et approbation des écarts.
- **Responsable logistique & Livreurs** : affectation des missions (`/livraisons`), installation PWA mobile (`/livreur`), test complet en **mode avion (hors-ligne)** sur au moins **2 smartphones Android réels** (capture photo preuve + déclaration encaissement + reconnexion + synchronisation idempotente), et arbitrage d'un conflit simulé.
- **Comptable** : distinction strictement séparée *Déclaré* vs *Vérifié* (`/finances`), validation d'une remise de caisse et traitement d'un écart (`cash_discrepancy`).

---

## 6. Exploitation courante, sauvegardes, mises à jour et rollback

### 6.1. Sauvegarde chiffrée et vérification de restauration (`Doc 08 §6.4`)

```bash
# Sauvegarde quotidienne (cron / systemd timer recommandé à 02:00 UTC)
COMPOSE_DIR=/opt/tchoply-instance ENV_FILE=/opt/tchoply-instance/.env \
  bash /chemin/socle/infra/operations/backup_instance.sh

# Test mensuel obligatoire de restauration sur base vierge + réconciliation stock + RTO
COMPOSE_DIR=/opt/tchoply-instance ENV_FILE=/opt/tchoply-instance/.env \
  bash /chemin/socle/infra/operations/restore_verify.sh /chemin/archive.sql.gz.enc
```

`restore_verify.sh` vérifie automatiquement :
1. L'empreinte `SHA-256` de l'archive chiffrée (`AES-256-CBC` + `PBKDF2` 200 000 itérations).
2. Le déchiffrement et la restauration complète dans une base temporaire vierge (`ON_ERROR_STOP=1`).
3. Le nombre de tables restaurées (`87` tables en V1 complète) et la **réconciliation mathématique du grand livre stock (`SUM(stock_movement) == stock_balance`, `stock_drift=0`)**.
4. Le temps total mesuré (**RTO**) puis la suppression propre de la base temporaire.

### 6.2. Mise à jour contrôlée d'une instance (`N-1 → N` ou `N-2 → N`)

```bash
COMPOSE_DIR=/opt/tchoply-instance ENV_FILE=/opt/tchoply-instance/.env \
  bash /chemin/socle/infra/operations/upgrade_instance.sh v1.1.0
```

Enchaînement garanti par le script :
1. Pré-contrôle espace disque (`≥ 25 %` libre).
2. Sauvegarde chiffrée préalable obligatoire.
3. Arrêt propre du `worker` avant migration.
4. Tirage des nouvelles images OCI, application des migrations Prisma et synchronisation idempotente du seed socle (`node apps/api/dist/run-seed.js` — ajoute les nouvelles permissions/modules sans jamais écraser les paramètres ni les rôles personnalisés de l'instance).
5. Redémarrage de tous les services et exécution automatique de `smoke_instance.sh`.
6. Mise à jour définitive de `TCHOP_RELEASE_TAG=v1.1.0` dans `.env`.

### 6.3. Procédure de rollback

```bash
# Cas A : release rétrocompatible (stratégie Expand/Contract)
COMPOSE_DIR=/opt/tchoply-instance ENV_FILE=/opt/tchoply-instance/.env \
  bash /chemin/socle/infra/operations/rollback_instance.sh v1.0.0
```

En cas de corruption ou migration destructive (Cas B) : passer l'instance en maintenance, restaurer la sauvegarde préalable chiffrée réalisée avant la mise à jour, puis exécuter `rollback_instance.sh <tag-precedent>` et revalider `GET /api/v1/stocks/reconcile`.

### 6.4. Preuve automatisée d'isolation inter-instances et de backup/restore (staging / CI)

Avant toute ouverture de nouvelle instance ou publication de release majeure, exécuter la suite d'audit double instance :

```bash
node infra/operations/verify_j6_isolation_and_backup.mjs
```

---

## 7. Checklist formelle Go / No-Go et PV de mise en production (`US-16.04`)

Toute réponse **NON** impose un **NO-GO** immédiat jusqu'à correction vérifiée.

| # | Critère Go / No-Go (Doc 08 §8) | Preuve de validation | Statut |
| :---: | :--- | :--- | :---: |
| **1** | Release officielle ayant franchi la **Gate V1 Core** (`0` défaut `P0`/`P1`, 18 scénarios métier et 12 critères UX/UI verts) | Rapport CI/QA + tag OCI | `[ ]` |
| **2** | Zéro fork ni code spécifique client dans les images déployées (`NFR-MNT-008`) | Digest OCI conforme au socle | `[ ]` |
| **3** | Provisionnement 6 étapes exécuté : DNS, TLS `1.2+`, PostgreSQL/Redis sur réseau interne privé, S3 dédié, secrets isolés | Sortie `smoke_instance.sh` PASS | `[ ]` |
| **4** | RBAC validé sur tous les comptes, `BOOTSTRAP_ADMIN_PASSWORD` purgé, HMAC webhook Meta validé, `0` secret dans les logs | Contrôle sécurité §4 | `[ ]` |
| **5** | Compte Meta Business, numéro dédié et templates client validés ; IA configurée (capacités, plafonds, fallback) et testée | Test E2E WhatsApp + reprise IA | `[ ]` |
| **6** | Imports initiaux (contacts, catalogue, stocks) exécutés via staging sans demi-entité et grand livre stock réconcilié (`drift = 0`) | Rapport `imports` + `reconcile` | `[ ]` |
| **7** | Les **9 vérifications obligatoires (`V1`–`V9`)** et le test PWA hors-ligne sur smartphones réels sont tous **PASS** | PV recette terrain | `[ ]` |
| **8** | Palier (Standard ou HA) en place ; sauvegarde chiffrée externalisée active et **restauration d'essai prouvée** dans le RTO cible | Sortie `restore_verify.sh` PASS | `[ ]` |
| **9** | Supervision et alertes d'exploitation actives (cloisonnées par instance, sans fuite métier) + procédure de rollback vérifiée | Test alerte + runbook | `[ ]` |
| **10** | Équipes client formées par rôle ; contrat aligné sur la propriété exclusive du socle Tchoply (`DEC-018`) | Feuille formation + contrat | `[ ]` |

### Procès-verbal de mise en service d'instance

- **Identifiant d'instance (`INSTANCE_ID`) :** `____________________`
- **Domaine de production (`APP_DOMAIN`) :** `____________________`
- **Release socle déployée (`TCHOP_RELEASE_TAG`) :** `____________________`
- **Palier retenu :** `[ ] Standard (99,0 %)` · `[ ] Haute Disponibilité (99,5 %)`
- **RTO mesuré lors du test de restauration :** `________ secondes`
- **Décision finale :** `[ ] GO — Mise en production autorisée` · `[ ] NO-GO — Corrections requises`
- **Date & signatures (Responsable Déploiement / Représentant Entreprise) :** `____________________`
