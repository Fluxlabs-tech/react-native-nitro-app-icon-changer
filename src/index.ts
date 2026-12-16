import { NitroModules } from 'react-native-nitro-modules'

import type { AppIconChanger } from './specs/AppIconChanger.nitro'

export type { AppIconChanger } from './specs/AppIconChanger.nitro'

/** The name of the app's own icon, the one app.json sets. */
export const DEFAULT_ICON = 'Default'

/** One alternate icon, for the config plugin. A platform it leaves out doesn't get it. */
export type AppIcon = {
  /** As `expo.ios.icon`: a 1024 px PNG for each appearance. */
  ios?: { light: string; dark?: string; tinted?: string }
  /** As `expo.android.adaptiveIcon`. */
  android?: {
    foregroundImage: string
    backgroundImage?: string
    backgroundColor?: string
    monochromeImage?: string
  }
}

/**
 * The config plugin's options: the alternate icons, keyed by the name
 * `setIcon` takes. A name is PascalCase letters and digits, and not "Default".
 */
export type AppIconsPluginProps = { icons: Record<string, AppIcon> }

let hybrid: AppIconChanger | null | undefined

/** The native side, or null in a build without it, such as Expo Go. */
function getHybrid(): AppIconChanger | null {
  if (hybrid === undefined) {
    try {
      hybrid = NitroModules.createHybridObject<AppIconChanger>('AppIconChanger')
    } catch (error) {
      console.warn(
        `@fluxlabs/react-native-nitro-app-icon-changer isn't in this build, so the icon can't change. ` +
          `Rebuild the app after installing it. (${String(error)})`
      )
      hybrid = null
    }
  }
  return hybrid
}

/**
 * The icons this build has: "Default" first, then the others in alphabetical
 * order. Empty where the icon can't change: a build without alternate icons, or
 * an iPhone-only app running on an iPad.
 */
export function getIcons(): Promise<string[]> {
  return getHybrid()?.getIcons() ?? Promise.resolve([])
}

/** The icon in use: "Default" unless an alternate icon is set. */
export function getIcon(): Promise<string> {
  return getHybrid()?.getIcon() ?? Promise.resolve(DEFAULT_ICON)
}

/**
 * Switches the launcher icon. Resolves true once it has changed, and false when
 * there is nothing to change: the build has no such icon, it is in use already,
 * or the phone can't change icons. Rejects when the system refuses.
 *
 * iOS shows its own alert ("You have changed the icon for …") and resolves when
 * the user dismisses it. Android closes the app: Android ends the app's task when
 * the entry it was opened from is switched off, so this closes it at once, and
 * the app opens again from the new icon. Tell the user before calling it.
 */
export function setIcon(name: string): Promise<boolean> {
  return getHybrid()?.setIcon(name) ?? Promise.resolve(false)
}
