# ADR-0011 — Sessions serveur persistées dans PostgreSQL et articulation PWA hors-ligne

| Attribut | Valeur |
| --- | --- |
| **Statut** | Accepté |
| **Date** | 21 décembre 2026 |
| **Domaine** | Authentification, sécurité et résilience |

## Contexte

Tchoply impose une révocation immédiate des sessions lors de la désactivation d’un utilisateur ou d’un changement de rôle critique (`FR-AUTH-001`, `FR-AUTH-004`), une séparation stricte entre source de vérité métier (PostgreSQL) et cache/file technique (Redis), ainsi qu’une continuité de saisie hors-ligne dans la PWA livreur.

## Décision

Persister les sessions authentifiées dans une table dédiée **`user_session` dans PostgreSQL** (identifiant opaque aléatoire stocké uniquement sous forme de hachage cryptographique côté serveur, transporté côté navigateur via cookie `HttpOnly`, `Secure` et `SameSite=Lax`, avec jeton CSRF pour les requêtes mutatives). Un cache de lecture à TTL court dans Redis peut accélérer la vérification, à condition d’être invalidé immédiatement lors de toute révocation ou changement de rôle.

Concernant la **PWA hors-ligne** :
- Une **expiration normale de session** pendant une perte réseau ne supprime pas la file locale d’opérations en attente dans IndexedDB : l’agent se réauthentifie sur le même compte au retour réseau, puis la synchronisation reprend avec les mêmes UUID d’idempotence.
- Une **révocation explicite du compte ou un changement d’utilisateur** sur le même appareil interdit toute soumission sous l’ancien compte, signale l’état bloqué et purge ou isole les données locales sensibles selon la politique de sécurité.

## Conséquences

- La révocation d’accès est immédiatement effective et survit à un redémarrage ou à une perte de Redis.
- Aucune clé API, secret d’intégration ni jeton longue durée non révocable n’est stocké dans IndexedDB ou LocalStorage.
- Les opérations terrain capturées hors-ligne ne sont pas perdues sur une simple expiration de cookie pendant une tournée.
- L’historique des sessions actives, expirées et révoquées reste auditable par instance.

## Références

- PRD v1.4, FR-AUTH-001 à FR-AUTH-004, FR-LIV-008 à FR-LIV-010, NFR-SEC-006 et NFR-OFF.
- Architecture & Technical Design Document v0.4, §4.2, §5.1, §9 et §13.2.
- Domain Model & Database Design v0.4, §5.1.
- Business Rules & Workflow Specifications v0.3, §5.4 et §9.
- QA, Security & Deployment Plan v1.0, §2.3 (QA-WF-17) et §4.2.
