# ADR-0003 — Stack web TypeScript

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 20 décembre 2026 (accepté le 21 décembre 2026) |
| **Domaine** | Stack applicative |

## Contexte

Tchoply demande un back-office web, une PWA terrain, une API métier, des traitements asynchrones et un socle générique configurable. Le PRD impose un contrôle serveur et des parcours mobiles avec faible connectivité.

## Décision

- Utiliser Next.js, React et TypeScript pour le web et la PWA.
- Utiliser NestJS et TypeScript pour l’API métier et le worker.
- Partager les contrats via OpenAPI généré.
- Organiser le dépôt en workspace monorepo.
- Versionner les dépendances et images d’exécution; choisir les versions majeures au démarrage de l’implémentation.

## Conséquences

- L’interface et les services utilisent un langage commun.
- Les règles métier restent exclusivement dans les modules NestJS.
- La PWA ne dépend pas d’un APK natif pour le V1.
- Les versions majeures des dépendances seront figées dans le dépôt au démarrage de l’implémentation, en privilégiant les branches LTS stables.

## Références

- PRD v1.4, NFR-PERF, NFR-UX et NFR-OFF.
- Architecture & Technical Design Document v0.4, §5.
- Documentation officielle Next.js et NestJS.
