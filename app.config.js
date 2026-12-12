const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require("@expo/config-plugins");

const JAVA_PACKAGE = "com.resourceclicker.bridge";
const JAVA_DIR = ["com", "resourceclicker", "bridge"];

const SERVICE_JAVA = `package com.resourceclicker.bridge;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityEvent;
import android.content.SharedPreferences;

import java.util.List;

public class ResourceIdAccessibilityService extends AccessibilityService {
    public static final String PREFS_NAME = "resource_id_clicker";
    public static final String RESOURCE_ID_KEY = "resource_id";
    private static final long POLL_INTERVAL_MS = 1000L;
    private static ResourceIdAccessibilityService instance;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean autoMode = false;
    private final Runnable autoRunnable = new Runnable() {
        @Override
        public void run() {
            if (autoMode) {
                clickConfiguredResource();
                handler.postDelayed(this, POLL_INTERVAL_MS);
            }
        }
    };

    public static ResourceIdAccessibilityService getInstance() {
        return instance;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        AccessibilityServiceInfo info = getServiceInfo();
        if (info != null) {
            info.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                    | AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
                    | AccessibilityEvent.TYPE_VIEW_CLICKED;
            info.feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC;
            info.flags |= AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS
                    | AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
            info.notificationTimeout = 100;
            setServiceInfo(info);
        }
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (autoMode && (event.getEventType() == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                || event.getEventType() == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)) {
            clickConfiguredResource();
        }
    }

    @Override
    public void onInterrupt() {
        // Le service est interrompu par Android ; le mode automatique est arrêté proprement.
        setAutoMode(false);
    }

    @Override
    public void onDestroy() {
        setAutoMode(false);
        if (instance == this) instance = null;
        super.onDestroy();
    }

    public void setAutoMode(boolean enabled) {
        autoMode = enabled;
        handler.removeCallbacks(autoRunnable);
        if (enabled) handler.post(autoRunnable);
    }

    public boolean clickConfiguredResource() {
        String resourceId = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .getString(RESOURCE_ID_KEY, "");
        return clickResource(resourceId);
    }

    public boolean clickResource(String resourceId) {
        if (resourceId == null || resourceId.trim().isEmpty()) return false;
        AccessibilityNodeInfo root = getRootInActiveWindow();
        if (root == null) return false;
        try {
            List<AccessibilityNodeInfo> nodes = root.findAccessibilityNodeInfosByViewId(resourceId.trim());
            if (nodes == null) return false;
            for (AccessibilityNodeInfo node : nodes) {
                if (tryClick(node)) return true;
            }
        } catch (IllegalArgumentException ignored) {
            // Android lève une exception pour certains IDs mal formés.
        } finally {
            root.recycle();
        }
        return false;
    }

    private boolean tryClick(AccessibilityNodeInfo node) {
        if (node == null || !node.isVisibleToUser() || !node.isEnabled()) return false;
        if (node.isClickable() && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
        AccessibilityNodeInfo parent = node.getParent();
        for (int depth = 0; parent != null && depth < 3; depth++) {
            if (parent.isVisibleToUser() && parent.isEnabled() && parent.isClickable()
                    && parent.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
            AccessibilityNodeInfo next = parent.getParent();
            parent.recycle();
            parent = next;
        }
        if (parent != null) parent.recycle();
        return false;
    }
}
`;

const MODULE_JAVA = `package com.resourceclicker.bridge;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

public class ResourceIdBridgeModule extends ReactContextBaseJavaModule {
    private final ReactApplicationContext reactContext;

    public ResourceIdBridgeModule(ReactApplicationContext context) {
        super(context);
        reactContext = context;
    }

    @NonNull
    @Override
    public String getName() {
        return "ResourceIdBridge";
    }

    @ReactMethod
    public void setResourceId(String resourceId, Promise promise) {
        reactContext.getSharedPreferences(ResourceIdAccessibilityService.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(ResourceIdAccessibilityService.RESOURCE_ID_KEY, resourceId == null ? "" : resourceId.trim())
                .apply();
        promise.resolve(null);
    }

    @ReactMethod
    public void isAccessibilityServiceEnabled(Promise promise) {
        String enabledServices = Settings.Secure.getString(
                reactContext.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        ComponentName expected = new ComponentName(reactContext, ResourceIdAccessibilityService.class);
        boolean enabled = enabledServices != null && enabledServices.contains(expected.flattenToString());
        promise.resolve(enabled);
    }

    @ReactMethod
    public void openAccessibilitySettings(Promise promise) {
        Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        reactContext.startActivity(intent);
        promise.resolve(null);
    }

    @ReactMethod
    public void detectAndClick(Promise promise) {
        ResourceIdAccessibilityService service = ResourceIdAccessibilityService.getInstance();
        promise.resolve(service != null && service.clickConfiguredResource());
    }

    @ReactMethod
    public void startAuto(Promise promise) {
        ResourceIdAccessibilityService service = ResourceIdAccessibilityService.getInstance();
        if (service == null) {
            promise.reject("SERVICE_UNAVAILABLE", "Le service d'accessibilité n'est pas actif.");
            return;
        }
        service.setAutoMode(true);
        promise.resolve(null);
    }

    @ReactMethod
    public void stopAuto(Promise promise) {
        ResourceIdAccessibilityService service = ResourceIdAccessibilityService.getInstance();
        if (service != null) service.setAutoMode(false);
        promise.resolve(null);
    }
}
`;

const PACKAGE_JAVA = `package com.resourceclicker.bridge;

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.uimanager.ViewManager;

import java.util.Collections;
import java.util.List;

public class ResourceIdBridgePackage implements ReactPackage {
    @Override
    public List<NativeModule> createNativeModules(ReactApplicationContext reactContext) {
        return Collections.<NativeModule>singletonList(new ResourceIdBridgeModule(reactContext));
    }

    @Override
    public List<ViewManager> createViewManagers(ReactApplicationContext reactContext) {
        return Collections.emptyList();
    }
}
`;

const ACCESSIBILITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged|typeViewClicked"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:canRetrieveWindowContent="true"
    android:description="@string/accessibility_service_description"
    android:notificationTimeout="100"
    android:accessibilityFlags="flagReportViewIds|flagRetrieveInteractiveWindows" />
`;

const patchMainApplication = (config) => withMainApplication(config, (mod) => {
  const marker = "PackageList(this).packages.apply {";
  const addition = "PackageList(this).packages.apply {\n        add(com.resourceclicker.bridge.ResourceIdBridgePackage())";
  if (mod.modResults.contents.includes("ResourceIdBridgePackage")) return mod;
  if (mod.modResults.contents.includes(marker)) {
    mod.modResults.contents = mod.modResults.contents.replace(marker, addition);
  } else {
    throw new Error("Impossible de trouver la liste des packages React Native dans MainApplication.");
  }
  return mod;
});

const withAccessibilityService = (config) => {
  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (!application) throw new Error("Manifest Android sans application.");
    application.service = application.service || [];
    const alreadyAdded = application.service.some(
      (service) => service.$?.["android:name"] === "com.resourceclicker.bridge.ResourceIdAccessibilityService",
    );
    if (!alreadyAdded) {
      application.service.push({
        $: {
          "android:name": "com.resourceclicker.bridge.ResourceIdAccessibilityService",
          "android:label": "Resource ID Clicker",
          "android:permission": "android.permission.BIND_ACCESSIBILITY_SERVICE",
          "android:exported": "true",
        },
        "intent-filter": [{ action: [{ $: { "android:name": "android.accessibilityservice.AccessibilityService" } }] }],
        "meta-data": [{ $: { "android:name": "android.accessibilityservice", "android:resource": "@xml/accessibility_service_config" } }],
      });
    }
    return mod;
  });

  config = patchMainApplication(config);

  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.contents.includes("CM_KEYSTORE_PATH")) return mod;
    const releaseSigning = `    signingConfigs {
        release {
            if (System.getenv("CM_KEYSTORE_PATH")) {
                storeFile file(System.getenv("CM_KEYSTORE_PATH"))
                storePassword System.getenv("CM_KEYSTORE_PASSWORD")
                keyAlias System.getenv("CM_KEY_ALIAS")
                keyPassword System.getenv("CM_KEY_PASSWORD")
            }
        }
    }
`;
    mod.modResults.contents = mod.modResults.contents.replace(
      "    buildTypes {\n",
      `${releaseSigning}    buildTypes {\n`,
    );
    mod.modResults.contents = mod.modResults.contents.replace(
      "signingConfig signingConfigs.debug\n            def enableShrinkResources",
      "signingConfig (System.getenv(\"CM_KEYSTORE_PATH\") ? signingConfigs.release : signingConfigs.debug)\n            def enableShrinkResources",
    );
    return mod;
  });

  return withDangerousMod(config, ["android", async (mod) => {
    const androidRoot = mod.modRequest.platformProjectRoot;
    const javaDir = path.join(androidRoot, "app", "src", "main", "java", ...JAVA_DIR);
    const xmlDir = path.join(androidRoot, "app", "src", "main", "res", "xml");
    const valuesDir = path.join(androidRoot, "app", "src", "main", "res", "values");
    fs.mkdirSync(javaDir, { recursive: true });
    fs.mkdirSync(xmlDir, { recursive: true });
    fs.mkdirSync(valuesDir, { recursive: true });
    fs.writeFileSync(path.join(javaDir, "ResourceIdAccessibilityService.java"), SERVICE_JAVA);
    fs.writeFileSync(path.join(javaDir, "ResourceIdBridgeModule.java"), MODULE_JAVA);
    fs.writeFileSync(path.join(javaDir, "ResourceIdBridgePackage.java"), PACKAGE_JAVA);
    fs.writeFileSync(path.join(xmlDir, "accessibility_service_config.xml"), ACCESSIBILITY_XML);
    const stringsPath = path.join(valuesDir, "resource_id_clicker_strings.xml");
    if (!fs.existsSync(stringsPath)) {
      fs.writeFileSync(stringsPath, `<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="accessibility_service_description">Permet de rechercher et cliquer l’identifiant saisi dans la fenêtre active.</string></resources>\n`);
    }
    return mod;
  }]);
};


module.exports = {
  name: "Resource ID Clicker",
  slug: "resource-id-clicker",
  version: "1.0.0",
  orientation: "portrait",
  userInterfaceStyle: "dark",
  newArchEnabled: false,
  android: {
    package: "com.resourceclicker.clicker",
    versionCode: 1,
    permissions: ["INTERNET", "VIBRATE"]
  },
  plugins: [withAccessibilityService],
  web: { bundler: "metro" }
};
