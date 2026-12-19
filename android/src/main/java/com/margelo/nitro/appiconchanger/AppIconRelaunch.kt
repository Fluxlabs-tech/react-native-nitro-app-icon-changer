package com.margelo.nitro.appiconchanger

import android.app.Application
import android.content.ComponentName
import android.content.Intent
import android.util.Log
import java.util.UUID

/**
 * Recents draws a task with the icon of the component the task was opened as, and a task keeps
 * that component for life. [AppIconLauncherActivity] opens the app activity by the name that
 * carries the icon in use, so a task opened from the launcher has that icon. Two kinds of task
 * don't:
 * - one that a link, or a notification with a link, opened: those go to the app activity under
 *   its own name, which has the app's own icon;
 * - one opened before the icon changed.
 *
 * So when Android is about to create the app activity under a name that isn't the icon's,
 * [AppIconComponentFactory] creates [AppIconRelaunchActivity] in its place. That opens the same
 * intent again through the icon's launcher entry, in a new task, and removes the old task. The
 * app's own activity is never created for the old task, so the app starts once.
 *
 * It happens only as the app activity is created: when the app starts, or comes back after
 * Android stopped it. An activity that is alive stays in its task. So after the icon changes
 * while the app is open, Recents keeps the previous icon until the app is next started.
 */
internal object AppIconRelaunch {
  private const val TAG = "AppIconChanger"

  /** On the intent [AppIconLauncherActivity] opens the app activity with: [stamp]. */
  const val OPENED = "react-native-nitro-app-icon-changer.opened"

  /** On the intent [AppIconRelaunchActivity] opens the launcher entry with, when it added "no animation". */
  const val STILL = "react-native-nitro-app-icon-changer.still"

  /**
   * A share gives the activity it starts access to its files, and that access ends with the
   * activity. So an intent with these is left where it is.
   */
  private const val GRANTS = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION

  /** The app, from [AppIconComponentFactory] as Android creates it. */
  @Volatile var application: Application? = null

  /**
   * Marks an app activity [AppIconLauncherActivity] opened in this process, under the icon in use
   * now: it is in the right task, with nothing to look up. New after each switch.
   */
  @Volatile var stamp: String = UUID.randomUUID().toString()
    private set

  /** After a switch: what was opened before it is no longer under the icon in use. */
  fun changed() {
    stamp = UUID.randomUUID().toString()
  }

  /** The app activity's class name, or "" when the manifest names none. Read once. */
  private var appActivity: String? = null

  /**
   * The launcher entry to open [intent] through, in place of creating [className] for it. Null
   * for every activity that is created as asked. Runs on the main thread as an activity starts.
   */
  fun entry(loader: ClassLoader, className: String, intent: Intent): ComponentName? {
    if (className == AppIconLauncherActivity::class.java.name) return null
    val context = application ?: return null
    try {
      val app = appActivity ?: (AppIconLauncherActivity.appActivity(context) ?: "").also { appActivity = it }
      if (className != app) return null
      val component = intent.component ?: return null
      if (intent.flags and GRANTS != 0) return null
      // Android gives the extras the app's class loader only after it has the activity.
      intent.setExtrasClassLoader(loader)
      if (intent.getStringExtra(OPENED) == stamp) return null
      val entry = AppIcons.launcherEntry(context) ?: return null
      if (entry.targetActivity != AppIconLauncherActivity::class.java.name) return null
      val opens = entry.metaData?.getString(AppIconLauncherActivity.META_DATA) ?: app
      return if (opens == component.className) null else ComponentName(context.packageName, entry.name)
    } catch (error: Exception) {
      Log.w(TAG, "Couldn't check which icon $className was opened under", error)
      return null
    }
  }
}
