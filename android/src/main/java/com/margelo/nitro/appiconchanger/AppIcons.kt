package com.margelo.nitro.appiconchanger

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.os.Build

/**
 * The app's launcher entries. MainActivity is the default icon's entry. Each alternate icon
 * has an `<activity-alias>` of MainActivity, off in the manifest, which the config plugin
 * writes with copies of all of MainActivity's intent filters and a meta-data entry naming
 * the icon.
 *
 * One entry is on at a time: MainActivity, or the alias of the icon in use. MainActivity
 * keeps its launcher filter, so the launcher entry of a phone that never changes the icon
 * stays the same through updates, and a launcher never has to move its home-screen icon.
 * Going back to the default icon puts every entry back to its manifest state, as on a
 * fresh install.
 */
internal object AppIcons {
  const val DEFAULT = "Default"

  /** The meta-data on each icon's alias. Its value is the icon's name. */
  private const val ICON_META_DATA = "react-native-nitro-app-icon-changer.icon"

  private class Entry(val component: ComponentName, val enabledInManifest: Boolean) {
    /** The state that turns it on, or off: the manifest's own where it agrees. */
    val on
      get() = if (enabledInManifest) PackageManager.COMPONENT_ENABLED_STATE_DEFAULT else PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    val off
      get() = if (enabledInManifest) PackageManager.COMPONENT_ENABLED_STATE_DISABLED else PackageManager.COMPONENT_ENABLED_STATE_DEFAULT

    fun isOn(state: Int) =
      when (state) {
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
        PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> enabledInManifest
        else -> false
      }

    fun isOn(packageManager: PackageManager) = isOn(packageManager.getComponentEnabledSetting(component))
  }

  private class Icon(val name: String, val entry: Entry)

  private class Entries(val main: Entry, val icons: List<Icon>)

  /** The manifest doesn't change while the app runs: an update restarts it. */
  @Volatile private var cached: Entries? = null

  /** MainActivity and the icons' aliases, or null when the build has no alternate icons. */
  private fun entries(context: Context): Entries? {
    cached?.let { return it }
    val packageName = context.packageName
    val activities = packageInfo(context).activities.orEmpty()
    val aliases = activities.filter { it.targetActivity != null && it.iconName != null }
    val target = aliases.firstOrNull()?.targetActivity ?: return null
    val main = activities.firstOrNull { it.name == target && it.targetActivity == null } ?: return null
    val icons =
      aliases
        .filter { it.targetActivity == target }
        .map { Icon(it.iconName!!, Entry(ComponentName(packageName, it.name), it.enabled)) }
        .sortedBy { it.name }
    return Entries(Entry(ComponentName(packageName, main.name), main.enabled), icons).also { cached = it }
  }

  private val ActivityInfo.iconName: String?
    get() = metaData?.getString(ICON_META_DATA)

  /** "Default" first, then the alternate icons. Empty when the build has none. */
  fun names(context: Context): List<String> {
    val entries = entries(context) ?: return emptyList()
    return listOf(DEFAULT) + entries.icons.map { it.name }
  }

  /** The icon in use. */
  fun current(context: Context): String {
    val entries = entries(context) ?: return DEFAULT
    val packageManager = context.packageManager
    return entries.icons.firstOrNull { it.entry.isOn(packageManager) }?.name ?: DEFAULT
  }

  /**
   * Switches to the icon [name]. False when there is nothing to change: the build has no
   * such icon, or it is in use. The entry being turned on goes first, so the app never
   * goes without a launcher entry.
   */
  fun set(context: Context, name: String): Boolean {
    val entries = entries(context) ?: return false
    val states =
      if (name == DEFAULT) {
        listOf(entries.main to entries.main.on) + entries.icons.map { it.entry to it.entry.off }
      } else {
        val icon = entries.icons.firstOrNull { it.name == name } ?: return false
        listOf(icon.entry to icon.entry.on, entries.main to entries.main.off) +
          entries.icons.filter { it !== icon }.map { it.entry to it.entry.off }
      }
    val packageManager = context.packageManager
    // Nothing shows unless an entry goes on or off.
    if (states.all { (entry, state) -> entry.isOn(packageManager) == entry.isOn(state) }) return false
    apply(packageManager, states)
    return true
  }

  /**
   * Turns MainActivity back on when no launcher entry is on, as after an update that
   * dropped the alias of the icon in use. True when it did.
   */
  fun repair(context: Context): Boolean {
    val packageManager = context.packageManager
    val launcher =
      Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(context.packageName)
    if (queryActivities(packageManager, launcher, 0).isNotEmpty()) return false
    val main =
      queryActivities(packageManager, launcher, PackageManager.MATCH_DISABLED_COMPONENTS)
        .map { it.activityInfo }
        .firstOrNull { it.targetActivity == null } ?: return false
    val entry = Entry(ComponentName(main.packageName, main.name), main.enabled)
    apply(packageManager, listOf(entry to entry.on))
    return true
  }

  /** DONT_KILL_APP: without it the system kills the app as the change lands. */
  private fun apply(packageManager: PackageManager, states: List<Pair<Entry, Int>>) {
    val flags = PackageManager.DONT_KILL_APP
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      // All at once, in one change.
      packageManager.setComponentEnabledSettings(
        states.map { (entry, state) -> PackageManager.ComponentEnabledSetting(entry.component, state, flags) }
      )
    } else {
      for ((entry, state) in states) packageManager.setComponentEnabledSetting(entry.component, state, flags)
    }
  }

  private fun packageInfo(context: Context): PackageInfo {
    val flags =
      PackageManager.GET_ACTIVITIES or PackageManager.GET_META_DATA or PackageManager.MATCH_DISABLED_COMPONENTS
    val packageManager = context.packageManager
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      packageManager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
    } else {
      @Suppress("DEPRECATION")
      packageManager.getPackageInfo(context.packageName, flags)
    }
  }

  private fun queryActivities(packageManager: PackageManager, intent: Intent, flags: Int): List<ResolveInfo> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      packageManager.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(flags.toLong()))
    } else {
      @Suppress("DEPRECATION")
      packageManager.queryIntentActivities(intent, flags)
    }
}
