import type { HybridObject } from 'react-native-nitro-modules'

/**
 * The app's launcher icon. "Default" is the app's own icon, the one app.json
 * sets; the others are the names given to the config plugin.
 */
export interface AppIconChanger
  extends HybridObject<{ ios: 'swift'; android: 'kotlin' }> {
  /**
   * The icons this build has: "Default" first, then the others in
   * alphabetical order. Empty where the icon can't change: a build without
   * alternate icons, or an iPhone-only app running on an iPad.
   */
  getIcons(): Promise<string[]>

  /** The icon in use: "Default" unless an alternate icon is set. */
  getIcon(): Promise<string>

  /**
   * Switches the launcher icon. Resolves true once it has changed, and false
   * when there is nothing to change: the build has no such icon, it is in use
   * already, or the phone can't change icons. Rejects when the system refuses.
   *
   * iOS shows its own alert ("You have changed the icon for …") and resolves
   * when the user dismisses it. Android shows nothing, and the app stays open.
   */
  setIcon(name: string): Promise<boolean>
}
