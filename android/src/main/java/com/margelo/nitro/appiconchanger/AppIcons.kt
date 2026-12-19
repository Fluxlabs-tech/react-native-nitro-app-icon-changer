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
 * The app's launcher entries: one `<activity-alias>` per icon, each with the launcher's intent
 * filter and a meta-data entry naming its icon. All target [AppIconLauncherActivity]. The
 * default icon's is `.MainActivity`, on in the manifest; it keeps the name the app's launcher
 * entry had before, so an update doesn't move a home-screen icon. Each alternate icon's,
 * `.MainActivity<Name>`, is off in the manifest. The app's own activity has a component name of
 * its own, keeps the other intent filters (deep links, App Links, share targets), and is never
 * turned off; nor are the names it has for each alternate icon (`.AppActivity<Name>`), which
 * aren't launcher entries.
 *
 * One entry is on at a time. Going back to the default icon puts every entry back to its
 * manifest state, as on a fresh install.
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

  /** [main] is the default icon's entry, [icons] the alternates'. */
  private class Entries(val main: Entry, val icons: List<Icon>)

  /** The manifest doesn't change while the app runs: an update restarts it. */
  @Volatile private var cached: Entries? = null

  /** The icons' entries, or null when the build has no alternate icons. */
  private fun entries(context: Context): Entries? {
    cached?.let { return it }
    val packageName = context.packageName
    val aliases =
      packageInfo(context).activities.orEmpty().filter { it.targetActivity != null && it.iconName != null }
    val entry = { alias: ActivityInfo -> Entry(ComponentName(packageName, alias.name), alias.enabled) }
    val main = aliases.firstOrNull { it.iconName == DEFAULT } ?: return null
    val icons =
      aliases
        .filter { it.iconName != DEFAULT }
        .map { Icon(it.iconName!!, entry(it)) }
        .sortedBy { it.name }
    if (icons.isEmpty()) return null
    return Entries(entry(main), icons).also { cached = it }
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
   * Turns the default icon's entry back on when no launcher entry is on, as after an update
   * that dropped the alias of the icon in use. True when it did.
   */
  fun repair(context: Context): Boolean {
    val packageManager = context.packageManager
    val launcher =
      Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(context.packageName)
    if (queryActivities(packageManager, launcher, 0).isNotEmpty()) return false
    val main = entries(context)?.main ?: return false
    apply(packageManager, listOf(main to main.on))
    return true
  }

  /**
   * The launcher entry that is on, with its meta-data: null when none is. Its `activity`
   * meta-data names what [AppIconLauncherActivity] opens through it.
   */
  fun launcherEntry(context: Context): ActivityInfo? {
    val launcher =
      Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setPackage(context.packageName)
    return queryActivities(context.packageManager, launcher, PackageManager.GET_META_DATA).firstOrNull()?.activityInfo
  }

  /**
   * DONT_KILL_APP: without it the system kills the app as the change lands. The app stays open
   * too: the only entry ever turned off explicitly (DISABLED) is the default icon's, and the
   * system then ends only the activities and tasks of that component, which none are
   * ([AppIconLauncherActivity]). An alternate's entry goes off by going back to its manifest
   * state, which the system doesn't treat as turning it off.
   */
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
