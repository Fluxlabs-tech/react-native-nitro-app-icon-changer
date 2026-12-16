package com.margelo.nitro.appiconchanger

import android.content.Context
import android.os.Handler
import android.os.Looper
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

  override fun setIcon(name: String): Promise<Boolean> =
    promise {
      val changed = AppIcons.set(context, name)
      if (changed) {
        // The system ends the app's task once the entry it was opened from is off, about a
        // second later, when it handles the change. Closing it now keeps that from looking
        // like a crash, and takes the task out of Recents.
        Handler(Looper.getMainLooper()).post {
          NitroModules.applicationContext?.currentActivity?.finishAndRemoveTask()
        }
      }
      changed
    }

  /** PackageManager answers at once, so this runs on the JS thread and settles right away. */
  private fun <T> promise(run: () -> T): Promise<T> =
    try {
      Promise.resolved(run())
    } catch (error: Throwable) {
      Promise.rejected(error)
    }
}
