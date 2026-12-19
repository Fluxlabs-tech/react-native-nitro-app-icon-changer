# @fluxlabs/react-native-nitro-app-icon-changer

Change a React Native app's launcher icon at runtime, on iOS and Android. A
[Nitro](https://nitro.margelo.com) module, with an Expo config plugin that
builds the alternate icons from your PNGs.

- **iOS**: alternate icons through `UIApplication.setAlternateIconName`, with
  light, dark and tinted variants.
- **Android**: one `<activity-alias>` per icon. The app stays open when the icon
  changes. The default icon keeps the launcher entry the app already had, so an
  update that adds this package moves no home-screen icon, and deep links, App
  Links and share targets keep working under every icon.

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

**Android** shows nothing: the app stays open, and the launcher redraws the
icon. [Recents](#recents) shows the new icon from the next time the app starts.
(Before 0.3.0 the app closed; see
[How it works on Android](#how-it-works-on-android).)

## How it works on Android

Each icon is a launcher entry: an `<activity-alias>` with MainActivity's
launcher intent filter, targeting the package's `AppIconLauncherActivity`. The
default icon's entry is `.MainActivity`, the name the app's launcher entry
already had, so launchers keep their home-screen icons through the update that
adds this. Each other icon's, `.MainActivity<Name>`, is off in the manifest.

The app's activity becomes `.AppActivity`: a small subclass of MainActivity
that the plugin writes, so MainActivity's code doesn't change. It keeps every
intent filter but the launcher's (deep links, App Links, share targets), and
nothing ever turns it off. Its one method keeps the app open behind the
launcher when Back leaves the first screen: Android does that only for an
activity the launcher opened itself.

`AppIconLauncherActivity` opens `.AppActivity` in the same task with the same
intent and finishes without drawing. Its `android:relinquishTaskIdentity`
makes the task `.AppActivity`'s. That is what keeps the app open. Android ends
the activities and tasks of a component that is turned off. Since the task is
never the entry's, turning an entry off ends nothing. Without the hand-over,
Android ends the task about ten seconds after its entry goes off, when it
announces the change.

One entry is on at a time. Switching turns the new entry on first. Going back
to the default icon puts every entry back to its manifest state, as on a fresh
install. A receiver for `MY_PACKAGE_REPLACED` checks after each update that
some launcher entry is on, and turns the default icon's back on if none is.

The plugin makes these changes in a finalized mod, after every other plugin, so
its place in the plugin list doesn't matter. At the start of the next prebuild
it puts `.MainActivity` back as it was, so plugins that look for it find it.

Start the app with `getLaunchIntentForPackage`, an intent `.AppActivity`
answers, or `.AppActivity` by name. React Native's own code, push SDKs and
payment SDKs already do this. `.MainActivity` is now the default icon's entry,
which is off while another icon is in use. So code that starts
`MainActivity::class.java`, or a static shortcut (`res/xml/shortcuts.xml`) that
names `.MainActivity`, works only under the default icon.

### Recents

Recents draws a task with the icon of the component the task was opened as. So
each alternate icon also gives `.AppActivity` a second name: `.AppActivity<Name>`,
an alias with that icon and no intent filter, which nothing turns off.
`AppIconLauncherActivity` opens the app by the name for the icon in use, and
Recents draws that icon as it draws any app's. Before 0.3.1, Recents showed the
app's own icon under every icon.

A task keeps the component it was opened as for as long as it lives. Two kinds
of task would have another icon than the one in use:

- one that a link opened, or a notification with a link: those go to
  `.AppActivity`, whose icon is the app's own;
- one opened before the icon changed.

The package's `android:appComponentFactory` handles both
(`AppIconComponentFactory`, which extends AndroidX's). Android asks it for each
activity it is about to create. When that is the app activity under a name that
isn't the icon's, it creates a stand-in instead. The stand-in opens the same
intent through the icon's launcher entry, in a new task, and removes the old
task. The app's own activity is never created for the old task, so the app
starts once.

This happens only as the app activity is created: when the app starts, or
comes back after Android stopped it. So:

- After the icon changes while the app is open, Recents keeps the previous
  icon until the app is next started.
- A share that hands over files (`FLAG_GRANT_READ_URI_PERMISSION`) stays in the
  task it opened: that access ends with the activity that received it.
- Below Android 9 there is no component factory, and a task keeps the icon it
  was opened with.

## Bare React Native

Without Expo, do by hand what the plugin does:

- **iOS**: add an `<Name>.appiconset` to the app's asset catalog, and list the
  names in the app target's build setting *Alternate App Icon Sets*
  (`ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES`).
- **Android**: make `MainActivity` open (Kotlin), and add
  `class AppActivity : MainActivity()` beside it, overriding
  `invokeDefaultOnBackPressed` with
  `if (!moveTaskToBack(false)) super.invokeDefaultOnBackPressed()`. In the
  manifest, rename the
  `.MainActivity` `<activity>` to `.AppActivity` and move its launcher
  `<intent-filter>` (`MAIN` + `LAUNCHER`) to the entries below. On
  `<application>`, set
  `android:appComponentFactory="com.margelo.nitro.appiconchanger.AppIconComponentFactory"`
  and `tools:replace="android:appComponentFactory"`. Then, after every
  `<activity>`:

  ```xml
  <activity
    android:name="com.margelo.nitro.appiconchanger.AppIconLauncherActivity"
    android:exported="false"
    android:relinquishTaskIdentity="true"
    android:theme="@style/AppTheme">
    <meta-data android:name="react-native-nitro-app-icon-changer.activity" android:value="com.example.AppActivity" />
  </activity>
  <activity-alias
    android:name=".MainActivity"
    android:targetActivity="com.margelo.nitro.appiconchanger.AppIconLauncherActivity"
    android:exported="true"
    android:label="@string/app_name"
    android:icon="@mipmap/ic_launcher"
    android:roundIcon="@mipmap/ic_launcher_round">
    <!-- MainActivity's launcher intent-filter -->
    <meta-data android:name="react-native-nitro-app-icon-changer.icon" android:value="Default" />
  </activity-alias>
  <activity-alias
    android:name=".MainActivityGold"
    android:targetActivity="com.margelo.nitro.appiconchanger.AppIconLauncherActivity"
    android:enabled="false"
    android:exported="true"
    android:label="@string/app_name"
    android:icon="@mipmap/ic_launcher_gold"
    android:roundIcon="@mipmap/ic_launcher_gold_round">
    <!-- MainActivity's launcher intent-filter -->
    <meta-data android:name="react-native-nitro-app-icon-changer.icon" android:value="Gold" />
    <meta-data android:name="react-native-nitro-app-icon-changer.activity" android:value="com.example.AppActivityGold" />
  </activity-alias>
  <activity-alias
    android:name=".AppActivityGold"
    android:targetActivity=".AppActivity"
    android:exported="false"
    android:icon="@mipmap/ic_launcher_gold"
    android:roundIcon="@mipmap/ic_launcher_gold_round" />
  ```

  The launcher activity takes the app activity's theme, so the system's splash
  screen is the app's. The module finds the icons by the `icon` meta-data. An
  alternate icon's `activity` meta-data names what its entry opens: the alias of
  `.AppActivity` with the same icon, which [Recents](#recents) draws.

## FAQ

### The app closes when I change the icon (Android)

That was 0.2.x: there the default icon's entry was the app's own activity, and
turning it off ended the app. Update to 0.3.0 and prebuild again.

### After Back on the first screen, the app starts over (Android)

That was 0.3.0: Android closes the first screen on Back unless the launcher
opened it, and since 0.3.0 the package's launcher activity opens it. From 0.3.1
the app's activity moves the app behind the launcher itself, and the next open
picks up where it was. Update and prebuild again.

### A phone was on another icon with 0.2.x (Android)

It keeps that icon through the update. Android keeps entry states by name, and
the names are the same.

### Reset a debug build to the default icon (Android)

```sh
# <app> is the application ID, <main> the full name of the default icon's entry (com.example.MainActivity).
adb shell run-as <app> cmd package default-state <app>/<main>
adb shell run-as <app> cmd package default-state <app>/<main><Name>
```

`run-as` works on debuggable builds and keeps the app's data; plain
`adb shell pm enable` is refused on recent Android versions.

### The icon opens App info, or vanished from the home screen, after an update (Android)

The update dropped the alias of the icon the phone was using, so no launcher
entry was on. The package's update receiver turns the default icon's entry back
on. Don't drop shipped icons; retire them by giving
the name other artwork.

### `react-native run-android` installs the app but can't start it (Android)

It looks for an `<activity>` with the launcher's intent filter, and the
launcher entries are aliases now. Name the activity:

```sh
npx react-native run-android --main-activity .AppActivity
```

`npx expo run:android` follows the aliases and needs nothing.

### Something that opened MainActivity fails after changing the icon (Android)

It starts `.MainActivity` by name, and that's the default icon's entry, off
while another icon is in use. Start `.AppActivity`, or use
`getLaunchIntentForPackage`.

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

### Recents shows the app's own icon under another icon (Android)

That was before 0.3.1. Update and prebuild again: the plugin adds a manifest
entry for each icon, which is what Recents draws.

### Recents shows the previous icon after the icon changes (Android)

The app was open when it changed. A task keeps the icon it was opened with, and
the package moves the app to a task with the new icon the next time the app
starts: after the user closes it in Recents, or after Android stops it in the
background. See [Recents](#recents).

### Another library's component factory stops working (Android)

Android has room for one `android:appComponentFactory`. The plugin puts the
package's on `<application>` with `tools:replace`, over AndroidX's (which it
extends) and over any other library's. If a library needs its own, write a
factory that extends `com.margelo.nitro.appiconchanger.AppIconComponentFactory`
and does that library's work too, and name it on `<application>` yourself: the
plugin leaves a factory the app names.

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
