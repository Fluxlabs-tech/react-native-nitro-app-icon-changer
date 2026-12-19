package com.margelo.nitro.appiconchanger

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.core.app.CoreComponentFactory

/**
 * The app's `android:appComponentFactory`: Android asks it for each activity it is about to
 * create. It answers as AndroidX's own factory does, except for the app activity opened under a
 * name that isn't the icon's: [AppIconRelaunch] has when, and why.
 *
 * Android 9 and later. Before that the attribute is ignored, and a task keeps the icon it was
 * opened with.
 */
@RequiresApi(Build.VERSION_CODES.P)
class AppIconComponentFactory : CoreComponentFactory() {
  override fun instantiateApplication(cl: ClassLoader, className: String): Application =
    super.instantiateApplication(cl, className).also { AppIconRelaunch.application = it }

  override fun instantiateActivity(cl: ClassLoader, className: String, intent: Intent?): Activity {
    val entry = intent?.let { AppIconRelaunch.entry(cl, className, it) }
    return if (entry == null) super.instantiateActivity(cl, className, intent) else AppIconRelaunchActivity(entry)
  }
}
