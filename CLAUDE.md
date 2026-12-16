# Phone Optimizer — Architecture & Safety

## Stack
- Electron (main) + React + TypeScript + Vite (renderer), electron-builder NSIS installer.
- Vitest for tests. Plain CSS variables, no UI framework.
- Bundled Android platform-tools (adb.exe) inside app; user never installs ADB.

## Architecture (strict)
- main process: all ADB calls. renderer: UI only. Typed preload/IPC API between.
- Interface `DeviceExecutor`: listDevices, getDeviceInfo, listPackages, uninstallForUser, disableForUser, restore, setSetting, killBackground, etc. Implement `AdbExecutor` and `MockExecutor` (fake data, no phone needed). Future Shizuku executor keeps logic separate from Electron.
- Never build shell strings. Use `execFile` with args array. Validate package names with `/^[a-zA-Z0-9_.]+$/` before any command.

## ADB commands
- Devices: `adb devices -l`
- Info: `adb shell getprop ro.product.model / ro.product.brand / ro.build.version.release / ro.build.version.sdk / ro.build.version.oneui`
- Packages: `adb shell pm list packages -f` (-s system, -3 user, -d disabled)
- Remove current user: `adb shell pm uninstall -k --user 0 <pkg>`
- Disable: `adb shell pm disable-user --user 0 <pkg>`
- Restore: `adb shell cmd package install-existing <pkg>`
- RAM clean: `adb shell am kill-all`; per-app `am force-stop <pkg>`
- Speed tweaks: `adb shell settings put global window_animation_scale|transition_animation_scale|animator_duration_scale <value>`
- Cache: `adb shell pm trim-caches 999G`
- Handle states: no device, unauthorized (tap Allow), offline, multiple devices.

## Package database (JSON, versioned)
Schema: id (package name), name, brand (samsung|xiaomi|oppo|vivo|google|motorola|any), category (oem|carrier|google|aosp), risk (safe|caution|expert|locked), description, dependsOn[], neededBy[], featureTags[] (bixby, gemini, dex, foldable, samsung-pay), action (uninstall|disable), osScope {minAndroid, maxAndroid, oneui}, alternatives[], source, verified (bool), verifiedOn.
- `/data/packages.samsung.json` ~30 seed entries, verified:false. LOCKED: com.samsung.android.honeyboard, com.samsung.android.intellivoiceservice, com.android.systemui, Knox components.
- Unknown packages = "unlisted: leave alone".
- Loader supports optional external list import (e.g. UAD-ng uad_lists.json) mapped to schema at runtime. Do not copy GPL/AGPL data.
- "Features I use" picker removes matching featureTags packages from any removal list.

## Safety rules (non-negotiable)
- Locked packages never selectable, even via presets/scripts.
- Warn if selected package is in another package's neededBy list.
- Before any change, write backup JSON (device serial, time, package list and states) to app data folder. One-click restore.
- Log every action with timestamp and result. Review screen before anything runs. Nothing runs without confirmation.
- UI honesty: RAM cleaning short-lived; speed tweaks small gains.

## UI
- Window 1280x800, frameless, custom title bar (app icon, "Phone Optimizer", min/max/close). Sidebar 228px: icon+label Dashboard, Apps, Speed, Storage, Privacy, Backups, Settings + device card bottom. Thin bottom status bar monospace: "adb ● connected   serial [SERIAL]   db v[VERSION]   backup: ready".
- Tokens: window bg #14171A; titlebar/sidebar #101316; panels #1A1E22; borders #2B3138; text #E6EAEE; muted #98A2AD; accent #3DDC97; danger #C8323A. Fonts: Segoe UI text; Cascadia Mono/Consolas for package names, numbers, table headers, risk badges, status bar. Line SVG icons stroke 1.7. Risk badges dark pills: safe green, caution amber, expert red, locked red. Min contrast 4.5:1.
- Screens: Connect, Dashboard, Apps, Review (+ Speed, Storage, Privacy, Backups, Settings placeholders).