# Resource ID Clicker

Application Android de diagnostic permettant de saisir un Resource ID, de rechercher le nœud correspondant dans la fenêtre active et de cliquer dessus via le service d’accessibilité Android.

## Utilisation

1. Installez l’APK sur un appareil Android.
2. Ouvrez l’application et appuyez sur **Activer**.
3. Dans les réglages Android, activez **Resource ID Clicker** puis revenez dans l’application.
4. Saisissez un identifiant complet, par exemple `com.example.app:id/submit_button`.
5. Appuyez sur **Détecter et cliquer** ou sur **Auto** pour répéter la détection.

Le service fonctionne localement. Le Resource ID et l’arbre d’accessibilité ne sont pas envoyés à un serveur.

## Compilation avec Codemagic

Le fichier `codemagic.yaml` contient deux workflows :

- `android-debug` produit un APK de test non destiné à la publication.
- `android-release` produit un APK release signé.

Pour le workflow release, créez d’abord une keystore Android dans Codemagic sous le nom `resourceclicker_keystore`, puis associez-la au workflow. Pour un premier test, utilisez `android-debug`, qui ne demande pas de clé de signature.

Codemagic exécute automatiquement :

```bash
pnpm install --frozen-lockfile
npx expo prebuild --platform android --non-interactive --clean
cd android && ./gradlew assembleDebug
```

Le plugin `plugins/withAccessibilityService.js` génère le service Android, son module React Native, sa déclaration dans le manifeste et la configuration d’accessibilité pendant le prebuild. Le dossier `android/` n’a donc pas besoin d’être commité.

## Vérification locale de l’interface

```bash
pnpm check
pnpm lint
```

La prévisualisation web peut afficher l’interface, mais le service d’accessibilité doit impérativement être testé dans l’APK Android.
