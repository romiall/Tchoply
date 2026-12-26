# ADR-0009 — Journal de stock append-only et réservations transactionnelles

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 20 décembre 2026 (accepté le 21 décembre 2026) |
| **Domaine** | Stock et cohérence transactionnelle |

## Contexte

Le PRD impose la traçabilité des mouvements, la réservation à la confirmation de commande, le déstockage définitif à la livraison, la libération lors d’une annulation autorisée et la prévention de la sur-réservation en concurrence.

## Décision

Conserver un journal append-only de mouvements de stock, y compris les réservations et libérations. Maintenir une projection de solde par variante et emplacement dans la même transaction que chaque mouvement. La projection sert aux lectures rapides et peut être rapprochée ou reconstruite depuis le journal.

La confirmation d’une commande verrouille les soldes concernés et crée les réservations dans une transaction PostgreSQL. La livraison acceptée consomme la réservation et diminue le stock physique atomiquement. Les corrections, pertes et retours créent des mouvements compensatoires avec motif et acteur.

## Conséquences

- Les mutations directes de quantité sans mouvement ne sont pas permises.
- Les événements rejoués exigent une clé d’idempotence unique.
- Une dérogation au blocage hors-stock garde l’identité de l’approbateur et le motif.
- Le modèle supporte plusieurs emplacements (DEC-003 acté dans le PRD v1.4 : 1 emplacement par défaut + emplacements simples configurables).
- Les événements d’échec ou de report maintiennent par défaut la réservation jusqu’à réaffectation ou annulation explicite de la commande (règle formalisée dans Business Rules & Workflows v0.3).

## Références

- PRD v1.4, FR-STK-001 à FR-STK-012, FR-CMD et NFR-REL-004.
- Architecture & Technical Design Document v0.4, §7 et §8.
- Domain Model & Database Design v0.4, §5.5, §6.1, §8.1 et §10.
- Business Rules & Workflow Specifications v0.3, §4 et §5.
- QA, Security & Deployment Plan v1.0, §2.3 et §6.4.
