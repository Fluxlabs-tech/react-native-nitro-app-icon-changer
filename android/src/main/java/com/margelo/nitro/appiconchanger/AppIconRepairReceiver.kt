package com.margelo.nitro.appiconchanger

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Runs after each update of the app. Android keeps which launcher entries are on through
 * updates, so an update that drops the alias of the icon in use would leave the app with
 * no launcher entry: its icon gone, or opening App info, and its links unanswered. Then
 * this turns MainActivity back on, and the app has its default icon again.
 */
class AppIconRepairReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    try {
      if (AppIcons.repair(context)) {
        Log.w(TAG, "The update left no launcher entry on, so MainActivity is back on")
      }
    } catch (error: Exception) {
      Log.e(TAG, "Couldn't check the launcher entries after the update", error)
    }
  }

  private companion object {
    const val TAG = "AppIconChanger"
  }
}
