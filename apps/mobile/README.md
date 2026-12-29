# Tchoply Terrain — Socle Mobile Natif (Capacitor 7 Android / iOS)

Ce workspace (`@tchoply/mobile`) encapsule la PWA terrain Tchoply (`/terrain`) dans une application native **Android** et **iOS** via **Capacitor 7**, sans dupliquer la logique métier et sans aucune URL d’instance cliente codée en dur.

## Architecture du pont natif (`src/native-bridge.ts`)

- **Caméra native** (`@capacitor/camera`) : capture directe de preuves photo de livraison compressées (`maxWidthPx: 1280`, JPEG), avec bascule automatique vers l’input caméra PWA hors conteneur natif.
- **Géolocalisation GPS haute précision** (`@capacitor/geolocation`) : relevé des coordonnées terrain pour l’optimisation de tournées (`M11_ROUTE_OPTIMIZATION`) et l’horodatage des livraisons.
- **Stockage hors-ligne persistant** (`@capacitor/preferences`) : complément aux files IndexedDB de la PWA pour préserver les réglages et jetons hors-ligne.
- **Statut réseau natif** (`@capacitor/network`) & **Notifications Push** (`@capacitor/push-notifications`).

## Préparation d’un build dédié pour une instance cliente

1. Installer les plugins Capacitor natifs sur votre poste de build mobile (macOS pour iOS, Windows/Linux/macOS pour Android) :
   ```bash
   cd apps/mobile
   npm install @capacitor/core@7 @capacitor/cli@7 @capacitor/android@7 @capacitor/ios@7 \
     @capacitor/camera@7 @capacitor/geolocation@7 @capacitor/network@7 \
     @capacitor/preferences@7 @capacitor/push-notifications@7
   ```
2. Renseigner l’URL HTTPS dédiée de l’instance cliente :
   ```bash
   export TCHOP_INSTANCE_URL="https://app.votre-entreprise.example"
   export TCHOP_MOBILE_APP_ID="com.votreentreprise.tchoply"
   export TCHOP_MOBILE_APP_NAME="Tchoply Terrain"
   ```
3. Générer / synchroniser les projets natifs Android Studio & Xcode :
   ```bash
   npx cap add android
   npx cap add ios
   npm run cap:sync
   npm run cap:android   # ouvre Android Studio pour signer l’APK/AAB
   npm run cap:ios       # ouvre Xcode (macOS) pour signer l’IPA
   ```
