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
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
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

    public void clickAt(float x, float y) {
        if (android.os.Build.VERSION.SDK_INT < 24) return;
        Path path = new Path();
        path.moveTo(x, y);
        GestureDescription.StrokeDescription stroke = new GestureDescription.StrokeDescription(path, 0, 80);
        dispatchGesture(new GestureDescription.Builder().addStroke(stroke).build(), null, null);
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
import android.content.BroadcastReceiver;
import android.content.IntentFilter;
import com.facebook.react.modules.core.DeviceEventManagerModule;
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
    private static final int VISUAL_REQUEST = 8423;
    private Promise visualPromise;
    private final BroadcastReceiver visualReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (!"com.resourceclicker.bridge.VISUAL_DETECTED".equals(intent.getAction())) return;
            com.facebook.react.bridge.WritableMap map = Arguments.createMap();
            map.putInt("x", intent.getIntExtra("x", 0)); map.putInt("y", intent.getIntExtra("y", 0));
            map.putDouble("score", intent.getFloatExtra("score", 1f));
            reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class).emit("VisualDetected", map);
        }
    };

    public ResourceIdBridgeModule(ReactApplicationContext context) {
        super(context);
        reactContext = context;
        context.addActivityEventListener(this);
        if (android.os.Build.VERSION.SDK_INT >= 33) context.registerReceiver(visualReceiver, new IntentFilter("com.resourceclicker.bridge.VISUAL_DETECTED"), Context.RECEIVER_NOT_EXPORTED);
        else context.registerReceiver(visualReceiver, new IntentFilter("com.resourceclicker.bridge.VISUAL_DETECTED"));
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
        if (requestCode == VISUAL_REQUEST && visualPromise != null) {
            Promise promise = visualPromise; visualPromise = null;
            if (resultCode == Activity.RESULT_OK) promise.resolve(true);
            else promise.reject("DETECTION_CANCELLED", "Détection annulée.");
            return;
        }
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
    public void onCatalystInstanceDestroy() {
        try { reactContext.unregisterReceiver(visualReceiver); } catch (Exception ignored) {}
        super.onCatalystInstanceDestroy();
    }

    @Override
    public void onNewIntent(Intent intent) {
        // Rien à traiter pour cette activité.
    }

    @ReactMethod
    public void startVisualDetection(String templatePath, int x, int y, int width, int height, boolean autoClick, Promise promise) {
        Activity activity = getCurrentActivity();
        if (activity == null) { promise.reject("NO_ACTIVITY", "Aucune activité Android disponible."); return; }
        if (visualPromise != null) { promise.reject("DETECTION_IN_PROGRESS", "Une détection est déjà active."); return; }
        visualPromise = promise;
        Intent intent = new Intent(activity, ScreenCaptureActivity.class);
        intent.putExtra("mode", "detect");
        intent.putExtra("template_path", templatePath);
        intent.putExtra("region_x", x); intent.putExtra("region_y", y);
        intent.putExtra("region_width", width); intent.putExtra("region_height", height);
        intent.putExtra("auto_click", autoClick);
        activity.startActivityForResult(intent, VISUAL_REQUEST);
    }

    @ReactMethod
    public void stopVisualDetection(Promise promise) {
        reactContext.stopService(new Intent(reactContext, ScreenCaptureOverlayService.class));
        promise.resolve(null);
    }

    @ReactMethod
    public void getVisualLogs(Promise promise) {
        String raw = reactContext.getSharedPreferences("visual_detection", Context.MODE_PRIVATE).getString("logs", "");
        com.facebook.react.bridge.WritableArray result = Arguments.createArray();
        if (!raw.isEmpty()) for (String line : raw.split("\\n")) if (!line.isEmpty()) result.pushString(line);
        promise.resolve(result);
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
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;

public class ScreenCaptureActivity extends Activity {
    private static final int REQUEST_OVERLAY = 8401;
    private static final int REQUEST_CAPTURE = 8402;
    public static final String ACTION_RESULT = "com.resourceclicker.bridge.CAPTURE_RESULT";
    private String mode = "template";
    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (!ACTION_RESULT.equals(intent.getAction())) return;
            Intent result = new Intent();
            if (intent.hasExtra("error")) {
                ScreenCaptureActivity.this.setResult(RESULT_CANCELED, result);
            } else {
                result.putExtra("path", intent.getStringExtra("path"));
                result.putExtra("x", intent.getIntExtra("x", 0));
                result.putExtra("y", intent.getIntExtra("y", 0));
                result.putExtra("width", intent.getIntExtra("width", 0));
                result.putExtra("height", intent.getIntExtra("height", 0));
                ScreenCaptureActivity.this.setResult(RESULT_OK, result);
            }
            finish();
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        mode = getIntent().getStringExtra("mode");
        if (mode == null) mode = "template";
        if (android.os.Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, new IntentFilter(ACTION_RESULT), Context.RECEIVER_NOT_EXPORTED); else registerReceiver(receiver, new IntentFilter(ACTION_RESULT));
        continueCaptureFlow();
    }

    private void continueCaptureFlow() {
        if (!Settings.canDrawOverlays(this)) {
            Intent settings = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName()));
            startActivityForResult(settings, REQUEST_OVERLAY);
            return;
        }
        MediaProjectionManager manager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
        startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CAPTURE);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_OVERLAY) {
            if (Settings.canDrawOverlays(this)) continueCaptureFlow(); else cancel();
            return;
        }
        if (requestCode == REQUEST_CAPTURE) {
            if (resultCode != RESULT_OK || data == null) { cancel(); return; }
            Intent service = new Intent(this, ScreenCaptureOverlayService.class);
            service.putExtra("result_code", resultCode);
            service.putExtra("projection_data", data);
            service.putExtra("mode", mode);
            if ("detect".equals(mode)) {
                Intent original = getIntent();
                service.putExtra("template_path", original.getStringExtra("template_path"));
                service.putExtra("region_x", original.getIntExtra("region_x", 0));
                service.putExtra("region_y", original.getIntExtra("region_y", 0));
                service.putExtra("region_width", original.getIntExtra("region_width", 0));
                service.putExtra("region_height", original.getIntExtra("region_height", 0));
                service.putExtra("auto_click", original.getBooleanExtra("auto_click", true));
            }
            if (android.os.Build.VERSION.SDK_INT >= 26) startForegroundService(service); else startService(service);
            if ("detect".equals(mode)) {
                setResult(RESULT_OK);
                finish();
            } else {
                // Le cadre flottant reste au-dessus de l’application cible.
                moveTaskToBack(true);
            }
        }
    }

    private void cancel() { setResult(RESULT_CANCELED); finish(); }

    @Override protected void onDestroy() {
        try { unregisterReceiver(receiver); } catch (Exception ignored) {}
        super.onDestroy();
    }
}
`;

const SCREEN_CAPTURE_OVERLAY_SERVICE_JAVA = `package com.resourceclicker.bridge;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.graphics.BitmapFactory;
import android.graphics.Point;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.util.DisplayMetrics;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;

public class ScreenCaptureOverlayService extends Service {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private WindowManager windowManager;
    private SelectionView selectionView;
    private MediaProjection projection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private int screenWidth, screenHeight;
    private String mode;
    private Bitmap templateBitmap;
    private int regionX, regionY, regionWidth, regionHeight;
    private boolean autoClick;
    private long lastDetectionAt;

    @Override public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startForeground(9001, buildNotification());
        DisplayMetrics metrics = getResources().getDisplayMetrics();
        screenWidth = metrics.widthPixels;
        screenHeight = metrics.heightPixels;
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        mode = intent.getStringExtra("mode");
        Intent data = getIntentExtra(intent, "projection_data");
        MediaProjectionManager manager = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
        projection = manager.getMediaProjection(intent.getIntExtra("result_code", -1), data);
        if ("detect".equals(mode)) {
            templateBitmap = BitmapFactory.decodeFile(intent.getStringExtra("template_path"));
            regionX = intent.getIntExtra("region_x", 0); regionY = intent.getIntExtra("region_y", 0);
            regionWidth = intent.getIntExtra("region_width", 0); regionHeight = intent.getIntExtra("region_height", 0);
            autoClick = intent.getBooleanExtra("auto_click", false);
            startVisualLoop();
            return START_NOT_STICKY;
        }
        selectionView = new SelectionView(this);
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT,
                Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.START;
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        windowManager.addView(selectionView, params);
        return START_NOT_STICKY;
    }

    @SuppressWarnings("deprecation")
    private Intent getIntentExtra(Intent intent, String key) {
        if (Build.VERSION.SDK_INT >= 33) return intent.getParcelableExtra(key, Intent.class);
        return (Intent) intent.getParcelableExtra(key);
    }

    private Notification buildNotification() {
        if (Build.VERSION.SDK_INT >= 26) {
            return new Notification.Builder(this, "capture").setContentTitle("Sélection de zone active").setSmallIcon(android.R.drawable.ic_menu_crop).build();
        }
        return new Notification.Builder(this).setContentTitle("Sélection de zone active").setSmallIcon(android.R.drawable.ic_menu_crop).build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel("capture", "Capture d’écran", NotificationManager.IMPORTANCE_LOW);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(channel);
        }
    }

    private void startVisualLoop() {
        try {
            imageReader = ImageReader.newInstance(screenWidth, screenHeight, PixelFormat.RGBA_8888, 2);
            virtualDisplay = projection.createVirtualDisplay("VisualDetection", screenWidth, screenHeight,
                    getResources().getDisplayMetrics().densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    imageReader.getSurface(), null, handler);
            handler.postDelayed(this::visualFrame, 400);
        } catch (Exception e) { sendError(e.getMessage()); }
    }

    private void visualFrame() {
        if (!"detect".equals(mode)) return;
        Image image = imageReader == null ? null : imageReader.acquireLatestImage();
        if (image != null) {
            Bitmap full = null;
            try {
                Image.Plane plane = image.getPlanes()[0]; ByteBuffer buffer = plane.getBuffer();
                int stride = plane.getPixelStride(); int padding = plane.getRowStride() - stride * screenWidth;
                full = Bitmap.createBitmap(screenWidth + padding / stride, screenHeight, Bitmap.Config.ARGB_8888);
                full.copyPixelsFromBuffer(buffer);
                Bitmap screen = Bitmap.createBitmap(full, 0, 0, screenWidth, screenHeight);
                Match match = findTemplate(screen, templateBitmap, regionX, regionY, regionWidth, regionHeight);
                if (match.found && System.currentTimeMillis() - lastDetectionAt > 1500) {
                    lastDetectionAt = System.currentTimeMillis();
                    appendVisualLog("✅ Image détectée à x=" + match.x + ", y=" + match.y + " score=" + match.score);
                    Intent event = new Intent("com.resourceclicker.bridge.VISUAL_DETECTED").setPackage(getPackageName());
                    event.putExtra("x", match.x); event.putExtra("y", match.y); event.putExtra("score", match.score); sendBroadcast(event);
                    if (autoClick) {
                        ResourceIdAccessibilityService accessibility = ResourceIdAccessibilityService.getInstance();
                        if (accessibility != null) {
                            accessibility.clickAt(match.x + templateBitmap.getWidth() / 2f, match.y + templateBitmap.getHeight() / 2f);
                            appendVisualLog("🖱️ Clic automatique envoyé");
                        } else {
                            appendVisualLog("⚠️ Clic impossible : service d'accessibilité non activé");
                        }
                    }
                }
                screen.recycle();
            } catch (Exception e) { appendVisualLog("❌ Détection : " + e.getMessage()); }
            finally { image.close(); if (full != null) full.recycle(); }
        }
        handler.postDelayed(this::visualFrame, 700);
    }

    private static class Match { boolean found; int x, y; float score; Match(boolean f, int xx, int yy, float s) { found=f; x=xx; y=yy; score=s; } }
    private Match findTemplate(Bitmap screen, Bitmap template, int x, int y, int w, int h) {
        if (template == null || w < template.getWidth() || h < template.getHeight()) return new Match(false, 0, 0, 1f);
        int step = 4; float best = Float.MAX_VALUE; int bx = 0, by = 0;
        for (int yy = y; yy <= y + h - template.getHeight(); yy += step) for (int xx = x; xx <= x + w - template.getWidth(); xx += step) {
            float error = 0; int samples = 0; int sx = Math.max(1, template.getWidth() / 24); int sy = Math.max(1, template.getHeight() / 24);
            for (int ty = 0; ty < template.getHeight(); ty += sy) for (int tx = 0; tx < template.getWidth(); tx += sx) {
                int a = template.getPixel(tx, ty), b = screen.getPixel(xx + tx, yy + ty);
                float dr = Color.red(a) - Color.red(b), dg = Color.green(a) - Color.green(b), db = Color.blue(a) - Color.blue(b);
                error += (dr * dr + dg * dg + db * db) / 195075f; samples++;
            }
            error /= Math.max(1, samples); if (error < best) { best = error; bx = xx; by = yy; }
        }
        return new Match(best < 0.08f, bx, by, best);
    }
    private void appendVisualLog(String line) { android.content.SharedPreferences p = getSharedPreferences("visual_detection", MODE_PRIVATE); String old = p.getString("logs", ""); String next = (line + "\\n" + old); if (next.length() > 12000) next = next.substring(0, 12000); p.edit().putString("logs", next).apply(); }

    private void confirmSelection(RectF r) {
        if (windowManager != null && selectionView != null) windowManager.removeView(selectionView);
        handler.postDelayed(() -> capture(r), 180);
    }

    private void capture(RectF r) {
        try {
            imageReader = ImageReader.newInstance(screenWidth, screenHeight, PixelFormat.RGBA_8888, 2);
            virtualDisplay = projection.createVirtualDisplay("ResourceIdCapture", screenWidth, screenHeight,
                    getResources().getDisplayMetrics().densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    imageReader.getSurface(), null, handler);
            handler.postDelayed(() -> readImage(r, 0), 350);
        } catch (Exception e) { sendError(e.getMessage()); }
    }

    private void readImage(RectF r, int attempt) {
        Image image = imageReader == null ? null : imageReader.acquireLatestImage();
        if (image == null) { if (attempt < 10) handler.postDelayed(() -> readImage(r, attempt + 1), 100); else sendError("Capture impossible"); return; }
        Bitmap full = null;
        try {
            Image.Plane plane = image.getPlanes()[0]; ByteBuffer buffer = plane.getBuffer();
            int pixelStride = plane.getPixelStride(); int rowStride = plane.getRowStride();
            int padding = rowStride - pixelStride * screenWidth;
            full = Bitmap.createBitmap(screenWidth + padding / pixelStride, screenHeight, Bitmap.Config.ARGB_8888);
            full.copyPixelsFromBuffer(buffer);
            Bitmap screen = Bitmap.createBitmap(full, 0, 0, screenWidth, screenHeight);
            int left = Math.max(0, Math.round(r.left)); int top = Math.max(0, Math.round(r.top));
            int right = Math.min(screenWidth, Math.round(r.right)); int bottom = Math.min(screenHeight, Math.round(r.bottom));
            Bitmap crop = Bitmap.createBitmap(screen, left, top, right - left, bottom - top);
            File file = new File(getFilesDir(), "captured_" + ("region".equals(mode) ? "region" : "template") + "_" + System.currentTimeMillis() + ".png");
            FileOutputStream out = new FileOutputStream(file); crop.compress(Bitmap.CompressFormat.PNG, 100, out); out.close();
            crop.recycle(); screen.recycle(); sendResult(file, left, top, right - left, bottom - top);
        } catch (Exception e) { sendError(e.getMessage()); } finally { image.close(); if (full != null) full.recycle(); }
    }

    private void sendResult(File file, int x, int y, int w, int h) {
        Intent out = new Intent(ScreenCaptureActivity.ACTION_RESULT).setPackage(getPackageName());
        out.putExtra("path", file.getAbsolutePath()); out.putExtra("x", x); out.putExtra("y", y); out.putExtra("width", w); out.putExtra("height", h);
        sendBroadcast(out); stopSelf();
    }
    private void sendError(String message) { Intent out = new Intent(ScreenCaptureActivity.ACTION_RESULT).setPackage(getPackageName()); out.putExtra("error", message == null ? "Erreur de capture" : message); sendBroadcast(out); stopSelf(); }

    private class SelectionView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG); private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        private RectF rect = new RectF(screenWidth * .2f, screenHeight * .25f, screenWidth * .8f, screenHeight * .65f);
        private float downX, downY; private RectF startRect; private int modeTouch = 0;
        SelectionView(Context c) { super(c); setLayerType(View.LAYER_TYPE_SOFTWARE, null); text.setColor(Color.WHITE); text.setTextSize(42); }
        @Override protected void onDraw(Canvas c) { super.onDraw(c); paint.setStyle(Paint.Style.FILL); paint.setColor(Color.argb(55, 0, 0, 0)); c.drawRect(0,0,getWidth(),getHeight(),paint); paint.setStyle(Paint.Style.STROKE); paint.setStrokeWidth(5); paint.setColor(Color.WHITE); c.drawRect(rect,paint); paint.setStyle(Paint.Style.FILL); paint.setColor(Color.rgb(16,185,129)); c.drawCircle(rect.right + 42, rect.top - 12, 30, paint); text.setTextSize(34); text.setColor(Color.WHITE); c.drawText("✓", rect.right + 30, rect.top - 1, text); paint.setColor(Color.WHITE); for (float[] p : new float[][]{{rect.left,rect.top},{rect.right,rect.top},{rect.left,rect.bottom},{rect.right,rect.bottom}}) c.drawCircle(p[0],p[1],14,paint); text.setTextSize(32); c.drawText("Déplace, redimensionne puis valide", 28, 55, text); }
        @Override public boolean onTouchEvent(MotionEvent e) { float x=e.getX(), y=e.getY(); if(e.getAction()==MotionEvent.ACTION_DOWN){downX=x;downY=y;startRect=new RectF(rect); if(Math.hypot(x-(rect.right+42),y-(rect.top-12))<45){confirmSelection(rect);return true;} modeTouch=corner(x,y);return true;} if(e.getAction()==MotionEvent.ACTION_MOVE){float dx=x-downX,dy=y-downY; if(modeTouch==0)rect=new RectF(startRect.left+dx,startRect.top+dy,startRect.right+dx,startRect.bottom+dy); else resize(modeTouch,x,y); invalidate();return true;} if(e.getAction()==MotionEvent.ACTION_UP){return true;} return true; }
        private int corner(float x,float y){if(Math.hypot(x-rect.left,y-rect.top)<40)return 1;if(Math.hypot(x-rect.right,y-rect.top)<40)return 2;if(Math.hypot(x-rect.left,y-rect.bottom)<40)return 3;if(Math.hypot(x-rect.right,y-rect.bottom)<40)return 4;return 0;}
        private void resize(int c,float x,float y){if(c==1){rect.left=Math.min(x,rect.right-40);rect.top=Math.min(y,rect.bottom-40);} if(c==2){rect.right=Math.max(x,rect.left+40);rect.top=Math.min(y,rect.bottom-40);} if(c==3){rect.left=Math.min(x,rect.right-40);rect.bottom=Math.max(y,rect.top+40);} if(c==4){rect.right=Math.max(x,rect.left+40);rect.bottom=Math.max(y,rect.top+40);}}
    }
    @Override public void onDestroy(){try{if(windowManager!=null&&selectionView!=null)windowManager.removeView(selectionView);}catch(Exception ignored){} if(virtualDisplay!=null)virtualDisplay.release();if(imageReader!=null)imageReader.close();if(projection!=null)projection.stop();super.onDestroy();}
    @Override public IBinder onBind(Intent intent){return null;}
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
          "android:theme": "@android:style/Theme.Translucent.NoTitleBar",
        },
      });
    }
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    application.service = application.service || [];
    if (!application.service.some((x) => x.$?.["android:name"] === "com.resourceclicker.bridge.ScreenCaptureOverlayService")) {
      application.service.push({ $: {
        "android:name": "com.resourceclicker.bridge.ScreenCaptureOverlayService",
        "android:exported": "false",
        "android:foregroundServiceType": "mediaProjection"
      }});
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
    fs.writeFileSync(path.join(javaDir, "ScreenCaptureOverlayService.java"), SCREEN_CAPTURE_OVERLAY_SERVICE_JAVA);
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
