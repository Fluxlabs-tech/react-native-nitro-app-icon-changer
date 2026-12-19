package com.margelo.nitro.appiconchanger

import android.app.Activity
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.util.Log

/**
 * Stands in for the app activity when its task has another icon than the one in use
 * ([AppIconRelaunch]). It opens the same intent through the icon's launcher entry [entry], in a
 * new task, removes its own task, and never draws. It has no manifest entry: Android never starts
 * it by name.
 */
internal class AppIconRelaunchActivity(private val entry: ComponentName) : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // As in AppIconLauncherActivity: the app activity gets the launch intent, and the app's SDKs
    // don't see it here.
    val launch = intent
    intent = Intent()
    // Without the state Android kept: it is the app activity's.
    super.onCreate(null)
    val next = Intent(launch).setComponent(entry)
    // A task of its own, though this one has the same affinity. No animation: one task replaces
    // another, and both show the same splash screen. (An activity can override the animation
    // between activities, not the one between tasks.)
    next.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
    if (launch.flags and Intent.FLAG_ACTIVITY_NO_ANIMATION == 0) {
      // AppIconLauncherActivity takes the flag off again: it isn't the app activity's.
      next.addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION).putExtra(AppIconRelaunch.STILL, true)
    }
    try {
      startActivity(next)
    } catch (error: RuntimeException) {
      Log.e(TAG, "Couldn't open the app through $entry", error)
    }
    finishAndRemoveTask()
  }

  private companion object {
    const val TAG = "AppIconChanger"
  }
}
