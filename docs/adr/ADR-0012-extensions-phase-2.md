# ADR-0012 — Extensions Phase 2 activables par instance (Achats, Multi-Entrepôts, Multi-Devises & Omnicanal)

| Attribut | Valeur |
| :--- | :--- |
| **Identifiant** | `ADR-0012` |
| **Statut** | Accepté |
| **Date** | 29 décembre 2026 |
| **Dépendances** | `ADR-0001` (instances dédiées), `ADR-0002` (monolithe modulaire), `ADR-0004` (PostgreSQL/Prisma), `ADR-0007` (adaptateurs externes), `ADR-0009` (grand livre stock append-only), `ADR-0010` (SSE) |
| **Documents liés** | [Product Vision & Charter v1.3 §7.2](../product/PRODUCT_VISION_AND_CHARTER.md), [PRD v1.4](../product/PRD.md) |

---

## 1. Contexte

La release `v1.0.0` de **Tchoply** couvre l’intégralité du périmètre **V1 Core** et **V1 Extended**. Conformément au Charter §7.2 (*Extensions futures*), certaines entreprises en croissance ont besoin de quatre capacités supplémentaires sans rompre la simplicité ni la stabilité des instances déployées en `v1.0.0` :

1. **Achats & Fournisseurs (`M16_PROCUREMENT`)** : suivi des fournisseurs, bons de commande fournisseur et réceptions partielles ou totales alimentant automatiquement le grand livre stock et les coûts d’achat.
2. **Multi-Entrepôts & Transferts inter-sites (`M05_TRANSFERS`)** : exploitation de plusieurs emplacements actifs (`warehouse`, `store`) et transferts de stock en deux étapes (`in_transit → received`) sans jamais rompre la réconciliation stock.
3. **Multi-Devises & Taux de change (`M17_MULTICURRENCY`)** : gestion de devises secondaires et de taux datés avec conversion serveur déterministe en unités mineures.
4. **Messagerie Omnicanale Messenger & Instagram DM (`M08_OMNICHANNEL`)** : ingestion authentifiée HMAC et idempotente des conversations Facebook Messenger et Instagram DM dans l’espace Discussions temps réel SSE existant.

---

## 2. Décision

1. **Activation opt-in stricte (`module_activation`, tier `phase_2`)** : les 4 modules (`M16_PROCUREMENT`, `M05_TRANSFERS`, `M17_MULTICURRENCY`, `M08_OMNICHANNEL`) sont ajoutés **désactivés par défaut** (`enabled = false`) afin qu’aucune instance existante ne voie son interface ni ses workflows altérés lors d’une montée de version `v1.0.0 → v1.1.0`.
2. **Migration PostgreSQL 100 % additive (`Expand`)** : ajout de 7 tables (`supplier`, `purchase_order`, `purchase_order_line`, `stock_transfer`, `stock_transfer_line`, `instance_currency`, `currency_rate`) et extension non destructive des enums `StockMovementType` (`purchase_receipt`, `transfer_out`, `transfer_in`) et `CommunicationChannel` (`facebook_messenger`, `instagram_dm`).
3. **Conservation absolue du grand livre stock (`ADR-0009`)** :
   - Toute réception fournisseur écrit un mouvement `purchase_receipt` (`delta_physical = +qty`) dans la même transaction que la mise à jour de `purchase_order_line.received_qty`.
   - Tout transfert inter-entrepôts exécute un verrou `SELECT ... FOR UPDATE` sur la source à l’expédition (`transfer_out`, interdisant de transférer du stock réservé) et émet `transfer_in` à la réception (ou mouvement compensatoire sur annulation en transit), garantissant `SUM(stock_movement) == stock_balance` sur 100 % des emplacements.
4. **Réutilisation intégrale des garde-fous sécurité & IA sur l’omnicanal** : les webhooks Messenger/Instagram passent par la vérification HMAC-SHA256 sur corps brut (`META_APP_SECRET`), la déduplication `webhook_inbox`, le même moteur `opt-out`, la même reprise humaine (`control_version`) et le même flux SSE (`ADR-0010`).

---

## 3. Conséquences

- **Positives :** montée de version `v1.0.0 → v1.1.0` sans rupture de schéma ni perte de personnalisation client ; zéro duplication d’architecture entre WhatsApp, Messenger et Instagram ; traçabilité comptable et stock intégrale.
- **Contraintes :** les tests de réconciliation stock et les sauvegardes/restaurations couvrent désormais `94` tables (`93` tables métier + `_prisma_migrations`) ; les permissions RBAC Phase 2 (`procurement:*`, `stocks:transfer:all`, `currencies:manage:all`) sont synchronisées automatiquement par `dist/run-seed.js`.
