package com.margelo.nitro.appiconchanger

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.util.Log

/**
 * What every launcher entry opens: each icon's `<activity-alias>` targets this activity, not the
 * app's own. It opens the app's activity in the same task with the same intent, and finishes
 * without drawing.
 *
 * The manifest gives it `android:relinquishTaskIdentity`, so the task it starts becomes the app
 * activity's task, not the entry's. Android ends a task when the component it was opened from is
 * turned off. A task opened from an icon is no longer the entry's task, so switching icons leaves
 * the app open.
 */
class AppIconLauncherActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val target = appActivity()
    if (target == null) {
      Log.e(TAG, "The manifest names no app activity for $META_DATA; run prebuild again")
    } else {
      val next = Intent(intent).setComponent(ComponentName(packageName, target))
      // Into this task: the app activity takes it over.
      next.flags = next.flags and TASK_FLAGS.inv()
      startActivity(next)
    }
    finish()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
    } else {
      @Suppress("DEPRECATION")
      overridePendingTransition(0, 0)
    }
  }

  /** The app activity's class, from this activity's own meta-data (an alias's would be the icon's). */
  private fun appActivity(): String? {
    val self = ComponentName(packageName, AppIconLauncherActivity::class.java.name)
    val info =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        packageManager.getActivityInfo(self, PackageManager.ComponentInfoFlags.of(PackageManager.GET_META_DATA.toLong()))
      } else {
        @Suppress("DEPRECATION")
        packageManager.getActivityInfo(self, PackageManager.GET_META_DATA)
      }
    return info.metaData?.getString(META_DATA)
  }

  private companion object {
    const val TAG = "AppIconChanger"

    /** On this activity: the full class name of the app activity it opens. */
    const val META_DATA = "react-native-nitro-app-icon-changer.activity"

    const val TASK_FLAGS =
      Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or
        Intent.FLAG_ACTIVITY_MULTIPLE_TASK or Intent.FLAG_ACTIVITY_NEW_DOCUMENT
  }
}
