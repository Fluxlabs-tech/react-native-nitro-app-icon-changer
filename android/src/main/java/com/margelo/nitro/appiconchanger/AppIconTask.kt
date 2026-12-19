package com.margelo.nitro.appiconchanger

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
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
 * Recents draws a task with the icon of the activity the task belongs to. The app's task belongs
 * to the app activity ([AppIconLauncherActivity] hands it over), whose icon is the app's own, so
 * Recents would show that under every icon. While an alternate icon is in use, the app activity
 * gives its task that icon instead, with `setTaskDescription`: as it starts, and again after each
 * switch. Under the default icon it leaves Android's own.
 *
 * Android takes the icon only as a picture, and Pixel's Recents draws a picture smaller than an
 * app icon, on a disc of the task's primary colour. So the description's primary colour is the
 * icon's own edge colour, and the disc reads as the icon's background.
 *
 * [AppIconStartup] registers it as the app starts. Finding the icon reads PackageManager, so it
 * runs on a thread of its own, after the activity is created.
 */
internal object AppIconTask : Application.ActivityLifecycleCallbacks {
  private const val TAG = "AppIconChanger"

  private val worker = Executors.newSingleThreadExecutor { Thread(it, "AppIconTask").apply { isDaemon = true } }
  private val main = Handler(Looper.getMainLooper())

  /** The app activities alive, each with the icon its task shows. */
  private val shown = Collections.synchronizedMap(WeakHashMap<Activity, String>())

  /** The app activity's class name; read on [worker] only. */
  private var appActivity: String? = null
  private var appActivityRead = false

  /** The last icon drawn, kept for the next activity: rotating the screen makes a new one. */
  private var drawn: Drawn? = null

  private class Drawn(val name: String, val bitmap: Bitmap, val edge: Int?)

  fun install(application: Application) = application.registerActivityLifecycleCallbacks(this)

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
    val name = activity.componentName.className
    worker.execute {
      if (!appActivityRead) {
        appActivity = AppIconLauncherActivity.appActivity(activity)
        appActivityRead = true
      }
      if (name != appActivity || activity.isDestroyed) return@execute
      shown[activity] = AppIcons.DEFAULT
      describe(activity)
    }
  }

  override fun onActivityDestroyed(activity: Activity) {
    shown.remove(activity)
  }

  /** After a switch: each app activity's task takes the new icon. */
  fun refresh() {
    worker.execute { synchronized(shown) { shown.keys.toList() }.forEach(::describe) }
  }

  /** Runs on [worker]. */
  private fun describe(activity: Activity) {
    val icon =
      try {
        AppIcons.alternateIcon(activity)
      } catch (error: Exception) {
        Log.w(TAG, "Couldn't read the icon in use for Recents", error)
        return
      }
    val name = icon?.first ?: AppIcons.DEFAULT
    if (shown[activity] == name) return
    val picture =
      icon?.let { (iconName, drawable) ->
        drawn?.takeIf { it.name == iconName }
          ?: run {
            val size = activity.getSystemService(ActivityManager::class.java).launcherLargeIconSize
            val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            drawable.setBounds(0, 0, size, size)
            drawable.draw(Canvas(bitmap))
            Drawn(iconName, bitmap, edgeColor(bitmap)).also { drawn = it }
          }
      }
    main.post {
      if (activity.isDestroyed) return@post
      activity.setTaskDescription(description(activity, picture))
      shown[activity] = name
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
