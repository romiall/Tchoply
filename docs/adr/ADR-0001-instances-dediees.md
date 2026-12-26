# ADR-0001 — Instance dédiée par entreprise

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté (Charter v1.3) |
| **Date** | 20 décembre 2026 (actualisé le 21 décembre 2026) |
| **Domaine** | Déploiement et isolation |

## Contexte

Tchoply doit conserver un socle logiciel commun tout en donnant à chaque entreprise son environnement applicatif, sa base de données, ses secrets, son domaine, ses intégrations et ses sauvegardes.

## Décision

Déployer une instance indépendante par entreprise. Chaque instance est connectée à sa propre base de données et à ses propres services et credentials. Les environnements, données et sauvegardes d’entreprises différentes sont isolés.

## Conséquences

- Le produit nécessite un processus reproductible de provisionnement et de mise à jour.
- Les configurations métier restent propres à l’instance.
- Les données d’une entreprise ne sont pas requises dans un plan de contrôle partagé.
- Le coût d’exploitation est calculé selon l’offre de chaque instance.
- L’administration centralisée avancée du parc reste en Phase 2.

## Références

- Product Vision & Product Charter v1.3, §5.4.
- Architecture & Technical Design Document v0.4, §3 et §15.
- QA, Security & Deployment Plan v1.0, §6.1 à §6.4.
