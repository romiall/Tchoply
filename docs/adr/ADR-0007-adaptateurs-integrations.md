# ADR-0007 — Adaptateurs pour WhatsApp, IA et stockage

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 20 décembre 2026 (accepté le 21 décembre 2026) |
| **Domaine** | Intégrations externes |

## Contexte

Meta, les fournisseurs IA et le stockage objet possèdent leurs propres interfaces, disponibilités, coûts et formats. Le produit doit isoler ces dépendances de ses règles de commande, de stock, de conversation et de caisse.

## Décision

Définir des interfaces applicatives internes et un adaptateur par fournisseur. La configuration et les secrets sont propres à l’instance. L’adaptateur traduit les erreurs externes, expose les capacités disponibles et fournit au domaine des états stables. Les outils IA appellent les cas d’usage métier contrôlés côté serveur.

## Conséquences

- Le fournisseur IA et le modèle peuvent varier par catégorie de capacité.
- Une panne externe n’empêche pas les fonctions métier indépendantes.
- Les versions API et migrations d’intégration doivent être gérées par release.
- Le choix des fournisseurs et les conditions de transfert des données restent à valider.

## Références

- Product Vision & Product Charter v1.3, §8.
- PRD v1.4, modules WhatsApp et IA, NFR-IA.
- Architecture & Technical Design Document v0.4, §10 et §11.
- QA, Security & Deployment Plan v1.0, §3 et §4.3–§4.4.
