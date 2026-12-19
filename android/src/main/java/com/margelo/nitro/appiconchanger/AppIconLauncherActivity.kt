package com.margelo.nitro.appiconchanger

import android.app.Activity
import android.content.ComponentName
import android.content.Context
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
 *
 * Under an alternate icon it opens the app activity by the name that carries that icon
 * (`.AppActivity<Name>`, an alias nothing turns off). Recents draws a task with the icon of the
 * component the task was opened as, so it draws the icon in use, as it draws any app's.
 * [AppIconRelaunch] sends the app's other ways in through here too.
 */
class AppIconLauncherActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // The app activity gets the launch intent. Nothing here keeps it, so the app's SDKs, which
    // watch every activity that is created, act on it once: there.
    val launch = intent
    intent = Intent()
    super.onCreate(savedInstanceState)
    val target = named(this, componentName) ?: appActivity(this)
    if (target == null) {
      Log.e(TAG, "The manifest names no app activity for $META_DATA; run prebuild again")
    } else {
      val next = Intent(launch).setComponent(ComponentName(packageName, target))
      // Into this task: the app activity takes it over.
      next.flags = next.flags and TASK_FLAGS.inv()
      try {
        if (next.getBooleanExtra(AppIconRelaunch.STILL, false)) {
          next.removeExtra(AppIconRelaunch.STILL)
          next.flags = next.flags and Intent.FLAG_ACTIVITY_NO_ANIMATION.inv()
        }
        next.putExtra(AppIconRelaunch.OPENED, AppIconRelaunch.stamp)
      } catch (error: RuntimeException) {
        // Extras this app can't read. Unmarked, the app activity is checked like any other.
        Log.w(TAG, "Couldn't mark the launch intent", error)
      }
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

  internal companion object {
    private const val TAG = "AppIconChanger"

    /**
     * The full class name of the activity to open. On an icon's entry: the app activity's name
     * under that icon. On this activity: the app activity's own.
     */
    const val META_DATA = "react-native-nitro-app-icon-changer.activity"

    /**
     * The app activity's class, from this activity's own meta-data. Null when the manifest has
     * no launcher activity.
     */
    fun appActivity(context: Context): String? =
      named(context, ComponentName(context.packageName, AppIconLauncherActivity::class.java.name))

    /** What [component]'s meta-data names: null when it names nothing, or isn't in the manifest. */
    private fun named(context: Context, component: ComponentName): String? {
      val packageManager = context.packageManager
      val info =
        try {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            packageManager.getActivityInfo(component, PackageManager.ComponentInfoFlags.of(PackageManager.GET_META_DATA.toLong()))
          } else {
            @Suppress("DEPRECATION")
            packageManager.getActivityInfo(component, PackageManager.GET_META_DATA)
          }
        } catch (error: PackageManager.NameNotFoundException) {
          return null
        }
      return info.metaData?.getString(META_DATA)
    }

    private const val TASK_FLAGS =
      Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or
        Intent.FLAG_ACTIVITY_MULTIPLE_TASK or Intent.FLAG_ACTIVITY_NEW_DOCUMENT
  }
}
