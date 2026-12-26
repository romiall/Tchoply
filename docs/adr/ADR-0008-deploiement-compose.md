# ADR-0008 — Images OCI et Docker Compose pour le déploiement initial

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 20 décembre 2026 (accepté le 21 décembre 2026) |
| **Domaine** | Déploiement et exploitation |

## Contexte

Chaque entreprise doit recevoir une instance isolée et reproductible. Le Charter exige le provisionnement, les migrations, les mises à jour et les retours arrière du socle commun sur des environnements dédiés.

## Décision

Construire des images OCI versionnées pour le web, l’API et le worker. Exécuter les composants d’une instance initiale avec Docker Compose dans un environnement Linux dédié et les placer derrière un reverse proxy TLS. Le choix du fournisseur et de l’hébergement reste indépendant du code applicatif.

## Conséquences

- Chaque instance reçoit une release cohérente des trois composants.
- Les bases, secrets, intégrations, stockage et sauvegardes sont configurés séparément.
- Le provisionnement et les mises à jour peuvent suivre un runbook versionné.
- Le fournisseur, la redondance, les services gérés et les objectifs RPO/RTO doivent être décidés dans l’offre d’exploitation.
- Une hausse mesurée des besoins peut faire évoluer la méthode d’orchestration sans changer les frontières fonctionnelles.

## Références

- Product Vision & Product Charter v1.3, §5.4.
- PRD v1.4, NFR-MNT, NFR-BCK et NFR-REL.
- Architecture & Technical Design Document v0.4, §15.
- QA, Security & Deployment Plan v1.0, §6 et §7.
