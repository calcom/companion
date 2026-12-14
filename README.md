<p align="center">
  <img src="https://cal.com/logo.svg" alt="Cal.com Logo" width="60" />
</p>

<h1 align="center">Cal.com Companion</h1>

<p align="center">
  Your scheduling companion — in your pocket or your browser.
</p>

<p align="center">
  <a href="https://cal.com/app">Website</a> ·
  <a href="https://apps.apple.com/app/cal-com-companion/id6746080498">App Store</a> ·
  <a href="https://play.google.com/store/apps/details?id=com.calcom.companion">Google Play</a> ·
  <a href="https://chromewebstore.google.com/detail/cal-companion/cbhlgojmamgmdijlkkokcmmjghgckahc">Chrome Web Store</a>
</p>

---

Cal.com Companion lets you manage your [Cal.com](https://cal.com) schedule from anywhere. It ships as a **mobile app** (iOS & Android) with **home-screen widgets**, and a set of **browser extensions** (Chrome, Firefox, Safari, Edge) that frame its web build. The extensions are no longer developed in this repository.

## Mobile App

A native companion app built with [Expo](https://expo.dev) and React Native.

- **Bookings** — View, cancel, reschedule, add guests, and mark no-shows
- **Links** — Browse and edit booking links including duration, recurrence, limits, and availability
- **Events** — Browse the one-off events you host (meetups, parties, launches) per profile, with publish, cancel, delete and share; editing opens the web editor
- **Availability** — Manage schedules, working hours, and date overrides
- **Widgets** — Home-screen widgets for iOS (WidgetKit) and Android show your upcoming bookings at a glance
- **Dark mode** — Full light/dark theme support that follows your system preference
- **OAuth** — Secure sign-in via Cal.com OAuth with PKCE

## CLI

A command-line interface for Cal.com API v2 — manage your account directly from the terminal.

```sh
npm install -g @calcom/cli

calcom login    # Authenticate with Cal.com
calcom --help   # View all available commands
```

## Tech Stack

| Layer | Technology |
|---|---|
| Mobile app | [Expo](https://expo.dev) (React Native) with [Expo Router](https://docs.expo.dev/router/introduction/) |
| Styling | [NativeWind](https://www.nativewind.dev/) (Tailwind CSS for React Native) |
| CLI | [Commander.js](https://github.com/tj/commander.js) with auto-generated API client |
| Data fetching | [TanStack Query](https://tanstack.com/query) with persistent cache |
| iOS widget | SwiftUI + WidgetKit |
| Android widget | [react-native-android-widget](https://github.com/nickkraakman/react-native-android-widget) |
| Auth | Cal.com OAuth 2.0 with PKCE |

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v20.19.4+ for the current mobile toolchain)
- [Bun](https://bun.sh/) (the workspace scripts below use Bun)
- For mobile development: Xcode (iOS) or Android Studio (Android)

### Install dependencies

```sh
bun install
```

### Environment

For the mobile app, follow [Running the iOS app in the Simulator](apps/mobile/docs/local-development.md)
to pull the production OAuth configuration into `apps/mobile/.env.local`, or
configure a local Cal.com instance.

### Run the mobile app

For iOS prerequisites (including CocoaPods), production sign-in, and optional
local-backend setup, see [Running the iOS app in the Simulator](apps/mobile/docs/local-development.md).
Use `bun run mobile:ios` to build and install the iOS dev client first;
`bun run mobile` only starts Metro for an already-installed app.

```sh
# Expo dev server
bun run mobile

# iOS
bun run mobile:ios

# Android
bun run mobile:android

# Web (Expo)
bun run mobile:web
```

## Project Structure

```
├── apps/
│   └── mobile/           # Expo mobile app, native widgets, and mobile services
├── packages/
│   └── cli/              # Cal.com CLI (@calcom/cli)
├── package.json          # Root workspace scripts
├── bun.lock              # Bun lockfile
└── biome.json            # Root Biome configuration
```

## Scripts

| Command | Description |
|---|---|
| `bun run mobile` | Start the Expo dev server |
| `bun run mobile:ios` | Run the mobile app on an iOS simulator |
| `bun run mobile:android` | Run the mobile app on an Android emulator |
| `bun run mobile:web` | Run the mobile app in the browser via Expo |
| `bun run mobile:export` | Export the mobile app bundle |
| `bun run mobile:test` | Run the mobile Jest test suite |
| `bun run mobile:e2e` | Run the default Maestro e2e flow |
| `bun run mobile:e2e:check` | Validate Maestro e2e flow files |
| `bun run mobile:e2e:ios` | Run Maestro e2e flows on iOS |
| `bun run mobile:e2e:android` | Run Maestro e2e flows on Android |
| `bun run typecheck` | Type-check every workspace that exposes a `typecheck` script |
| `bun run lint` | Lint with Biome |
| `bun run lint:react-compiler` | Run the mobile React Compiler lint |
| `bun run check:no-cal-hostnames` | Check mobile source for disallowed Cal.com hostnames |
| `bun run lint:all` | Run lint, React Compiler lint, and hostname checks |
| `bun run format` | Format with Biome |
| `bun run format:check` | Check Biome formatting |
| `bun run check` | Run Biome checks and apply safe fixes |
| `bun run check:ci` | Run Biome CI checks |

## Releasing

- **iOS** — Step-by-step guide to building, testing, and shipping a new version to the App Store: [Releasing the iOS app](apps/mobile/docs/releasing-ios.md)
- **Android** — Step-by-step guide to building, testing, and shipping a new version to Google Play: [Releasing the Android app](apps/mobile/docs/releasing-android.md)

## Contributing

This repo uses [Biome](https://biomejs.dev/) for linting and formatting, enforced via Husky pre-commit hooks. Before submitting a PR, make sure your changes pass:

```sh
bun run check:ci
bun run typecheck
bun run lint:all
```

## Links

- [Cal.com](https://cal.com)
- [Cal.com Companion landing page](https://cal.com/app)
- [Chrome Web Store](https://chromewebstore.google.com/detail/cal-companion/cbhlgojmamgmdijlkkokcmmjghgckahc)
- [@calcom/cli on npm](https://www.npmjs.com/package/@calcom/cli)
- [Documentation](https://cal.com/docs)
