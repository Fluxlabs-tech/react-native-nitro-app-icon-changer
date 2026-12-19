package com.margelo.nitro.appiconchanger

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import java.util.Collections
import java.util.WeakHashMap
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/**
 * Recents draws a task with the icon of the component the task was opened as.
 * [AppIconLauncherActivity] opens the app activity by the name that carries the icon in use, so a
 * task opened from the launcher has that icon by itself, and Recents draws it as it draws any
 * app's.
 *
 * A task keeps the component it was opened as. So its icon is not the one in use after the icon
 * changes while the app is open, or when something other than the launcher opened the task (a
 * link, a notification): that goes to the app activity under its own name, which has the app's
 * own icon. For as long as that lasts, the app activity gives its task a picture of the icon in
 * use, with `setTaskDescription`: as it starts, and again after each switch.
 *
 * Android takes that only as a picture, and Pixel's Recents draws a picture smaller than an app
 * icon, on a disc of the task's primary colour. So the description's primary colour is the
 * icon's own edge colour, and the disc reads as the icon's background.
 *
 * [AppIconStartup] registers it as the app starts. Finding the icons reads PackageManager, so it
 * runs on a thread of its own, after the activity is created.
 */
internal object AppIconTask : Application.ActivityLifecycleCallbacks {
  private const val TAG = "AppIconChanger"

  /** In [shown]: the task has no picture, and Recents draws the task's own icon. */
  private const val NONE = ""

  private val worker = Executors.newSingleThreadExecutor { Thread(it, "AppIconTask").apply { isDaemon = true } }
  private val main = Handler(Looper.getMainLooper())

  /** The app activities alive, each with the icon its task has a picture of, or [NONE]. */
  private val shown = Collections.synchronizedMap(WeakHashMap<Activity, String>())

  /** The app activity's class name; read on [worker] only. */
  private var appActivity: String? = null
  private var appActivityRead = false

  /** The last icon drawn, kept for the next activity: rotating the screen makes a new one. */
  private var drawn: Drawn? = null

  private class Drawn(val name: String, val bitmap: Bitmap, val edge: Int?)

  fun install(application: Application) = application.registerActivityLifecycleCallbacks(this)

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
    // Its class, not its component, which under an alternate icon is that icon's alias.
    val name = activity.javaClass.name
    worker.execute {
      if (!appActivityRead) {
        appActivity = AppIconLauncherActivity.appActivity(activity)
        appActivityRead = true
      }
      if (name != appActivity || activity.isDestroyed) return@execute
      shown[activity] = NONE
      describe(activity)
    }
  }

  override fun onActivityDestroyed(activity: Activity) {
    shown.remove(activity)
  }

  /** After a switch: each app activity's task shows the new icon. */
  fun refresh() {
    worker.execute { synchronized(shown) { shown.keys.toList() }.forEach(::describe) }
  }

  /** Runs on [worker]. */
  private fun describe(activity: Activity) {
    val icon =
      try {
        val inUse = AppIcons.inUse(activity)
        val own = if (inUse == null) null else ownIcon(activity)
        // A task that can't be read is taken to have the app's own icon, the default one.
        inUse?.takeUnless { if (own == null) it.name == AppIcons.DEFAULT else it.info.iconResource == own }
      } catch (error: Exception) {
        Log.w(TAG, "Couldn't read the icon in use for Recents", error)
        return
      }
    val name = icon?.name ?: NONE
    if (shown[activity] == name) return
    val picture = if (icon == null) null else drawn?.takeIf { it.name == name } ?: draw(activity, icon)
    main.post {
      if (activity.isDestroyed) return@post
      activity.setTaskDescription(description(activity, picture))
      shown[activity] = name
    }
  }

  /** The icon as the launcher draws it: round where the phone's icons are. */
  private fun draw(activity: Activity, icon: AppIcons.Icon): Drawn {
    val size = activity.getSystemService(ActivityManager::class.java).launcherLargeIconSize
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val drawable = icon.info.loadIcon(activity.packageManager)
    drawable.setBounds(0, 0, size, size)
    drawable.draw(Canvas(bitmap))
    return Drawn(icon.name, bitmap, edgeColor(bitmap)).also { drawn = it }
  }

  /**
   * The icon Recents draws for this activity's task by itself: that of the component the task was
   * opened as. Null when the task can't be read.
   */
  private fun ownIcon(activity: Activity): Int? {
    val tasks = activity.getSystemService(ActivityManager::class.java).appTasks.mapNotNull { it.taskInfo }
    val task =
      tasks.firstOrNull {
        val id =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            it.taskId
          } else {
            @Suppress("DEPRECATION")
            it.persistentId
          }
        id == activity.taskId
      }
    val component = task?.baseIntent?.component ?: return null
    val packageManager = activity.packageManager
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        packageManager.getActivityInfo(component, PackageManager.ComponentInfoFlags.of(0))
      } else {
        @Suppress("DEPRECATION")
        packageManager.getActivityInfo(component, 0)
      }.iconResource
    } catch (error: PackageManager.NameNotFoundException) {
      null
    }
  }

  /**
   * The icon only: no label, so Recents keeps the app's. Without an icon, the primary colour is
   * the theme's, as in the activity's own description, which this one replaces.
   */
  @Suppress("DEPRECATION") // Its Builder takes an icon only as a resource, which Recents doesn't draw.
  private fun description(activity: Activity, icon: Drawn?): ActivityManager.TaskDescription {
    val attributes = activity.theme.obtainStyledAttributes(intArrayOf(android.R.attr.colorPrimary))
    val theme = attributes.getColor(0, 0).takeIf { Color.alpha(it) == 0xFF } ?: 0
    attributes.recycle()
    return ActivityManager.TaskDescription(null, icon?.bitmap, icon?.edge ?: theme)
  }

  /**
   * The colour just inside the icon's edge: the median of points on a ring, which misses the
   * corners of any icon shape. Null when most of them aren't opaque (an icon that isn't a shape).
   */
  private fun edgeColor(bitmap: Bitmap): Int? {
    val size = bitmap.width
    val points =
      (0 until 48).mapNotNull { step ->
        val angle = 2 * PI * step / 48
        val x = (size / 2 + size * 0.42 * cos(angle)).toInt().coerceIn(0, size - 1)
        val y = (size / 2 + size * 0.42 * sin(angle)).toInt().coerceIn(0, size - 1)
        bitmap.getPixel(x, y).takeIf { Color.alpha(it) == 0xFF }
      }
    if (points.size < 36) return null
    val median = { channel: (Int) -> Int -> points.map(channel).sorted()[points.size / 2] }
    return Color.rgb(median(Color::red), median(Color::green), median(Color::blue))
  }

  override fun onActivityStarted(activity: Activity) {}

  override fun onActivityResumed(activity: Activity) {}

  override fun onActivityPaused(activity: Activity) {}

  override fun onActivityStopped(activity: Activity) {}

  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
}
