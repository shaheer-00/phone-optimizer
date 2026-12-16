# Phone Optimizer

Windows desktop app to debloat and tune an Android phone over USB using
**ADB (no root)**. Lists installed apps with risk ratings, lets you safely
remove or disable bloatware, and backs up / restores before every change.

Built with Electron + React + TypeScript + Vite.

---

## Features

- **Connect** over USB with guided setup (Developer options, USB debugging, Allow prompt).
  With several phones attached, pick the one to work on by its real serial. **Wireless
  debugging** is built in: enter the host, port and 6-digit pairing code the phone shows,
  then Pair and Connect. A full setup guide is one click away.
- **Status bar** along the bottom, always visible: whether adb is real or mock, the
  connection state, the serial, the package-database version and how many backups exist.
- **Pulse** — device model, Android + One UI version, and **live** RAM / storage / battery
  read from the phone. A metric that cannot be read shows `—` and *unavailable*; nothing
  is estimated. Mock mode says so on screen.
- **Map** — every installed app with risk badges, search, filters (All / System / User /
  Disabled / Safe / Caution / Expert), an orbit or list view, a detail
  pane (description, dependencies, **rating source and cross-check**), suggestions, and a
  **"Features I use"** picker that shields Bixby / Gemini / DeX / foldable / Samsung Pay packages.
- **Plan (Review)** before anything runs: what will change, protected/locked apps,
  dependency warnings. Nothing runs without confirmation.
- **Rewind** — snapshots and the action log; one-click restore.
- **Tune** — animation-scale tweaks (perceived speed only), RAM clean (short-lived),
  private DNS, cache trim and force-stop, with honest expectations.
- **Grandma Mode** — a five-step run for an old phone someone only uses for calls,
  messages and photos: choose a level, untick anything she uses, pick privacy changes,
  pick readability, then confirm. A hard never-touch set is derived from what the phone
  itself reports (dialer, SMS, launcher, keyboard, settings, system UI, camera, clock,
  gallery, accessibility, emergency). Everything is snapshotted first; the essentials
  are re-checked afterwards and put back automatically if anything went missing.
- **About** — who made it, the version, and links to GitHub, Buy me a coffee and
  Instagram. Links open in the system browser through a strict allowlist; the app never
  navigates away from itself.
- **Drop detection** — the main process watches the device list, so unplugging a phone is
  reflected in the UI within a few seconds.

## Safety

- **Locked system packages** (System UI, Samsung keyboard, Knox, Galaxy-AI voice, …) can
  never be selected or acted on — enforced in the main process, not just the UI.
- Unknown packages are **"unlisted: leave alone"** by default.
- Package names are validated (`/^[a-zA-Z0-9_.]+$/`) and commands run through
  `execFile` with an args array — **no shell strings**.
- A backup is always written before a change.
- An independent list (UAD-ng) is merged in at load time and can only **raise** a rating,
  never lower it. When it raises one, the action drops from *uninstall* to *disable*.
  The Map inspector shows where each rating came from and whether the two lists agree.
- Shipping entries are `verified: false`. The app never claims a package was tested on
  hardware unless that is recorded; provenance is shown instead.
- **Grandma Mode never removes an essential.** The protect set comes from the phone
  (`cmd role get-role-holders`, the default keyboard, enabled accessibility services)
  plus a fixed list, and it wins over every level and switch. It is independent of risk
  ratings, because the independent list calls the dialer "Expert".
- Only preinstalled (`system`) apps are candidates. An app the owner installed is never
  removed or disabled.
- Simplify records app-op modes and settings values as well as package state, so Rewind
  restores the whole change, not just the app list. `adb_enabled` is applied last on
  both run and restore.

> Removing system apps can break your phone. Use at your own risk. The app keeps
> locked packages protected, but always review the Plan screen.

---

## Setup (end user)

### 1. Install the app
Run the `Phone Optimizer Setup x.y.z.exe` installer (NSIS). ADB is bundled — you do
**not** need to install Android platform-tools yourself.

### 2. Install the phone's USB driver
On Windows 10/11 most phones work with the built-in driver. If the phone is not
detected:

- **Samsung**: install *Samsung USB Driver for Mobile Phones* from the Samsung
  developers download page, or let Windows Update fetch it.
- **Google/Pixel**: install the official USB driver from Google.
- **Xiaomi / OPPO / vivo**: install the vendor's USB driver.

### 3. Enable Developer options
On the phone: **Settings → About phone → tap "Build number" 7 times**.

### 4. Enable USB debugging
**Settings → System → Developer options → USB debugging → On**.
(Xiaomi also needs *USB debugging (Security settings)* for some operations.)

### 5. Plug in and allow
Connect the phone by USB. When the phone shows **"Allow USB debugging?"**,
tick *Always allow from this computer* and tap **Allow**.

The app's status bar shows `adb ● connected` and the phone serial once connected.
If it shows *unauthorized*, unplug/replug and accept the prompt again.

---

## Development

```bash
npm install
npm test                 # vitest (no phone needed, uses MockExecutor)
npm run start            # build main + renderer, then launch Electron
```

Force the mock executor (fake device, no phone):

```bash
# PowerShell
$env:PHONE_OPTIMIZER_MOCK=1; npm run start
```

### Build the installer

```bash
npm run build            # build:main + build:renderer + electron-builder
```

Output: `release/Phone Optimizer Setup x.y.z.exe` (NSIS).

### Layout

```
src/
  main/                 Electron main process (all ADB + persistence)
    adb/                AdbRunner (execFile, validated), locateAdb
    executors/          AdbExecutor, MockExecutor (DeviceExecutor impls)
    actions/            runPlan, restoreBackup
    store/              backup + action-log persistence
    db/                 package DB loader
  preload/              contextBridge API (window.phoneApi)
  renderer/             React UI
    ui/fonts/           bundled woff2 typefaces + OFL license texts
  shared/               types, parsers, riskEngine, safety, packageDb
data/packages.samsung.json   versioned package database
platform-tools/              bundled adb.exe + DLLs
```

### Package database

Entries are versioned JSON and can be updated without an app update. An external
list (e.g. UAD-ng's `uad_lists.json`) can be imported at runtime from the Apps →
"Features I use" panel; it is mapped into this schema and never copied into the repo.

---

## License

MIT (application code). Bundled Android platform-tools are © The Android Open
Source Project, licensed under the Apache License 2.0.

Bundled typefaces — Sora, Manrope, JetBrains Mono — are licensed under the SIL Open
Font License 1.1. They ship inside the app (`src/renderer/ui/fonts/`, latin subset,
variable weight) so the UI renders identically offline and never depends on fonts
installed on the machine. License texts are in the same folder.
