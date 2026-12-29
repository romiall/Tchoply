# ADR-0013 — Suite Entreprise & Phase 2 Complète (Control Plane, Paiements, Prédictif, Tournées 2-opt, Comptabilité/ERP, Extensions & Mobile)

| Attribut | Valeur |
| :--- | :--- |
| **Identifiant** | `ADR-0013` |
| **Statut** | Accepté |
| **Date** | 29 décembre 2026 |
| **Dépendances** | `ADR-0001` à `ADR-0012` |
| **Documents liés** | [Product Vision & Charter v1.3 §7.3](../product/PRODUCT_VISION_AND_CHARTER.md), [QA, Security & Deployment Plan v1.0](../qa/QA_SECURITY_AND_DEPLOYMENT_PLAN.md) |

---

## 1. Contexte

La version `v1.2.0` couvre intégralement **V1 Core**, **V1 Extended**, l’autonomie opérationnelle du worker et 4 premiers modules Phase 2 (`ADR-0012`). Pour couvrir les 5 grands chantiers d’extension stratégique du Charter §7.3 sans jamais alourdir ni casser les instances `v1.x` existantes, le socle introduit une suite de modules opt-in `v2.0.0` :

1. **Control Plane éditeur (`M20_CONTROL_PLANE`)** : registre des instances dédiées gérées, suivi des releases déployées, licences, sondes de santé et journaux de montées de version (`instance_rollout_job`) — toujours sans mutualisation des bases de données métier clients (`ADR-0001`).
2. **Connecteurs de paiement automatisés (`M12_PAYMENT_GATEWAYS`)** : abstraction multi-fournisseurs (agrégateurs Mobile Money & cartes génériques), génération de liens de paiement et ingestion de webhooks signés HMAC-SHA256 validant automatiquement le paiement associé (`payment.status = verified`) de manière strictement idempotente.
3. **Analytique ROI publicitaire & Intelligence prédictive (`M13_PREDICTIVE_ANALYTICS`)** : saisie des dépenses campagnes publicitaires (`ad_campaign_spend`), rapprochement déterministe avec les conversions encaissées vérifiées (ROAS, CAC, taux de conversion), prévision de rupture de stock basée sur la vélocité 30 jours du grand livre `stock_movement`, et scoring déterministe des prospects (`0–100`).
4. **Optimisation algorithmique des tournées (`M11_ROUTE_OPTIMIZATION`)** : découpage multi-livreurs et optimisation d’itinéraire par heuristique **Plus Proche Voisin + amélioration 2-opt** sur distance géodésique **Haversine** (`delivery_route` & `delivery_route_stop`).
5. **Comptabilité générale, ERP, Extensions & Mobile natif (`M18_ACCOUNTING`, `M19_EXTENSIONS`, `apps/mobile`)** :
   - **Comptabilité générale en partie double (`M18_ACCOUNTING`)** : plan comptable configurable par instance, journaux (`VE`, `AC`, `CA`, `BQ`, `OD`), **invariant bloquant `SUM(debit_minor) == SUM(credit_minor)`**, écritures postées immuables (contre-passation uniquement) et export normalisé FEC / CSV ERP.
   - **Système d’extensions & Webhooks sortants signés (`M19_EXTENSIONS`)** : catalogue d’extensions installables par instance, manifestes de portées, diffusion d’événements domaine signés `X-Tchoply-Signature-256` avec protection **anti-SSRF** (HTTPS public obligatoire, blocage des plages privées/loopback/link-local) et historique des livraisons.
   - **Socle Mobile Natif (`apps/mobile`)** : empaquetage Capacitor 7 autour de la PWA `/terrain` avec ponts natifs (caméra, GPS tournées, stockage sécurisé, notifications push) prêt pour compilation iOS/Android sans duplication métier.

---

## 2. Décision architecturale et invariants

1. **Zéro rupture (`Expand` pur) :** les 12 nouvelles tables sont ajoutées par la migration `20261229120000_p2_enterprise_suite` ; les 6 nouveaux codes modules (`M20_CONTROL_PLANE`, `M12_PAYMENT_GATEWAYS`, `M13_PREDICTIVE_ANALYTICS`, `M11_ROUTE_OPTIMIZATION`, `M18_ACCOUNTING`, `M19_EXTENSIONS`) sont **désactivés par défaut** (`enabled = false`, `tier = phase_2`).
2. **Sécurité cryptographique & anti-SSRF :**
   - Webhooks de paiement : vérification HMAC-SHA256 à temps constant sur corps brut + déduplication par référence transaction.
   - Webhooks sortants d’extensions : blocage systématique des hôtes `localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, et protocole non-HTTPS en production.
3. **Intégrité comptable stricte :** aucune écriture déséquilibrée ne peut être comptabilisée ; une écriture `posted` ne peut jamais être modifiée ni supprimée, uniquement annulée par une écriture miroir de contre-passation (`reversed`).
4. **Indépendance d’instance préservée :** `M20_CONTROL_PLANE` ne s’active que sur l’instance dédiée de l’éditeur (jamais sur une instance client finale).
