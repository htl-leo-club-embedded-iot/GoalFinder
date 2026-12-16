# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

GoalFinder helps blind and visually impaired people play basketball. An ESP32 device (Wemos D1 Mini32) locates the basket by sound and gives audio and LED feedback on hits and misses. It detects them with a VL53L0X time-of-flight sensor and an SW-420 vibration sensor.

The monorepo has four parts:

- `embedded/` – ESP32 firmware (PlatformIO, Arduino framework, C++)
- `web/` – Vue 3 + TypeScript + Vite control app, served by the device itself
- `blueprint/` – KiCad PCB designs (`assets/` holds audio and 3D models)
- `skills/` – mandatory coding rules (see below)

GitHub: https://github.com/htl-leo-club-embedded-iot/GoalFinder (use the GitHub MCP server for issues and PRs). `main` is for releases only. Development happens on `development` and on feature branches named `<issue#>-<slug>`.

## Commands

Firmware (run from `embedded/`):

```bash
pio run -e wemos_d1_mini32                      # build firmware
pio run -t upload -e wemos_d1_mini32            # flash firmware
pio run -t uploadfs -e wemos_d1_mini32          # flash LittleFS (data/: web bundle + mp3s)
pio device monitor                              # serial monitor, 115200 baud
pio run -t mergebin -e wemos_d1_mini32          # release steps, in this order:
pio run -t buildfs -e wemos_d1_mini32           #   mergebin, buildfs,
pio run -t package -e wemos_d1_mini32           #   package -> .pio/build/wemos_d1_mini32/system.gfpkg
bash scripts/generate_device_keys.sh            # needed once on a fresh clone (see Architecture)
```

Web app (run from `web/`):

```bash
npm ci
npm run dev          # Vite dev server
npm run build        # vue-tsc type-check + vite build -> ../embedded/data/web
npm run type-check
```

There is no lint script. Formatting comes from `.clang-format` (C++) and `.prettierrc` (TS/Vue).

Tests: `embedded/README.md` documents `pio test -e native`. The `[env:native]` section in `platformio.ini` is currently commented out and there is no `test/` directory, so re-enable that section before relying on it.

Releases: pushing a `vX.Y.Z` tag runs `.github/workflows/main.yml`. It generates keys, builds the web app, builds the firmware and filesystem, and publishes `system.gfpkg`.

## Architecture

### Firmware (`embedded/src`)

- `main.cpp` only calls `GoalFinderApp::GetInstance()->Init()` and `Process()`. Singletons use `Singleton.h`.
- `GoalFinderApp` is the main loop. It reads the sensors, plays announcements, and runs the metronome or beep sound. `LedController` drives the LEDs.
- **The device owns the game logic.** `GameManager` runs the game, with `GamePreset`, `PlayerSet` and `GameSession` as its data. The web app used to own this logic, and that approach is being removed (issue #250). Treat anything marked "Outdated" in `WS-DOC.md` as legacy to be deleted, not extended.
- `src/web/` holds the networking: `WiFiManager`, `DNSServer` (captive portal), `HttpServer` (serves the gzipped web bundle from LittleFS), `WebSocket` (port 81), `SNTP`, and `SoftwareUpdater` (installs `.gfpkg` packages).
- **`src/web/WS-DOC.md` is the source of truth for the WebSocket protocol.** It covers message types, the status legend (current, outdated, removed or planned), the access model, and the rate limits. Update it whenever you change a message in `WebSocket.cpp` or in `web/src/stores/websocket.ts`.
- Local libraries are in `embedded/lib/` (`lib_settings`, `lib_fs`, `lib_audioplayer`, `lib_VL53L0X`, `lib_SW420`, `util/Logger.h`). Their headers are reachable through the `-Ilib` build flag.

### Web app (`web/src`)

- Pinia stores in `stores/` hold the client state. `websocket.ts` is the device connection, and `gameSession.ts` mirrors the game state the device sends.
- Vue Router views are in `views/`. Shared UI is in `components/`. i18n uses vue-i18n.
- `vite.config.ts` writes the build straight into `embedded/data/web` as gzip-compressed files with short hashed names. LittleFS has a 32-character filename limit, so do not change the `assetFileNames` settings.

### Cross-cutting

- **Device keypair:** `scripts/generate_device_keys.sh` (also run as a PlatformIO pre-script) creates an RSA key pair. It writes the private key to the gitignored `embedded/src/DevicePrivateKey.h` and the public key to the gitignored `web/src/config/devicePublicKey.ts`. Do not commit these files. The web app and firmware must be built from the same key generation.
- **Auth:** the web app sends the SHA-256 hash of the device password over the WebSocket. Writes require `wa-auth` or `hub` source types (see `WS-DOC.md`).
- **Versioning:** `update-version.py` rewrites `FIRMWARE_VERSION` in `src/Version.h` during the build, so avoid hand-editing it.
- **Rebuild the web app after web changes.** The firmware serves the built bundle in `embedded/data/web`, and that bundle is tracked in git.

## Skills (mandatory rules)

Read the relevant file in `skills/*/skill.md` completely before writing code. The skill file wins over this overview if they conflict. Document any deviation with an explicit justification.

- `skills/coding-style/skill.md` – naming, structure, imports, 100-character lines. C++ members and private methods get a `_` prefix. No `any` in TS.
- `skills/comments-and-docs/skill.md` – no comments that restate the code. Comment the why only. Use JSDoc for TS and Doxygen for C++.
- `skills/control-flow/skill.md` – **exactly one `return` per value-returning function. No early returns. No `return` in void functions.** No `goto`, and no `break` outside `switch`.

## Rules regarding versioning (git)

**NEVER commit for the user even if explicitly told to do so.**
Since we are working on embedded systems here, it is crucial to have proper human review before a change is committed.

For every prompt the user sends, add a recommended commit message at the end.

Do not attribute yourself.

### GitHub issues

Keep issues simple. Only describe the expected behavior and how it shall be implemented. No filler. Not longer than it needs to be.
