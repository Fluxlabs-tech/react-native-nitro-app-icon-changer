# @fluxlabs/react-native-nitro-app-icon-changer

Change a React Native app's launcher icon at runtime, on iOS and Android. A
[Nitro](https://nitro.margelo.com) module, with an Expo config plugin that
builds the alternate icons from your PNGs.

- **iOS**: alternate icons through `UIApplication.setAlternateIconName`, with
  light, dark and tinted variants.
- **Android**: one `<activity-alias>` per icon. A phone that never changes its
  icon keeps the same launcher entry, so an update that adds this package moves
  no home-screen icon, and deep links, App Links and share targets keep working
  under every icon.

## Install

```sh
npm install @fluxlabs/react-native-nitro-app-icon-changer react-native-nitro-modules
```

It needs React Native 0.75 or later and `react-native-nitro-modules` 0.37 or
later, and its Expo config plugin needs Expo SDK 56 or later; it is tested on
React Native 0.88 with Expo SDK 58. Rebuild the app after installing: it
contains native code.

## Add the icons (Expo)

Add the plugin and give each icon a name and its images:

```json
{
  "expo": {
    "plugins": [
      [
        "@fluxlabs/react-native-nitro-app-icon-changer",
        {
          "icons": {
            "Gold": {
              "ios": {
                "light": "./assets/icons/gold.png",
                "dark": "./assets/icons/gold-dark.png",
                "tinted": "./assets/icons/gold-tinted.png"
              },
              "android": {
                "foregroundImage": "./assets/icons/gold-foreground.png",
                "backgroundColor": "#1A1A1A",
                "monochromeImage": "./assets/icons/gold-monochrome.png"
              }
            }
          }
        }
      ]
    ]
  }
}
```

- A name is PascalCase letters and digits. `Default` is taken: it is the app's
  own icon, the one `expo.icon` sets.
- `ios` takes what `expo.ios.icon` takes: a 1024 px PNG for each appearance;
  `dark` and `tinted` are optional.
- `android` takes what `expo.android.adaptiveIcon` takes.
- An icon may leave a platform out; that platform doesn't get it.

Then run `npx expo prebuild` (or build with EAS). In TypeScript configs the
options type is `AppIconsPluginProps`.

The plugin is TypeScript, `app.plugin.ts`, which Expo compiles when it reads
the `plugins` list. Name it there, as above: an `app.config.ts` can't import it.

**Never remove a shipped icon, or the plugin.** Android keeps which launcher
entry a phone has on through updates. Retire an icon by giving its name other
artwork. (If an update does drop the icon a phone uses, the package turns the
default entry back on after the update; see the FAQ.)

## Use it

```ts
import { getIcon, getIcons, setIcon } from '@fluxlabs/react-native-nitro-app-icon-changer'

await getIcons() // ["Default", "Gold"], or [] where the icon can't change
await getIcon() // "Default"
await setIcon('Gold') // true once it has changed
```

| Function | Returns |
| --- | --- |
| `getIcons()` | The icons the build has: `"Default"` first, then the others in alphabetical order. Empty where the icon can't change: a build without alternate icons, or an iPhone-only app on an iPad. |
| `getIcon()` | The icon in use: `"Default"` unless an alternate is set. |
| `setIcon(name)` | `true` once the icon has changed; `false` when there is nothing to change: no such icon, it is in use already, or the phone can't change icons. Rejects when the system refuses. |

Offer `Default` beside the others, so the user can go back.

### What the user sees

**iOS** shows its own alert, "You have changed the icon for …", every time.
Apps can't turn it off. `setIcon` resolves when the user dismisses it.

**Android closes the app.** Android ends an app's task when the launcher entry
it was opened from is switched off, about a second after the switch. Rather
than let that look like a crash, `setIcon` closes the app at once and takes it
out of Recents; the user opens it again from the new icon. Tell the user before
you call it, for example "The app will close to change its icon". The app's
process keeps running, so work started just before the call, such as sending an
analytics event, still completes.

## How it works on Android

MainActivity is the default icon's entry, launcher filter and all. Each
alternate icon is an `<activity-alias>` of MainActivity, `.MainActivity<Name>`,
off in the manifest, with copies of all of MainActivity's intent filters. The
plugin copies them in a finalized mod, after every other plugin has changed the
manifest, so its place in the plugin list doesn't matter.

One entry is on at a time. Switching to an alternate turns its alias on first,
then MainActivity off; switching back puts every entry back to its manifest
state, as on a fresh install. A receiver for `MY_PACKAGE_REPLACED` checks
after each update that some launcher entry is on, and turns MainActivity back
on if none is.

So that every icon keeps working, **nothing may start MainActivity by its class
name** while an alternate icon is in use: MainActivity is off then. Open the
app with `getLaunchIntentForPackage`, or an intent the aliases answer.
React Native's own code, push SDKs and payment SDKs already do. Two that don't:

- `expo-dev-launcher`, in development builds: after a switch to an alternate
  icon, a dev build can't open a bundle (see the FAQ).
- Static shortcuts (`res/xml/shortcuts.xml`) that name `.MainActivity`.

## Bare React Native

Without Expo, do by hand what the plugin does:

- **iOS**: add an `<Name>.appiconset` to the app's asset catalog, and list the
  names in the app target's build setting *Alternate App Icon Sets*
  (`ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES`).
- **Android**: after MainActivity, add for each icon:

  ```xml
  <activity-alias
    android:name=".MainActivityGold"
    android:targetActivity=".MainActivity"
    android:enabled="false"
    android:exported="true"
    android:label="@string/app_name"
    android:icon="@mipmap/ic_launcher_gold"
    android:roundIcon="@mipmap/ic_launcher_gold_round">
    <!-- copies of every <intent-filter> of MainActivity -->
    <meta-data android:name="react-native-nitro-app-icon-changer.icon" android:value="Gold" />
  </activity-alias>
  ```

  The module finds the icons by that meta-data.

## FAQ

### The app closes when I change the icon (Android)

That's by design; see [What the user sees](#what-the-user-sees). Android would
end the app's task a second later anyway.

### After changing the icon, the development build won't open (Android)

`expo-dev-launcher` starts MainActivity by its class name, and MainActivity is
off while an alternate icon is in use. Release builds aren't affected. Put the
phone back on the default icon, from a release build or with adb:

```sh
# <app> is the application ID, <main> MainActivity's full class name (com.example.MainActivity).
adb shell run-as <app> cmd package default-state <app>/<main>
adb shell run-as <app> cmd package default-state <app>/<main><Name>
```

`run-as` works on debuggable builds and keeps the app's data; plain
`adb shell pm enable` is refused on recent Android versions.

### The icon opens App info, or vanished from the home screen, after an update (Android)

The update dropped the alias of the icon the phone was using, so no launcher
entry was on. The package's update receiver turns MainActivity back on, and the
app gets its default icon back. Don't drop shipped icons; retire them by giving
the name other artwork.

### A deep link, App Link or share opens nothing after changing the icon (Android)

The alias lacks one of MainActivity's intent filters, which happens when the
manifest was edited by hand after prebuild. Run `npx expo prebuild` again: the
plugin copies every filter MainActivity has.

### `getIcons()` returns `[]` on an iPad

An iPhone-only app (`supportsTablet: false`) runs on an iPad without its
alternate icons, so the icon can't change there.

### `getIcons()` returns `[]` everywhere

The build has no alternate icons (run `npx expo prebuild` after adding them),
or the native module isn't in the build: rebuild the app after installing. A
warning in the JS console says which.

### The launcher shows the old icon for a moment (Android)

Launchers redraw when Android tells them about the change, which can take a
second or two. Some launchers move the icon to a new place on the home screen
when it changes.

### Prebuild fails on the plugin with Expo SDK 55 or earlier

The plugin is `app.plugin.ts`, and Expo loads a plugin written in TypeScript
from SDK 56 (`@expo/config-plugins` 56.0.7) on. Older versions look only for
`app.plugin.js`. Upgrade Expo, or stay on version 0.1.0 of this package, whose
plugin is JavaScript.

### `Cannot find module '…/app.plugin'` or `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` from app.config.ts

The app's `app.config.ts` imports the plugin. Expo compiles the plugin only
when it reads the `plugins` list, and Node won't run TypeScript from
`node_modules`. Name the plugin in `plugins` instead:
`["@fluxlabs/react-native-nitro-app-icon-changer", { icons }]`.

## Example app

[`example/`](https://github.com/Fluxlabs-tech/react-native-nitro-app-icon-changer/tree/main/example)
is an Expo app with two alternate icons, Night and Sunset. To run it, install
the node modules at the root and in `example/`, then run `npx expo run:ios` or
`npx expo run:android` in `example/`. Its Metro config is TypeScript, which
Node runs without a flag from 22.18. CI builds it for Android and iOS on every
pull request, and before every release.

## License

MIT
