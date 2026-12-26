# ADR-0006 — Opérations PWA hors-ligne contrôlées par le serveur

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 20 décembre 2026 (accepté le 21 décembre 2026) |
| **Domaine** | PWA et synchronisation |

## Contexte

Les livreurs peuvent perdre temporairement le réseau. Les usages terrain exigent des statuts de mission, des preuves et la synchronisation différée. Le PRD interdit de présenter une écriture hors-ligne comme validée par le serveur.

## Décision

Utiliser le service worker pour le shell applicatif et IndexedDB pour les missions nécessaires à l’agent et une file locale d’opérations. Chaque opération reçoit un UUID local et une version de référence. À la reconnexion, l’API vérifie les droits, l’affectation, l’état courant et la clé d’idempotence, puis confirme ou renvoie un conflit.

## Conséquences

- L’interface différencie l’état local en attente de l’état validé.
- Les données locales sont minimisées et purgées après synchronisation ou révocation.
- La saisie de preuve peut rester en attente, mais le stock et la caisse ne sont pas modifiés définitivement par le navigateur.
- Le détail des opérations, conflits et écrans est précisé dans les documents Business Rules & Workflows v0.3 et UX/UI Specification v0.3.

## Références

- PRD v1.4, FR-LIV-008 à FR-LIV-010 et NFR-OFF.
- Architecture & Technical Design Document v0.4, §5.1 et §7.3.
- Business Rules & Workflow Specifications v0.3, §5.4.
- QA, Security & Deployment Plan v1.0, §5.2.
- ADR-0011 (articulation sessions et file hors-ligne).
