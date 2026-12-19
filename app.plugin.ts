/**
 * Expo config plugin: builds the alternate app icons that the module switches to.
 *
 *   ["@fluxlabs/react-native-nitro-app-icon-changer", {
 *     icons: {
 *       Gold: {
 *         ios: { light: "./assets/icons/gold.png", dark: "…", tinted: "…" },
 *         android: { foregroundImage: "…", backgroundColor: "#1A1A1A", monochromeImage: "…" },
 *       },
 *     },
 *   }]
 *
 * Each key names an icon: PascalCase letters and digits, and not "Default", which is the
 * app's own icon. `ios` takes what `expo.ios.icon` takes and `android` what
 * `expo.android.adaptiveIcon` takes; a platform an icon leaves out doesn't get it.
 *
 * iOS: an `<Name>.appiconset` beside AppIcon, named in the app target's
 * ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES. actool then writes CFBundleAlternateIcons
 * into the built Info.plist, where the module reads them.
 *
 * Android: each icon is a launcher entry, an `<activity-alias>` with MainActivity's launcher
 * intent filter that targets the module's AppIconLauncherActivity. The default icon's is
 * `.MainActivity`, the name the app's launcher entry already had, so an update moves no
 * home-screen icon; each other icon's is `.MainActivity<Name>`, off in the manifest. The app's
 * activity becomes `.AppActivity`, a subclass of MainActivity written here, with every other
 * intent filter (deep links, App Links, share targets); nothing turns it off, so switching
 * icons leaves the app open. Each other icon also gives it a second name, `.AppActivity<Name>`,
 * an alias with that icon and no intent filter, always on: the launcher activity opens the app
 * by it while that icon is in use, so Recents draws that icon for the app's task. The
 * `<application>` gets the module's `android:appComponentFactory`, which sends a start that
 * doesn't come from the launcher (a link, a task opened under another icon) through the launcher
 * activity too. This runs as a finalized mod, after every other plugin's changes,
 * so the plugin's place in the plugin list doesn't matter. At the start of the next prebuild a
 * dangerous mod puts `.MainActivity` back as it was, for the other plugins.
 *
 * Never drop a shipped icon, or this plugin. Android keeps which entries a phone has on
 * through app updates, so a build without the alias a phone uses would leave it no launcher
 * entry (the module's update receiver then turns the default icon back on). Retire an icon by
 * giving its name other artwork.
 *
 * Expo compiles this file when an app prebuilds (Expo SDK 56 and later), so it isn't built
 * here. Keep the plugin in this one file: Expo compiles only this file, and Node won't run
 * a TypeScript file this one imports from node_modules. tsconfig.plugin.json checks it.
 */
import fs from 'node:fs'
import path from 'node:path'

import {
  AndroidConfig,
  IOSConfig,
  WarningAggregator,
  withDangerousMod,
  withFinalizedMod,
  withXcodeProject,
  type ConfigPlugin,
} from '@expo/config-plugins'

import type { AppIcon, AppIconsPluginProps } from './src'

type IosIcon = NonNullable<AppIcon['ios']>
type AndroidIcon = NonNullable<AppIcon['android']>

/** The meta-data that marks an icon's launcher entry; the module finds the icons by it. */
const ICON_META_DATA = 'react-native-nitro-app-icon-changer.icon'

/**
 * The full class name of the activity the launcher activity opens. On the launcher activity:
 * the app's activity. On an icon's launcher entry: the app's activity under that icon's name.
 */
const ACTIVITY_META_DATA = 'react-native-nitro-app-icon-changer.activity'

/** The meta-data that marks the app activity's name under an icon; its value is the icon's. */
const TASK_META_DATA = 'react-native-nitro-app-icon-changer.task'

/** What every icon's entry opens (android/…/AppIconLauncherActivity.kt). */
const LAUNCHER_ACTIVITY = 'com.margelo.nitro.appiconchanger.AppIconLauncherActivity'

/** The app's activity: MainActivity's subclass, under a component name nothing turns off. */
const APP_ACTIVITY = 'AppActivity'

/** Creates the app's activities (android/…/AppIconComponentFactory.kt). It extends AndroidX's. */
const COMPONENT_FACTORY = 'com.margelo.nitro.appiconchanger.AppIconComponentFactory'

const withAppIcons: ConfigPlugin<AppIconsPluginProps | void> = (config, props) => {
  const icons: Record<string, AppIcon> = (props && props.icons) || {}
  for (const [name, icon] of Object.entries(icons)) {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name) || name === 'Default') {
      throw new Error(
        `react-native-nitro-app-icon-changer: "${name}" can't name an icon. Use PascalCase ` +
          `letters and digits, and not "Default", which is the app's own icon.`
      )
    }
    if (!icon || (!icon.ios && !icon.android)) {
      throw new Error(`react-native-nitro-app-icon-changer: the icon "${name}" has neither ios nor android.`)
    }
  }
  const ios = pick(icons, 'ios')
  const android = pick(icons, 'android')
  if (Object.keys(ios).length > 0) config = withIosAppIcons(config, ios)
  if (Object.keys(android).length > 0) config = withAndroidAppIcons(config, android)
  return config
}

/** The icons that have the platform, each as its part for that platform. */
function pick<P extends keyof AppIcon>(
  icons: Record<string, AppIcon>,
  platform: P
): Record<string, NonNullable<AppIcon[P]>> {
  const picked: Record<string, NonNullable<AppIcon[P]>> = {}
  for (const [name, icon] of Object.entries(icons)) {
    const part = icon[platform]
    if (part) picked[name] = part
  }
  return picked
}

type ImageUtils = typeof import('@expo/image-utils')

/** @expo/image-utils comes with expo, through @expo/prebuild-config. */
function imageUtils(): ImageUtils {
  try {
    return require('@expo/image-utils')
  } catch {
    const expo = path.dirname(require.resolve('expo/package.json'))
    const prebuildConfig = path.dirname(
      require.resolve('@expo/prebuild-config/package.json', { paths: [expo] })
    )
    return require(require.resolve('@expo/image-utils', { paths: [prebuildConfig] }))
  }
}

// iOS

const withIosAppIcons: ConfigPlugin<Record<string, IosIcon>> = (config, icons) => {
  config = withDangerousMod(config, [
    'ios',
    async (config) => {
      const { projectRoot } = config.modRequest
      const catalog = path.join(IOSConfig.Paths.getSourceRoot(projectRoot), 'Images.xcassets')
      for (const [name, icon] of Object.entries(icons)) {
        await writeIconSetAsync(projectRoot, path.join(catalog, `${name}.appiconset`), name, icon)
      }
      return config
    },
  ])
  return withXcodeProject(config, (config) => {
    const project = config.modResults
    // Prebuild names the Xcode project for every iOS mod.
    const [, target] = IOSConfig.Target.findNativeTargetByName(project, config.modRequest.projectName!)
    const configurations = IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      project,
      target.buildConfigurationList
    )
    for (const [, configuration] of configurations) {
      configuration.buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = `"${Object.keys(icons).join(' ')}"`
    }
    return config
  })
}

/** An image in an appiconset's Contents.json. */
type IconSetImage = {
  filename: string
  idiom: 'universal'
  platform: 'ios'
  size: '1024x1024'
  appearances?: { appearance: 'luminosity'; value: 'dark' | 'tinted' }[]
}

/** The same files and Contents.json as Expo writes for AppIcon.appiconset. */
async function writeIconSetAsync(projectRoot: string, dir: string, name: string, ios: IosIcon) {
  const { generateImageAsync } = imageUtils()
  await fs.promises.rm(dir, { recursive: true, force: true })
  await fs.promises.mkdir(dir, { recursive: true })
  const images: IconSetImage[] = []
  for (const appearance of ['light', 'dark', 'tinted'] as const) {
    const src = ios[appearance]
    if (!src) continue
    const variant = appearance === 'light' ? '' : `-${appearance}`
    const filename = `App-Icon${variant}-1024x1024@1x.png`
    const { source } = await generateImageAsync(
      { projectRoot, cacheType: `app-icon-${name}-ios${variant}` },
      {
        src: path.resolve(projectRoot, src),
        name: filename,
        width: 1024,
        height: 1024,
        resizeMode: 'cover',
        // As Expo does: the dark icon keeps its transparency, the others go on white.
        removeTransparency: appearance !== 'dark',
        backgroundColor: appearance !== 'dark' ? '#ffffff' : undefined,
      }
    )
    await fs.promises.writeFile(path.join(dir, filename), source)
    images.push({
      filename,
      idiom: 'universal',
      platform: 'ios',
      size: '1024x1024',
      ...(appearance === 'light'
        ? {}
        : { appearances: [{ appearance: 'luminosity', value: appearance }] }),
    })
  }
  const contents = { images, info: { version: 1, author: 'expo' } }
  await fs.promises.writeFile(path.join(dir, 'Contents.json'), JSON.stringify(contents, null, 2))
}

// Android

/** The adaptive icon's 108 dp canvas, per density, as Expo sizes the main icon's layers. */
const DENSITIES = {
  'mipmap-mdpi': 1,
  'mipmap-hdpi': 1.5,
  'mipmap-xhdpi': 2,
  'mipmap-xxhdpi': 3,
  'mipmap-xxxhdpi': 4,
}

/** `NewYear` → `ic_launcher_new_year`. */
const androidIconName = (name: string) =>
  `ic_launcher_${name.replace(/(?!^)([A-Z])/g, '_$1').toLowerCase()}`

const withAndroidAppIcons: ConfigPlugin<Record<string, AndroidIcon>> = (config, icons) => {
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const { projectRoot, platformProjectRoot } = config.modRequest
      const res = path.join(platformProjectRoot, 'app/src/main/res')
      for (const [name, icon] of Object.entries(icons)) {
        await writeAdaptiveIconAsync(projectRoot, res, androidIconName(name), icon)
      }
      // Dangerous mods run before any other reads the manifest: undo an earlier run's layout,
      // so the other plugins find MainActivity where they expect it.
      const manifestPath = path.join(platformProjectRoot, 'app/src/main/AndroidManifest.xml')
      if (fs.existsSync(manifestPath)) {
        const manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(manifestPath)
        if (restoreMainActivity(manifest)) {
          await AndroidConfig.Manifest.writeAndroidManifestAsync(manifestPath, manifest)
        }
      }
      return config
    },
  ])
  return withFinalizedMod(config, [
    'android',
    async (config) => {
      const { projectRoot } = config.modRequest
      const mainActivity = await AndroidConfig.Paths.getMainActivityAsync(projectRoot)
      const packageName = /^package\s+([\w.]+)/m.exec(mainActivity.contents)?.[1]
      if (!packageName) {
        throw new Error(`react-native-nitro-app-icon-changer: ${mainActivity.path} declares no package.`)
      }
      await writeAppActivityAsync(mainActivity, packageName)
      const manifestPath = await AndroidConfig.Paths.getAndroidManifestAsync(projectRoot)
      const manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(manifestPath)
      addLauncherEntries(manifest, Object.keys(icons), `${packageName}.${APP_ACTIVITY}`)
      setComponentFactory(manifest)
      await AndroidConfig.Manifest.writeAndroidManifestAsync(manifestPath, manifest)
      return config
    },
  ])
}

/** A launcher entry. Expo's type for an alias has no roundIcon. */
type IconAlias = AndroidConfig.Manifest.ManifestActivityAlias & {
  $: { 'android:roundIcon'?: string }
}

/** An `<activity>`, with what this plugin sets that Expo's type leaves out. */
type Activity = AndroidConfig.Manifest.ManifestActivity & {
  $: { 'android:relinquishTaskIdentity'?: 'true' | 'false' }
  'meta-data'?: AndroidConfig.Manifest.ManifestMetaData[]
}

/** An alias this plugin writes: an icon's launcher entry, or the app activity's name under an icon. */
const isIconAlias = (alias: AndroidConfig.Manifest.ManifestActivityAlias) =>
  (alias['meta-data'] || []).some(
    (data) => data.$['android:name'] === ICON_META_DATA || data.$['android:name'] === TASK_META_DATA
  )

/**
 * MainActivity's launcher filter goes to one alias per icon, each targeting the launcher
 * activity. MainActivity becomes `.AppActivity` and keeps every other filter. Each alternate
 * icon also gets an alias of `.AppActivity` that carries the icon.
 */
function addLauncherEntries(
  manifest: AndroidConfig.Manifest.AndroidManifest,
  names: string[],
  appActivity: string
) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)
  const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest)
  const main = mainActivity.$['android:name']
  const filters = mainActivity['intent-filter'] || []
  // A plugin may have added to the launcher's filter: it moves whole.
  const launcherFilters = filters.filter(isLauncher)
  if (launcherFilters.length === 0) {
    throw new Error('react-native-nitro-app-icon-changer: MainActivity has no launcher intent filter.')
  }
  mainActivity.$['android:name'] = `.${APP_ACTIVITY}`
  mainActivity['intent-filter'] = filters.filter((filter) => !isLauncher(filter))

  const launcher: Activity = {
    $: {
      'android:name': LAUNCHER_ACTIVITY,
      'android:exported': 'false',
      'android:relinquishTaskIdentity': 'true',
      // The app activity's, so the system's splash screen and the orientation at launch are
      // the app's.
      ...pickAttributes(mainActivity.$, ['android:theme', 'android:screenOrientation']),
    },
    'meta-data': [{ $: { 'android:name': ACTIVITY_META_DATA, 'android:value': appActivity } }],
  }
  application.activity = [
    ...(application.activity || []).filter((activity) => activity.$['android:name'] !== LAUNCHER_ACTIVITY),
    launcher,
  ]

  const label = mainActivity.$['android:label'] || application.$['android:label'] || '@string/app_name'
  const entry = (name: string, icon: string, roundIcon: string | undefined, enabled: boolean): IconAlias => ({
    $: {
      'android:name': name === 'Default' ? main : `${main}${name}`,
      'android:targetActivity': LAUNCHER_ACTIVITY,
      ...(enabled ? {} : { 'android:enabled': 'false' }),
      'android:exported': 'true',
      'android:label': label,
      'android:icon': icon,
      ...(roundIcon ? { 'android:roundIcon': roundIcon } : {}),
    },
    'intent-filter': structuredClone(launcherFilters),
    'meta-data': [
      { $: { 'android:name': ICON_META_DATA, 'android:value': name } },
      {
        $: {
          'android:name': ACTIVITY_META_DATA,
          'android:value': name === 'Default' ? appActivity : `${appActivity}${name}`,
        },
      },
    ],
  })
  // Recents draws a task with the icon of the component it was opened as. Nothing turns this
  // one off, so a task opened as it outlives a switch.
  const task = (name: string, icon: string, roundIcon: string): IconAlias => ({
    $: {
      'android:name': `.${APP_ACTIVITY}${name}`,
      'android:targetActivity': `.${APP_ACTIVITY}`,
      'android:exported': 'false',
      'android:icon': icon,
      'android:roundIcon': roundIcon,
    },
    'meta-data': [{ $: { 'android:name': TASK_META_DATA, 'android:value': name } }],
  })
  const appIcon = mainActivity.$['android:icon'] || application.$['android:icon'] || '@mipmap/ic_launcher'
  const appRoundIcon = mainActivity.$['android:roundIcon'] || application.$['android:roundIcon']
  const aliases = [
    entry('Default', appIcon, appRoundIcon, true),
    ...names.flatMap((name) => {
      const icon = `@mipmap/${androidIconName(name)}`
      return [entry(name, icon, `${icon}_round`, false), task(name, icon, `${icon}_round`)]
    }),
  ]
  // Aliases follow every activity, so the activities they target come first.
  application['activity-alias'] = [
    ...(application['activity-alias'] || []).filter((alias) => !isIconAlias(alias)),
    ...aliases,
  ]
}

/** The `<application>`, with what this plugin sets that Expo's type leaves out. */
type Application = AndroidConfig.Manifest.ManifestApplication & {
  $: { 'android:appComponentFactory'?: string; 'tools:replace'?: string }
}

/**
 * Names the module's component factory on `<application>`. AndroidX's manifest names its own, so
 * the merge needs `tools:replace`. An app that names another keeps it, and then a task keeps the
 * icon it was opened with.
 */
function setComponentFactory(manifest: AndroidConfig.Manifest.AndroidManifest) {
  const application: Application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)
  const named = application.$['android:appComponentFactory']
  if (named && named !== COMPONENT_FACTORY) {
    WarningAggregator.addWarningAndroid(
      'react-native-nitro-app-icon-changer',
      `The app names its own android:appComponentFactory (${named}), so the module's isn't set: ` +
        `Recents will show the icon a task was opened with. Have yours extend ${COMPONENT_FACTORY}.`
    )
    return
  }
  AndroidConfig.Manifest.ensureToolsAvailable(manifest)
  application.$['android:appComponentFactory'] = COMPONENT_FACTORY
  const replaced = (application.$['tools:replace'] || '').split(',').filter(Boolean)
  if (!replaced.includes('android:appComponentFactory')) replaced.push('android:appComponentFactory')
  application.$['tools:replace'] = replaced.join(',')
}

/**
 * Undoes addLauncherEntries: `.AppActivity` back to MainActivity, with the default icon's
 * launcher filter, and the launcher activity and the icons' aliases, of both kinds, gone. False
 * when the manifest doesn't have that layout.
 */
function restoreMainActivity(manifest: AndroidConfig.Manifest.AndroidManifest): boolean {
  const application = AndroidConfig.Manifest.getMainApplication(manifest)
  const appActivity = application?.activity?.find((activity) => activity.$['android:name'] === `.${APP_ACTIVITY}`)
  const aliases = application?.['activity-alias'] || []
  const main = aliases.find((alias) =>
    (alias['meta-data'] || []).some(
      (data) => data.$['android:name'] === ICON_META_DATA && data.$['android:value'] === 'Default'
    )
  )
  if (!application || !appActivity || !main) return false
  appActivity.$['android:name'] = main.$!['android:name']
  appActivity['intent-filter'] = [...(main['intent-filter'] || []), ...(appActivity['intent-filter'] || [])]
  application.activity = application.activity!.filter((activity) => activity.$['android:name'] !== LAUNCHER_ACTIVITY)
  application['activity-alias'] = aliases.filter((alias) => !isIconAlias(alias))
  return true
}

function pickAttributes<K extends string>(attributes: Partial<Record<K, string>>, keys: K[]) {
  const picked: Partial<Record<K, string>> = {}
  for (const key of keys) if (attributes[key]) picked[key] = attributes[key]
  return picked
}

/** MainActivity made open, and AppActivity, the class the manifest's app activity names, beside it. */
async function writeAppActivityAsync(
  mainActivity: Awaited<ReturnType<typeof AndroidConfig.Paths.getMainActivityAsync>>,
  packageName: string
) {
  const dir = path.dirname(mainActivity.path)
  const header = `// Written by @fluxlabs/react-native-nitro-app-icon-changer's config plugin at each prebuild.
// The app's activity, under a component name of its own: \`.MainActivity\` is the default icon's
// launcher entry, which turns off while another icon is in use. This one never does.`
  // React Native's own hook for Back with nothing left to go back to.
  const reactActivity = /\bReactActivity\b/.test(mainActivity.contents)
  const back = `// Back on the app's first screen leaves the app open behind the launcher. Android does that
  // for an activity the launcher opened, and closes any other: the module's launcher activity
  // opens this one.`
  if (mainActivity.language === 'kt') {
    const open = /^(\s*)(?:open\s+)?class MainActivity\b/m
    const contents = mainActivity.contents.replace(open, '$1open class MainActivity')
    if (!/^\s*open class MainActivity\b/m.test(contents)) {
      throw new Error(`react-native-nitro-app-icon-changer: can't find \`class MainActivity\` in ${mainActivity.path}.`)
    }
    if (contents !== mainActivity.contents) await fs.promises.writeFile(mainActivity.path, contents)
    await fs.promises.writeFile(
      path.join(dir, `${APP_ACTIVITY}.kt`),
      reactActivity
        ? `package ${packageName}\n\n${header}\nclass ${APP_ACTIVITY} : MainActivity() {\n  ${back}\n` +
            `  override fun invokeDefaultOnBackPressed() {\n` +
            `    if (!moveTaskToBack(false)) super.invokeDefaultOnBackPressed()\n  }\n}\n`
        : `package ${packageName}\n\n${header}\nclass ${APP_ACTIVITY} : MainActivity()\n`
    )
  } else {
    if (/\bfinal\s+class MainActivity\b/.test(mainActivity.contents)) {
      throw new Error(`react-native-nitro-app-icon-changer: MainActivity in ${mainActivity.path} is final.`)
    }
    await fs.promises.writeFile(
      path.join(dir, `${APP_ACTIVITY}.java`),
      reactActivity
        ? `package ${packageName};\n\n${header}\npublic class ${APP_ACTIVITY} extends MainActivity {\n  ${back}\n` +
            `  @Override\n  public void invokeDefaultOnBackPressed() {\n` +
            `    if (!moveTaskToBack(false)) super.invokeDefaultOnBackPressed();\n  }\n}\n`
        : `package ${packageName};\n\n${header}\npublic class ${APP_ACTIVITY} extends MainActivity {}\n`
    )
  }
}

/** The layers and the adaptive-icon XML, as Expo writes the main icon's, under the icon's names. */
async function writeAdaptiveIconAsync(projectRoot: string, res: string, base: string, android: AndroidIcon) {
  const { generateImageAsync } = imageUtils()
  const { foregroundImage, backgroundImage, backgroundColor, monochromeImage } = android
  const layers = { foreground: foregroundImage, background: backgroundImage, monochrome: monochromeImage }
  for (const [layer, src] of Object.entries(layers)) {
    if (!src) continue
    for (const [folder, scale] of Object.entries(DENSITIES)) {
      const size = 108 * scale
      const { source } = await generateImageAsync(
        { projectRoot, cacheType: `app-icon-${base}-${layer}` },
        {
          src: path.resolve(projectRoot, src),
          width: size,
          height: size,
          resizeMode: 'cover',
          backgroundColor: 'transparent',
        }
      )
      await fs.promises.mkdir(path.join(res, folder), { recursive: true })
      await fs.promises.writeFile(path.join(res, folder, `${base}_${layer}.png`), source)
    }
  }
  const values = path.join(res, 'values')
  await fs.promises.mkdir(values, { recursive: true })
  let background = `@mipmap/${base}_background`
  if (!backgroundImage) {
    background = `@color/${base}_background`
    await fs.promises.writeFile(
      path.join(values, `${base}_background.xml`),
      `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="${base}_background">${backgroundColor || '#FFFFFF'}</color>
</resources>
`
    )
  }
  // Below Android 8 a launcher can't draw an adaptive icon, so there the alias shows the
  // app's own icon.
  await fs.promises.writeFile(
    path.join(values, `${base}.xml`),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <item name="${base}" type="mipmap">@mipmap/ic_launcher</item>
  <item name="${base}_round" type="mipmap">@mipmap/ic_launcher_round</item>
</resources>
`
  )
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="${background}"/>
  <foreground android:drawable="@mipmap/${base}_foreground"/>${
    monochromeImage ? `\n  <monochrome android:drawable="@mipmap/${base}_monochrome"/>` : ''
  }
</adaptive-icon>
`
  const anyDpi = path.join(res, 'mipmap-anydpi-v26')
  await fs.promises.mkdir(anyDpi, { recursive: true })
  await fs.promises.writeFile(path.join(anyDpi, `${base}.xml`), xml)
  await fs.promises.writeFile(path.join(anyDpi, `${base}_round.xml`), xml)
}

const isLauncher = (filter: AndroidConfig.Manifest.ManifestIntentFilter) =>
  (filter.action || []).some((action) => action.$['android:name'] === 'android.intent.action.MAIN') &&
  (filter.category || []).some((category) => category.$['android:name'] === 'android.intent.category.LAUNCHER')

export default withAppIcons
