package com.onlyfaucet.solver

import android.content.Intent
import android.graphics.Rect
import android.provider.Settings
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class ButtonDetectorModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

    override fun getName() = "ButtonDetector"

    @ReactMethod
    fun startDetection(resourceId: String, autoClick: Boolean) {
        val svc = ButtonDetectorAccessibilityService.instance
            ?: throw IllegalStateException(
                "Service d'accessibilité non activé. Active-le dans les paramètres Android."
            )

        svc.reactContext = ctx
        ButtonDetectorAccessibilityService.autoClickEnabled = autoClick
        ButtonDetectorAccessibilityService.targetResourceId = resourceId

        // Scan immédiat de la fenêtre courante
        val root = svc.rootInActiveWindow
        if (root != null) {
            val node = find(root, resourceId)
            if (node != null) {
                val bounds = Rect()
                node.getBoundsInScreen(bounds)
                val detected = Arguments.createMap().apply {
                    putString("resourceId", resourceId)
                    putMap("bounds", Arguments.createMap().apply {
                        putInt("x", bounds.left)
                        putInt("y", bounds.top)
                        putInt("width", bounds.width())
                        putInt("height", bounds.height())
                    })
                }
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("ButtonDetected", detected)

                if (autoClick) {
                    val clicked = performClick(node)
                    if (clicked) {
                        val p = Arguments.createMap().apply {
                            putString("resourceId", resourceId)
                        }
                        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                            .emit("ButtonClicked", p)
                    } else {
                        val e = Arguments.createMap().apply {
                            putString("message", "Clic impossible")
                        }
                        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                            .emit("ButtonDetectError", e)
                    }
                }
                ButtonDetectorAccessibilityService.targetResourceId = null
            }
        }
    }

    private fun find(root: AccessibilityNodeInfo, id: String): AccessibilityNodeInfo? {
        if (root.viewIdResourceName == id) return root
        for (i in 0 until root.childCount) {
            val c = root.getChild(i) ?: continue
            val f = find(c, id)
            if (f != null) return f
        }
        return null
    }

    private fun performClick(node: AccessibilityNodeInfo): Boolean {
        if (node.isClickable && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            return true
        }
        var parent = node.parent
        while (parent != null) {
            if (parent.isClickable &&
                parent.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            ) {
                return true
            }
            parent = parent.parent
        }
        return false
    }

    @ReactMethod
    fun stopDetection() {
        ButtonDetectorAccessibilityService.targetResourceId = null
    }

    @ReactMethod
    fun openAccessibilitySettings() {
        val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(intent)
    }
}