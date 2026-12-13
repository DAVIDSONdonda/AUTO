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
import android.app.Activity;
import android.content.Intent;

import androidx.annotation.NonNull;

import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ActivityEventListener;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.bridge.Arguments;

public class ResourceIdBridgeModule extends ReactContextBaseJavaModule implements ActivityEventListener {
    private final ReactApplicationContext reactContext;
    private static final int CAPTURE_REQUEST = 8421;
    private Promise capturePromise;

    public ResourceIdBridgeModule(ReactApplicationContext context) {
        super(context);
        reactContext = context;
        context.addActivityEventListener(this);
    }

    @NonNull
    @Override
    public String getName() {
        return "ResourceIdBridge";
    }

    @ReactMethod
    public void captureScreenRegion(Promise promise) {
        Activity activity = getCurrentActivity();
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Aucune activité Android disponible.");
            return;
        }
        if (capturePromise != null) {
            promise.reject("CAPTURE_IN_PROGRESS", "Une capture est déjà en cours.");
            return;
        }
        capturePromise = promise;
        try {
            Intent intent = new Intent(activity, ScreenCaptureActivity.class);
            activity.startActivityForResult(intent, CAPTURE_REQUEST);
        } catch (Exception e) {
            capturePromise = null;
            promise.reject("CAPTURE_START_FAILED", e.getMessage(), e);
        }
    }

    @Override
    public void onActivityResult(Activity activity, int requestCode, int resultCode, Intent data) {
        if (requestCode != CAPTURE_REQUEST || capturePromise == null) return;
        Promise promise = capturePromise;
        capturePromise = null;
        if (resultCode != Activity.RESULT_OK || data == null) {
            promise.reject("CAPTURE_CANCELLED", "Capture annulée.");
            return;
        }
        WritableMap result = Arguments.createMap();
        result.putString("path", data.getStringExtra("path"));
        result.putInt("x", data.getIntExtra("x", 0));
        result.putInt("y", data.getIntExtra("y", 0));
        result.putInt("width", data.getIntExtra("width", 0));
        result.putInt("height", data.getIntExtra("height", 0));
        promise.resolve(result);
    }

    @Override
    public void onNewIntent(Intent intent) {
        // Rien à traiter pour cette activité.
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

const SCREEN_CAPTURE_ACTIVITY_JAVA = `package com.resourceclicker.bridge;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.util.DisplayMetrics;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;

public class ScreenCaptureActivity extends Activity {
    private static final int REQUEST_CAPTURE = 8422;
    private MediaProjection projection;
    private ImageReader imageReader;
    private android.hardware.display.VirtualDisplay virtualDisplay;
    private int screenWidth;
    private int screenHeight;
    private Bitmap screenshot;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        DisplayMetrics metrics = new DisplayMetrics();
        wm.getDefaultDisplay().getRealMetrics(metrics);
        screenWidth = metrics.widthPixels;
        screenHeight = metrics.heightPixels;
        MediaProjectionManager manager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
        startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CAPTURE);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_CAPTURE || resultCode != RESULT_OK || data == null) {
            setResult(RESULT_CANCELED);
            finish();
            return;
        }
        MediaProjectionManager manager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
        projection = manager.getMediaProjection(resultCode, data);
        imageReader = ImageReader.newInstance(screenWidth, screenHeight, PixelFormat.RGBA_8888, 2);
        virtualDisplay = projection.createVirtualDisplay("ResourceIdCapture", screenWidth, screenHeight,
                getResources().getDisplayMetrics().densityDpi,
                android.hardware.display.DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                imageReader.getSurface(), null, handler);
        waitForImage(0);
    }

    private void waitForImage(final int attempt) {
        handler.postDelayed(() -> {
            Image image = imageReader == null ? null : imageReader.acquireLatestImage();
            if (image == null) {
                if (attempt < 10) waitForImage(attempt + 1);
                else cancelCapture();
                return;
            }
            try {
                Image.Plane plane = image.getPlanes()[0];
                ByteBuffer buffer = plane.getBuffer();
                int pixelStride = plane.getPixelStride();
                int rowStride = plane.getRowStride();
                int rowPadding = rowStride - pixelStride * screenWidth;
                Bitmap full = Bitmap.createBitmap(screenWidth + rowPadding / pixelStride, screenHeight, Bitmap.Config.ARGB_8888);
                full.copyPixelsFromBuffer(buffer);
                screenshot = Bitmap.createBitmap(full, 0, 0, screenWidth, screenHeight);
                full.recycle();
            } finally {
                image.close();
            }
            releaseProjection();
            setContentView(new SelectionView(ScreenCaptureActivity.this));
        }, 350);
    }

    private void releaseProjection() {
        if (virtualDisplay != null) { virtualDisplay.release(); virtualDisplay = null; }
        if (imageReader != null) { imageReader.close(); imageReader = null; }
        if (projection != null) { projection.stop(); projection = null; }
    }

    private void cancelCapture() {
        releaseProjection();
        setResult(RESULT_CANCELED);
        finish();
    }

    private class SelectionView extends View {
        private final Paint imagePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint shadePaint = new Paint();
        private final Paint borderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint textPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private float startX, startY, endX, endY;
        private boolean selecting;
        private final RectF imageRect = new RectF();

        SelectionView(Context context) {
            super(context);
            shadePaint.setColor(Color.argb(110, 0, 0, 0));
            borderPaint.setColor(Color.WHITE);
            borderPaint.setStyle(Paint.Style.STROKE);
            borderPaint.setStrokeWidth(5);
            textPaint.setColor(Color.WHITE);
            textPaint.setTextSize(42);
            setBackgroundColor(Color.BLACK);
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            if (screenshot == null) return;
            float scale = Math.min(getWidth() / (float) screenshot.getWidth(), getHeight() / (float) screenshot.getHeight());
            float dw = screenshot.getWidth() * scale;
            float dh = screenshot.getHeight() * scale;
            imageRect.set((getWidth() - dw) / 2f, (getHeight() - dh) / 2f, (getWidth() + dw) / 2f, (getHeight() + dh) / 2f);
            canvas.drawBitmap(screenshot, null, imageRect, imagePaint);
            canvas.drawRect(imageRect, shadePaint);
            if (!selecting) {
                canvas.drawText("Trace un rectangle autour de l'image", 30, 70, textPaint);
            } else {
                RectF selected = normalized(startX, startY, endX, endY);
                canvas.drawBitmap(screenshot, null, imageRect, imagePaint);
                canvas.drawRect(selected, borderPaint);
            }
        }

        private RectF normalized(float ax, float ay, float bx, float by) {
            return new RectF(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by));
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            switch (event.getAction()) {
                case MotionEvent.ACTION_DOWN:
                    startX = event.getX(); startY = event.getY(); endX = startX; endY = startY; selecting = true; invalidate(); return true;
                case MotionEvent.ACTION_MOVE:
                    endX = event.getX(); endY = event.getY(); invalidate(); return true;
                case MotionEvent.ACTION_UP:
                    endX = event.getX(); endY = event.getY();
                    RectF selected = normalized(startX, startY, endX, endY);
                    if (selected.width() < 20 || selected.height() < 20) { selecting = false; invalidate(); return true; }
                    saveSelection(selected);
                    return true;
                default: return true;
            }
        }

        private void saveSelection(RectF viewRect) {
            float sx = screenshot.getWidth() / imageRect.width();
            float sy = screenshot.getHeight() / imageRect.height();
            int left = Math.max(0, Math.round((viewRect.left - imageRect.left) * sx));
            int top = Math.max(0, Math.round((viewRect.top - imageRect.top) * sy));
            int right = Math.min(screenshot.getWidth(), Math.round((viewRect.right - imageRect.left) * sx));
            int bottom = Math.min(screenshot.getHeight(), Math.round((viewRect.bottom - imageRect.top) * sy));
            if (right <= left || bottom <= top) { cancelCapture(); return; }
            Bitmap crop = Bitmap.createBitmap(screenshot, left, top, right - left, bottom - top);
            File file = new File(getFilesDir(), "captured_template_" + System.currentTimeMillis() + ".png");
            try (FileOutputStream out = new FileOutputStream(file)) {
                crop.compress(Bitmap.CompressFormat.PNG, 100, out);
                crop.recycle();
                Intent result = new Intent();
                result.putExtra("path", file.getAbsolutePath());
                result.putExtra("x", left); result.putExtra("y", top);
                result.putExtra("width", right - left); result.putExtra("height", bottom - top);
                setResult(RESULT_OK, result);
                finish();
            } catch (Exception e) {
                cancelCapture();
            }
        }
    }

    @Override protected void onDestroy() {
        releaseProjection();
        if (screenshot != null && !screenshot.isRecycled()) screenshot.recycle();
        super.onDestroy();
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

  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    application.activity = application.activity || [];
    if (!application.activity.some((a) => a.$?.["android:name"] === "com.resourceclicker.bridge.ScreenCaptureActivity")) {
      application.activity.push({
        $: {
          "android:name": "com.resourceclicker.bridge.ScreenCaptureActivity",
          "android:exported": "false",
        },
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
    fs.writeFileSync(path.join(javaDir, "ScreenCaptureActivity.java"), SCREEN_CAPTURE_ACTIVITY_JAVA);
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
    permissions: ["INTERNET", "VIBRATE", "FOREGROUND_SERVICE", "FOREGROUND_SERVICE_MEDIA_PROJECTION"]
  },
  plugins: [withAccessibilityService],
  web: { bundler: "metro" }
};
 
