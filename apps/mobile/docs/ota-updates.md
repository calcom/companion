# Over-the-air (OTA) updates

An OTA update ships a JavaScript-only fix straight to installed apps, with no
store build and no Apple or Google review. It reaches phones within minutes of
the app opening. This guide covers when you can use one, how to ship it and how
to take it back. Store releases are in [releasing-ios.md](./releasing-ios.md)
and [releasing-android.md](./releasing-android.md).

## How the pieces fit together

| Name | What it is |
|------|------------|
| **EAS Update** | Expo's service that hosts updates. The app checks it at launch and when it comes back to the foreground. |
| **Channel** | Baked into each store build at build time. Store builds use `production`. |
| **Fingerprint** | A hash of everything native in the app: native libraries, permissions, config plugins, the Apple extension targets, the app version. It's the app's runtime version. |
| **OTA update workflow** | `.github/workflows/ota-update.yml`, with three actions: `publish`, `set-rollout` and `revert-rollout`. See [ota-rollout.md](./ota-rollout.md). |

An update only reaches a build with the **same fingerprint**. If a change
touches native code, its fingerprint is new, no installed build matches, and the
workflow refuses to publish: that change needs a store release.

Only store builds that include `expo-updates` can receive updates. The first
is the first store release made after it was added. Users on older versions
need a store update first.

## Can this fix ship over the air?

Yes, if it only changes:

- JavaScript or TypeScript in `apps/mobile` (screens, API calls, logic)
- styles and images that the app imports

No, it needs a store release, if it:

- adds, removes or upgrades a package with native code, or changes `patches/`
- changes `app.json` / `app.config.js`, a config plugin in `plugins/`, `eas.json`
  or anything in `targets/` or `modules/`
- adds a permission or changes `expo.version`

You don't have to decide this yourself: the workflow's fingerprint check does.
Also keep within the store rules. Bug fixes and small changes are fine. A new
feature that changes what the app does still goes through review.

## Ship a fix

Follow [ota-rollout.md](./ota-rollout.md), which lists the workflow's links and
buttons step by step. In short:

1. Branch from the release tag.
2. Publish to 10% with the **OTA update** workflow.
3. Watch it.
4. Raise it to 100% (`set-rollout`), or take it back (`revert-rollout`).

## What users see

- At launch the app checks for an update and downloads it in the background,
  without slowing the start.
- When it comes back to the foreground, it checks again, at most every 30
  minutes.
- Once an update has downloaded, a banner offers **Restart**. It only shows on a
  tab's main list or the login screen, never during a call, a check-in or a
  form. Dismissed or ignored, the update still applies at the next cold start.

The code is in `hooks/useOtaUpdate.ts` and `components/UpdateReadyBanner.tsx`.
Development builds don't check for updates.

## After every store release

1. **Tag the commit** you built from, once the build is live:

   ```sh
   git tag mobile-v<version> <commit> && git push origin mobile-v<version>
   ```

2. Any change that needs a store release later, bump `expo.version` in
   `app.json` so the next release is a new version.

## Keeping the fingerprint stable

EAS Build computes the fingerprint on its servers; the workflow computes it
again in GitHub Actions. They only match if both see the same inputs:

- `bunfig.toml` pins Bun's **hoisted** `node_modules` layout everywhere. An
  isolated install changes the fingerprint.
- `fingerprint.config.js` leaves out the Android Firebase file, which only
  exists on EAS (an EAS secret file), and Bun's version-specific patch marker
  files. It adds `targets/`, so a Swift change to the widget or screen-share
  extension asks for a new build.
- Publish only through the workflow: it starts from a fresh `bun install
  --frozen-lockfile`. A laptop's `node_modules` can compute a different
  fingerprint without any error: when it's stale, or after a local Android
  build, which rewrites the `AndroidManifest.xml` of some dependencies (for
  example `@react-native-masked-view/masked-view`).

To see which inputs differ between your code and a build:

```sh
cd apps/mobile
npx eas-cli@latest fingerprint:compare
```

## Troubleshooting

**"No ios production build has fingerprint …".** Either the change touches
native code (ship a store release), or the branch isn't based on the release
tag. Compare with `fingerprint:compare` above.

**The phone doesn't get the update.** Fully close and reopen the app, twice if
needed: the first launch downloads it, the next runs it. Then check on expo.dev
that the update's runtime version matches the build's (**Builds** → the build →
**Runtime version**), and that the build is a store build that includes
`expo-updates`.

**Testing an update without touching production.** Use the `ota-test` channel:
no store build listens to it. This is how the setup was tested on the iOS
simulator and Android emulator:

1. In a separate checkout, `bun install --frozen-lockfile`, then
   `npx expo prebuild --platform ios` (or `android`).
2. Point the build at `ota-test`: in `ios/Calcom/Supporting/Expo.plist` add
   `EXUpdatesRequestHeaders` → `expo-channel-name` = `ota-test`; on Android add
   the `expo.modules.updates.UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY`
   meta-data with `{"expo-channel-name":"ota-test"}` to `AndroidManifest.xml`.
   Edit the generated native files, not `app.json`, so the fingerprint stays
   the one production builds get.
3. Build a Release app with the fingerprint computed up front, as EAS Build
   does:

   ```sh
   export EXPO_UPDATES_FINGERPRINT_OVERRIDE=$(npx expo-updates fingerprint:generate --platform ios | jq -r .hash)
   ```

   Without it, Xcode computes the fingerprint itself during the build, and on
   this project it can't load the app config there: the build silently gets a
   different fingerprint and no update ever matches it. EAS builds always pass
   the override, so store builds aren't affected. On Android, set it the same
   way (`--platform android`) before `./gradlew assembleRelease`.
4. Install and open the app, make a visible JavaScript change, then publish
   from a fresh `bun install` (a local Android build changes the fingerprint,
   see above):
   `npx eas-cli@latest update --channel ota-test --environment production --platform ios --message "…"`.
5. Close and reopen the app: the **Update ready** banner appears; **Restart**
   loads the change.

A channel that was just created can answer "There is no channel named …" for a
minute or two. Reopen the app after that.
