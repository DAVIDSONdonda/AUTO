package com.onlyfaucet.solver

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule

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

    override fun onInterrupt() {}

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

        if (autoClickEnabled) {
            val clicked = performClick(node)
            if (clicked) {
                val clickedPayload = Arguments.createMap().apply {
                    putString("resourceId", id)
                }
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("ButtonClicked", clickedPayload)
                targetResourceId = null
            } else {
                val errPayload = Arguments.createMap().apply {
                    putString("message", "Clic impossible (bouton non cliquable)")
                }
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit("ButtonDetectError", errPayload)
            }
        } else {
            targetResourceId = null
        }
    }

    private fun performClick(node: AccessibilityNodeInfo): Boolean {
        // 1) clic direct
        if (node.isClickable && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            return true
        }
        // 2) remonter les parents pour trouver un conteneur cliquable
        var parent = node.parent
        while (parent != null) {
            if (parent.isClickable &&
                parent.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            ) {
                return true
            }
            parent = parent.parent
        }
        // 3) fallback : tap simulé au centre
        return dispatchTapAtCenter(node)
    }

    private fun dispatchTapAtCenter(node: AccessibilityNodeInfo): Boolean {
        val bounds = Rect()
        node.getBoundsInScreen(bounds)
        val cx = bounds.centerX().toFloat()
        val cy = bounds.centerY().toFloat()

        val path = Path().apply { moveTo(cx, cy) }
        val gesture = GestureDescription.Builder()
            .addStroke(
                GestureDescription.StrokeDescription(path, 0, 50)
            )
            .build()

        return dispatchGesture(gesture, null, null)
    }
}