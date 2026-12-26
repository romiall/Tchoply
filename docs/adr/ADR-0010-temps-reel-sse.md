# ADR-0010 — Temps réel back-office par SSE avec rattrapage REST

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 21 décembre 2026 |
| **Domaine** | Temps réel et communication client-serveur |

## Contexte

L’espace Discussions (boîte de réception WhatsApp multi-commerciaux, statuts de livraison Meta, pause IA instantanée et reprise humaine) ainsi que le suivi logistique exigent une actualisation en quasi-temps réel sur des réseaux parfois instables et derrière des reverse proxies TLS variés.

Toutes les écritures métier client vers serveur passent déjà par l’API REST JSON `/api/v1` (avec validation serveur, protection CSRF, contrôle RBAC, audit et idempotence). Le besoin temps réel porte uniquement sur la diffusion serveur vers client d’événements d’actualisation.

## Décision

Utiliser **Server-Sent Events (SSE)** via un point d’entrée authentifié dédié (`/api/v1/events/stream`) alimenté par Redis Pub/Sub (ou diffusion interne sur instance unique), combiné à un **rattrapage REST idempotent** à la reconnexion (`Last-Event-ID` ou horodatage de dernière synchronisation) et à un repli polling borné en cas de blocage réseau.

## Conséquences

- Compatibilité native HTTP/1.1 et HTTP/2 derrière tout reverse proxy TLS sans négociation d’upgrade WebSocket ni complexité de reconnexion bidirectionnelle.
- Toutes les mutations restent centralisées dans les endpoints REST versionnés et documentés OpenAPI.
- Le flux SSE transporte des notifications légères filtrées selon les permissions de la session (aucune fuite hors périmètre RBAC, aucun secret).
- En cas de coupure réseau temporaire ou de redémarrage serveur, le client reconnecte automatiquement le flux et exécute un rattrapage REST garantissant qu’aucun message ou changement de statut n’est manqué.
- Si un besoin futur de collaboration bidirectionnelle à très haute fréquence apparaît, une évolution vers WebSocket restera possible derrière la même couche d’événements.

## Références

- PRD v1.4, FR-CONV-001 à FR-CONV-009, FR-WHA-002, NFR-PERF et NFR-OFF.
- Architecture & Technical Design Document v0.4, §5.4, §9 et §14.
- UX/UI Specification v0.3, §5.2 et §5.6.
- QA, Security & Deployment Plan v1.0, §5.1 et §6.1.
