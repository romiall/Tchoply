# ADR-0005 — Redis et BullMQ pour les traitements différés

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 20 décembre 2026 (accepté le 21 décembre 2026) |
| **Domaine** | Jobs asynchrones |

## Contexte

Webhooks, appels IA, envois WhatsApp, imports et tâches planifiées peuvent dépasser la durée d’une requête d’interface. Ils doivent être observables et récupérables après redémarrage du worker.

## Décision

Utiliser Redis et BullMQ via l’intégration NestJS pour les jobs du V1. Les données métier et événements à reprendre sont d’abord persistés dans PostgreSQL. La file transporte des références et états de traitement; elle ne remplace pas la base métier.

## Conséquences

- Les délais et retries sont centralisés et contrôlables.
- Les appels externes ne bloquent pas les requêtes web.
- Les traitements doivent être idempotents.
- Redis est isolé par instance et peut être reconstruit à partir des événements métier persistés.
- Les politiques de conservation des jobs et d’échec permanent doivent être définies en exploitation.

## Références

- PRD v1.4, NFR-PERF, NFR-REL et NFR-OBS.
- Architecture & Technical Design Document v0.4, §5.4 et §8.
