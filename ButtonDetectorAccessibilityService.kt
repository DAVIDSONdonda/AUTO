package com.onlyfaucet.solver

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import android.graphics.Rect

class ButtonDetectorAccessibilityService : AccessibilityService() {

    companion object {
        var instance: ButtonDetectorAccessibilityService? = null
        var targetResourceId: String? = null
        var autoClickEnabled: Boolean = true
        var reactContext: ReactApplicationContext? = null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val id = targetResourceId ?: return
        val root = rootInActiveWindow ?: return
        val node = findByViewId(root, id) ?: return
        handleNode(node, id)
    }

    private fun findByViewId(root: AccessibilityNodeInfo, id: String): AccessibilityNodeInfo? {
        if (root.viewIdResourceName == id) return root
        for (i in 0 until root.childCount) {
            val child = root.getChild(i) ?: continue
            val found = findByViewId(child, id)
            if (found != null) return found
        }
        return null
    }

    private fun handleNode(node: AccessibilityNodeInfo, id: String) {
        val ctx = reactContext ?: return

        // 1) Émettre ButtonDetected
        val bounds = Rect()
        node.getBoundsInScreen(bounds)
        val detectedPayload = Arguments.createMap().apply {
            putString("resourceId", id)
            putMap("bounds", Arguments.createMap().apply {
                putInt("x", bounds.left)
                putInt("y", bounds.top)
                putInt("width", bounds.width())
                putInt("height", bounds.height())
            })
        }
        ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("ButtonDetected", detectedPayload)

        // 2) Clic automatique si activé
        if (autoClickEnabled) {
            val clicked = performClick(node)
            if (clicked) {
                val clickedPayload = Arguments.createMap().apply {
                    putString("resourceId", id)
                }
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("ButtonClicked", clickedPayload)
                // On arrête après le 1er clic (équivalent b.py : un clic par tâche)
                targetResourceId = null
            } else {
                val errPayload = Arguments.createMap().apply {
                    putString("message", "Clic impossible (bouton non cliquable)")
                }
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("ButtonDetectError", errPayload)
            }
        } else {
            // En mode détection seule, on arrête aussi après le 1er match
            targetResourceId = null
        }
    }

    /**
     * Tente le clic sur le nœud trouvé, puis remonte les parents
     * (comme le fait uiautomator2 automatiquement).
     */
    private fun performClick(node: AccessibilityNodeInfo): Boolean {
        // 1) clic direct
        if (node.isClickable &&
            node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        ) return true

        // 2) remonter les parents pour trouver un conteneur cliquable
        var parent = node.parent
        while (parent != null) {
            if (parent.isClickable &&
                parent.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            ) return true
            parent = parent.parent
        }

        // 3) fallback : simuler un tap au centre via dispatchGesture
        return dispatchTapAtCenter(node)
    }

    private fun dispatchTapAtCenter(node: AccessibilityNodeInfo): Boolean {
        val bounds = Rect()
        node.getBoundsInScreen(bounds)
        val cx = bounds.centerX().toFloat()
        val cy = bounds.centerY().toFloat()

        val path = android.graphics.Path().apply { moveTo(cx, cy) }
        val gesture = android.accessibilityservice.GestureDescription.Builder()
            .addStroke(
                android.accessibilityservice.GestureDescription.StrokeDescription(
                    path, 0, 50
                )
            )
            .build()

        return dispatchGesture(gesture, null, null)
    }

    override fun onInterrupt() {}
}
