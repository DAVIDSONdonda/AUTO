const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const KOTLIN_PACKAGE = 'com.onlyfaucet.solver';
const PACKAGE_PATH = KOTLIN_PACKAGE.replace(/\./g, '/');

function withButtonDetector(config) {
  // ─────────────────────────────────────────────────────────
  // 1) Copier les fichiers Kotlin + XML dans android/
  // ─────────────────────────────────────────────────────────
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const src = path.join(root, 'plugins', 'android-files');

      const javaDir = path.join(
        root,
        'android',
        'app',
        'src',
        'main',
        'java',
        PACKAGE_PATH
      );
      fs.mkdirSync(javaDir, { recursive: true });

      for (const f of [
        'ButtonDetectorModule.kt',
        'ButtonDetectorPackage.kt',
        'ButtonDetectorAccessibilityService.kt',
      ]) {
        fs.copyFileSync(path.join(src, f), path.join(javaDir, f));
      }

      const xmlDir = path.join(
        root,
        'android',
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      fs.copyFileSync(
        path.join(src, 'accessibility_service_config.xml'),
        path.join(xmlDir, 'accessibility_service_config.xml')
      );

      return cfg;
    },
  ]);

  // ─────────────────────────────────────────────────────────
  // 2) Ajouter le service dans AndroidManifest
  // ─────────────────────────────────────────────────────────
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.service = app.service || [];

    const alreadyExists = app.service.some(
      (s) => s.$ && s.$['android:name'] === `${KOTLIN_PACKAGE}.ButtonDetectorAccessibilityService`
    );
    if (alreadyExists) return cfg;

    app.service.push({
      $: {
        'android:name': `${KOTLIN_PACKAGE}.ButtonDetectorAccessibilityService`,
        'android:exported': 'false',
        'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
      },
      'intent-filter': [
        {
          action: [
            { $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } },
          ],
        },
      ],
      'meta-data': [
        {
          $: {
            'android:name': 'android.accessibilityservice',
            'android:resource': '@xml/accessibility_service_config',
          },
        },
      ],
    });

    return cfg;
  });

  // ─────────────────────────────────────────────────────────
  // 3) Enregistrer le package dans MainApplication
  // ─────────────────────────────────────────────────────────
  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (contents.includes('ButtonDetectorPackage()')) {
      return cfg;
    }

    // Cas Kotlin : PackageList(this).packages.apply { ... }
    if (contents.includes('PackageList(this).packages.apply')) {
      contents = contents.replace(
        /PackageList\(this\)\.packages\.apply\s*\{/,
        `PackageList(this).packages.apply {\n          add(ButtonDetectorPackage())`
      );
    } else if (contents.includes('PackageList(this).packages')) {
      // Cas Java
      contents = contents.replace(
        /PackageList\(this\)\.getPackages\(\);/,
        `PackageList(this).getPackages();\n    packages.add(new ButtonDetectorPackage());`
      );
    }

    cfg.modResults.contents = contents;
    return cfg;
  });

  return config;
}

module.exports = withButtonDetector;