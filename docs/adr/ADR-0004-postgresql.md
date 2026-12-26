# ADR-0004 — PostgreSQL comme source de vérité

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 20 décembre 2026 (accepté le 21 décembre 2026) |
| **Domaine** | Persistance et intégrité |

## Contexte

Le produit doit préserver l’intégrité des commandes, stocks, réservations, encaissements et opérations offline rejouables. Chaque entreprise possède sa base métier.

## Décision

Utiliser PostgreSQL avec une base exclusive à chaque instance et Prisma comme couche d’accès et de migrations. Utiliser transactions, contraintes, index et verrous ciblés pour les opérations concurrentes, avec SQL explicite lorsque le modèle d’accès l’exige. Versionner le schéma et ses migrations avec le socle applicatif. Garder Redis et le stockage objet hors du rôle de source de vérité métier.

## Conséquences

- Les confirmations concurrentes peuvent être arbitrées transactionnellement.
- Les migrations exigent une procédure de sauvegarde et de compatibilité.
- Les rapports lisent le même référentiel que les opérations.
- Le document Domain Model v0.3 précise les entités, contraintes, index et transactions critiques.

## Références

- PRD v1.3, FR-STK, FR-CMD, FR-FIN, NFR-REL et NFR-MNT.
- Architecture & Technical Design Document v0.3, §5.3, §7 et §8.
- Domain Model & Database Design v0.3.
