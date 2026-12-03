// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.glass

import android.graphics.Outline
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.PixelUtil
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.util.ReactFindViewUtil
import eightbitlab.com.blurview.BlurView
import eightbitlab.com.blurview.RenderEffectBlur
import eightbitlab.com.blurview.RenderScriptBlur

// Glas-Leiste (27.10., User: „Liquid Glass“ für die Navigation): weichgezeichnetes Bild von dem, was darunter liegt.
// Weichgezeichnet wird nur der Bereich mit den Seiten (nativeID „thx-screens“), nicht die Leiste selbst –
// sonst würden die eigenen Symbole verschmiert durchscheinen. Farbe/Rand/Lichtkante macht JavaScript darüber.
class GlassViewManager : SimpleViewManager<BlurView>() {
  override fun getName() = "ThxGlassView"

  override fun createViewInstance(ctx: ThemedReactContext): BlurView {
    val v = BlurView(ctx)
    v.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) {
        view.post { setup(v, ctx) }
      }

      override fun onViewDetachedFromWindow(view: View) {}
    })
    return v
  }

  private fun setup(v: BlurView, ctx: ThemedReactContext) {
    val activity = ctx.currentActivity ?: return
    val content = activity.window.decorView.findViewById<ViewGroup>(android.R.id.content) ?: return
    val target = (ReactFindViewUtil.findView(content, "thx-screens") as? ViewGroup) ?: return
    val algo = if (Build.VERSION.SDK_INT >= 31) RenderEffectBlur() else RenderScriptBlur(ctx)
    v.setupWith(target, algo).setFrameClearDrawable(activity.window.decorView.background).setBlurRadius(18f)
  }

  @ReactProp(name = "radius")
  fun setRadius(v: BlurView, r: Float) {
    val px = PixelUtil.toPixelFromDIP(r)
    v.outlineProvider = object : ViewOutlineProvider() {
      override fun getOutline(view: View, outline: Outline) {
        outline.setRoundRect(0, 0, view.width, view.height, px)
      }
    }
    v.clipToOutline = true
  }

  @ReactProp(name = "dark")
  fun setDark(v: BlurView, dark: Boolean) {
    // Tönung kommt aus JavaScript (gleich auf beiden Systemen)
  }
}

class GlassPackage : ReactPackage {
  override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> = emptyList()

  override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> = listOf(GlassViewManager())
}
