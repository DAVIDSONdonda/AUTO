# Architecture — Resource ID Clicker

## Stack

- Expo SDK 58 / Expo Router / React Native / TypeScript.
- NativeWind est conservé par le starter, tandis que l’écran principal utilise des styles React Native explicites pour une meilleure précision visuelle.
- Plugin Expo local `plugins/withAccessibilityService.js` pour générer les fichiers Android natifs lors du prebuild.
- Codemagic exécute `expo prebuild --platform android`, puis Gradle.

## Flux d’exécution

1. `app/(tabs)/index.tsx` collecte le Resource ID et affiche l’état de l’application.
2. Le module React Native `ResourceIdBridge` enregistre l’identifiant dans les préférences privées Android.
3. Le module vérifie le statut avec `Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES` et ouvre les réglages système.
4. `ResourceIdAccessibilityService` inspecte `getRootInActiveWindow()` et utilise `findAccessibilityNodeInfosByViewId`.
5. Le clic est déclenché avec `ACTION_CLICK`; jusqu’à trois parents sont testés si nécessaire.
6. Le mode automatique réagit aux changements de fenêtre/contenu et effectue aussi une vérification périodique d’une seconde.

## Design — Console nocturne

- **Mouvement** : console de diagnostic Android, avec une hiérarchie dense et des surfaces techniques plutôt qu’un tableau de bord générique.
- **Principes** : statut immédiatement lisible, contraste élevé, actions courtes, feedback visible dans le journal.
- **Couleurs** : fond bleu nuit `#101827` pour réduire le bruit visuel, turquoise `#2DD4BF` pour l’action et l’état sain, ambre pour les autorisations manquantes, rose pour les erreurs.
- **Mise en page** : flux vertical adapté à l’usage à une main, avec un bloc d’état en tête, cible au centre et journal en bas.
- **Signatures** : marqueur de scan, labels monospace en capitales, point d’état lumineux et cartes bordées comme des panneaux de diagnostic.
- **Interaction** : chaque action confirme son résultat par le statut et le journal; le mode automatique expose clairement son état démarré/arrêté.
- **Animation** : pressions légèrement compressées, indicateur lumineux stable; aucune animation décorative qui masque l’état réel.
- **Typographie** : hiérarchie compacte et technique; grandes valeurs pour la cible et petites capitales pour les métadonnées.
- **Essence** : un instrument de contrôle fiable pour inspecter et piloter un écran Android. Personnalité : précis, direct, rassurant.
- **Voix** : messages courts et opérationnels, par exemple « Service actif » et « Élément introuvable ».
- **Marque** : icône de scan encadrée par un carré arrondi, rappelant une mire de diagnostic sans reproduire une marque existante.
- **Couleur signature** : turquoise `#2DD4BF`.

## Prévisualisation et build

La prévisualisation Expo sert à inspecter l’interface. Elle ne valide pas le service d’accessibilité, qui dépend d’un APK Android généré par Codemagic. Les détails du build sont dans `codemagic.yaml`.
