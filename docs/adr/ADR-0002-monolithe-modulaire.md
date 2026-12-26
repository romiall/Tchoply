# ADR-0002 — Monolithe modulaire pour le V1

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté (Charter v1.3) |
| **Date** | 20 décembre 2026 (actualisé le 21 décembre 2026) |
| **Domaine** | Architecture applicative |

## Contexte

Le V1 relie CRM, stock, commandes, conversations, IA, livraison, caisse, reporting et imports. Ces parcours exigent des transactions cohérentes et doivent rester maintenables par une équipe réduite.

## Décision

Structurer les règles métier en modules applicatifs explicites dans un même socle. Le web, l’API et les workers peuvent être exécutés dans des processus distincts issus de la même base de code et release. Les modules communiquent par interfaces applicatives et événements; une logique métier n’est pas dupliquée dans le front-end ou dans un worker.

## Conséquences

- Une opération de vente peut utiliser une transaction locale de base de données.
- Les frontières de modules doivent être protégées par des conventions de code et revues.
- La distribution en services distincts reste une évolution possible après mesure des besoins.
- Le socle reste versionné et réutilisé pour chaque instance.

## Références

- Product Vision & Product Charter v1.3, §12.
- Architecture & Technical Design Document v0.4, §5 et §6.
