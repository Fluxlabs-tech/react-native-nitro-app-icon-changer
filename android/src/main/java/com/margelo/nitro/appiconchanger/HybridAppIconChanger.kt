package com.margelo.nitro.appiconchanger

import android.content.Context
import androidx.annotation.Keep
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.NitroModules
import com.margelo.nitro.core.Promise

/** The launcher icon. [AppIcons] has how the launcher entries work. */
@DoNotStrip
@Keep
class HybridAppIconChanger : HybridAppIconChangerSpec() {
  private val context: Context
    get() = NitroModules.applicationContext ?: throw IllegalStateException("React Native's context isn't ready")

  override fun getIcons(): Promise<Array<String>> = promise { AppIcons.names(context).toTypedArray() }

  override fun getIcon(): Promise<String> = promise { AppIcons.current(context) }

  /** The app stays open: [AppIcons.apply] has why. Recents follows at the next start: [AppIconRelaunch]. */
  override fun setIcon(name: String): Promise<Boolean> =
    promise { AppIcons.set(context, name).also { changed -> if (changed) AppIconRelaunch.changed() } }

  /** PackageManager answers at once, so this runs on the JS thread and settles right away. */
  private fun <T> promise(run: () -> T): Promise<T> =
    try {
      Promise.resolved(run())
    } catch (error: Throwable) {
      Promise.rejected(error)
    }
}
