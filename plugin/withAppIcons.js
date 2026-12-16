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
 * Android: one `<activity-alias>` of MainActivity per icon, `.MainActivity<Name>`, off in
 * the manifest. MainActivity stays the default icon's entry, launcher filter and all, so a
 * phone that never changes the icon keeps the same launcher entry through updates. Each
 * alias carries copies of all of MainActivity's intent filters (the launcher's, deep links,
 * App Links, share targets), since whichever entry is on answers them. That copy runs as a
 * finalized mod, after every other plugin's manifest changes, so the plugin's place in the
 * plugin list doesn't matter.
 *
 * Never drop a shipped icon, or this plugin. Android keeps which entries a phone has on
 * through app updates, so a build without the alias a phone uses would leave it no launcher
 * entry (the module's update receiver then turns MainActivity back on). Retire an icon by
 * giving its name other artwork.
 */
const fs = require('fs')
const path = require('path')
const {
  AndroidConfig,
  IOSConfig,
  withDangerousMod,
  withFinalizedMod,
  withXcodeProject,
} = require('@expo/config-plugins')

/** The meta-data that marks an icon's alias; the module finds the icons by it. */
const ICON_META_DATA = 'react-native-nitro-app-icon-changer.icon'

/** @type {import('@expo/config-plugins').ConfigPlugin<import('../lib').AppIconsPluginProps>} */
const withAppIcons = (config, props) => {
  const icons = (props && props.icons) || {}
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
  const pick = (platform) =>
    Object.fromEntries(Object.entries(icons).filter(([, icon]) => icon[platform]))
  const ios = pick('ios')
  const android = pick('android')
  if (Object.keys(ios).length > 0) config = withIosAppIcons(config, ios)
  if (Object.keys(android).length > 0) config = withAndroidAppIcons(config, android)
  return config
}

/** @expo/image-utils comes with expo, through @expo/prebuild-config. */
function imageUtils() {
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

const withIosAppIcons = (config, icons) => {
  config = withDangerousMod(config, [
    'ios',
    async (config) => {
      const { projectRoot } = config.modRequest
      const catalog = path.join(IOSConfig.Paths.getSourceRoot(projectRoot), 'Images.xcassets')
      for (const [name, icon] of Object.entries(icons)) {
        await writeIconSetAsync(projectRoot, path.join(catalog, `${name}.appiconset`), name, icon.ios)
      }
      return config
    },
  ])
  return withXcodeProject(config, (config) => {
    const project = config.modResults
    const [, target] = IOSConfig.Target.findNativeTargetByName(project, config.modRequest.projectName)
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

/** The same files and Contents.json as Expo writes for AppIcon.appiconset. */
async function writeIconSetAsync(projectRoot, dir, name, ios) {
  const { generateImageAsync } = imageUtils()
  await fs.promises.rm(dir, { recursive: true, force: true })
  await fs.promises.mkdir(dir, { recursive: true })
  const images = []
  for (const appearance of ['light', 'dark', 'tinted']) {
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
const androidIconName = (name) => `ic_launcher_${name.replace(/(?!^)([A-Z])/g, '_$1').toLowerCase()}`

const withAndroidAppIcons = (config, icons) => {
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const { projectRoot, platformProjectRoot } = config.modRequest
      const res = path.join(platformProjectRoot, 'app/src/main/res')
      for (const [name, icon] of Object.entries(icons)) {
        await writeAdaptiveIconAsync(projectRoot, res, androidIconName(name), icon.android)
      }
      return config
    },
  ])
  return withFinalizedMod(config, [
    'android',
    async (config) => {
      const manifestPath = await AndroidConfig.Paths.getAndroidManifestAsync(config.modRequest.projectRoot)
      const manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(manifestPath)
      addAliases(manifest, Object.keys(icons))
      await AndroidConfig.Manifest.writeAndroidManifestAsync(manifestPath, manifest)
      return config
    },
  ])
}

function addAliases(manifest, names) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)
  const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest)
  const main = mainActivity.$['android:name']
  // All of them, the launcher's too: a plugin may have added to it.
  const filters = mainActivity['intent-filter'] || []
  if (!filters.some(isLauncher)) {
    throw new Error('react-native-nitro-app-icon-changer: MainActivity has no launcher intent filter to copy.')
  }
  const aliases = names.map((name) => {
    const icon = androidIconName(name)
    return {
      $: {
        'android:name': `${main}${name}`,
        'android:targetActivity': main,
        'android:enabled': 'false',
        'android:exported': 'true',
        'android:label': '@string/app_name',
        'android:icon': `@mipmap/${icon}`,
        'android:roundIcon': `@mipmap/${icon}_round`,
      },
      'intent-filter': structuredClone(filters),
      'meta-data': [{ $: { 'android:name': ICON_META_DATA, 'android:value': name } }],
    }
  })
  // After MainActivity: an alias must follow the activity it targets. Ours from an earlier
  // run go first.
  application['activity-alias'] = [
    ...(application['activity-alias'] || []).filter(
      (alias) => !(alias['meta-data'] || []).some((data) => data.$['android:name'] === ICON_META_DATA)
    ),
    ...aliases,
  ]
}

/** The layers and the adaptive-icon XML, as Expo writes the main icon's, under the icon's names. */
async function writeAdaptiveIconAsync(projectRoot, res, base, android) {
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

const isLauncher = (filter) =>
  (filter.action || []).some((action) => action.$['android:name'] === 'android.intent.action.MAIN') &&
  (filter.category || []).some((category) => category.$['android:name'] === 'android.intent.category.LAUNCHER')

module.exports = withAppIcons
