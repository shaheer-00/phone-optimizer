<div align="center">

<img src="build/icon-256.png" width="112" alt="Phone Optimizer icon">

# Phone Optimizer

**Debloat and tune an Android phone from a Windows PC — over ADB, no root.**

Review every change before it runs. Snapshot first, restore in one click.

[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-2B3138?style=flat-square)](#install-end-user)
[![No root](https://img.shields.io/badge/root-not%20required-3DDC97?style=flat-square)](#safety-model)
[![Built with](https://img.shields.io/badge/Electron%20%C2%B7%20React%20%C2%B7%20TypeScript-2B3138?style=flat-square)](#architecture)
[![Tests](https://img.shields.io/badge/tests-309%20passing-3DDC97?style=flat-square)](#development)
[![License](https://img.shields.io/badge/license-MIT-98A2AD?style=flat-square)](LICENSE)
[![Release](https://img.shields.io/github/v/release/shaheer-00/phone-optimizer?style=flat-square&color=3DDC97)](https://github.com/shaheer-00/phone-optimizer/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/shaheer-00/phone-optimizer/total?style=flat-square&color=2B3138)](https://github.com/shaheer-00/phone-optimizer/releases)

</div>

![Phone Optimizer — Map screen, dark theme](docs/screenshots/03-map.png)

> **[Download the latest release »](https://github.com/shaheer-00/phone-optimizer/releases/latest)**
> — Windows installer, ADB bundled, no root required. See [CHANGELOG.md](CHANGELOG.md).

---

## What it is

Phone Optimizer drives your phone through ADB — the same channel Android Studio uses —
behind a careful interface. It reads what is installed, rates each package by how risky it
is to remove, and refuses to run anything until you have seen exactly what will happen.
Every action writes a snapshot to your PC first, so nothing is one-way.

No root. No telemetry. No cloud. Backups and the action log stay in your local app-data
folder; device data is never sent anywhere.

| | |
|---|---|
| **See what is really on the phone** | Every package, system and user, with a risk badge and a plain-language description. |
| **Remove bloat safely** | Uninstall-for-user or disable, gated by a Plan screen that lists protected apps and dependency warnings. |
| **Find what is draining it** | Battery per app, screen time, permission census and wake locks, read from the device. |
| **Fix a slow old phone** | Six-step wizard: diagnose, background, screen, graphics, network, storage — each row states what it gains **and what it costs**. |
| **Set up a phone for someone who only wants calls and photos** | Grandma Mode removes and disables what they will not use, then re-checks the essentials afterwards and puts back anything missing. |
| **Undo anything** | Rewind lists every snapshot; one click turns those apps back on. |

---

## Screens

### Connect

The landing screen. Plug in the phone, accept the **Allow USB debugging** prompt, done.
Several phones attached? Pick one by its real serial. Wireless debugging is built in —
enter the host, port and the 6-digit pairing code the phone shows.

![Connect screen](docs/screenshots/01-connect.png)

### Pulse

Live numbers read from the phone each time — RAM, storage, battery, battery temperature.
A value that cannot be read shows `—` and *unavailable*. Nothing is estimated or filled
in, and a mock device says so on screen.

![Pulse screen](docs/screenshots/02-pulse.png)

### Map

Every installed app, searchable and filterable, with suggestions for what is safe to go
and a detail pane showing the description, dependencies, **where the rating came from**,
and whether a second independent list agrees.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/03-map.png" alt="Map screen, dark theme"></td>
<td width="50%"><img src="docs/screenshots/10-map-light.png" alt="Map screen, light theme"></td>
</tr>
<tr>
<td align="center"><sub>Dark</sub></td>
<td align="center"><sub>Light</sub></td>
</tr>
</table>

### Analyse

Read-only. Battery used per app, screen time, permission census, wake locks, and a
"Worth checking" panel that flags apps combining patterns dangerous apps share —
sideloaded *and* holding sensitive access. It is explicitly not a malware verdict, and
the screen says so.

![Analyse screen](docs/screenshots/04-analyse.png)

### Grandma Mode

Five steps: level, apps, privacy, screen, review. A **hard never-touch set** is derived
from what the phone itself reports — dialer, SMS, launcher, keyboard, settings, system UI,
camera, clock, gallery, accessibility, emergency — and it wins over every level and every
tick. After a run the essentials are re-checked and any missing one is restored.

![Grandma Mode, apps step](docs/screenshots/05-grandma.png)

### Slow Phone

Six steps ending in a review of exactly what will change: storage and wake-lock diagnosis,
background activity, screen, graphics renderer, network, storage maintenance.

![Slow Phone, diagnosis step](docs/screenshots/06-slow-diagnose.png)

Every switch carries its trade-off in the same line — *"The single biggest battery saving
on an old phone · Costs: Background sync and step counters may stall."*

![Slow Phone, background step](docs/screenshots/06-slow.png)

### Tune

Motion scales (perceived speed only — the screen says so), live RAM, Private DNS with
one-click AdGuard/Quad9, cache trim and force-stop. Every card is honest about how long
the gain lasts.

![Tune screen](docs/screenshots/07-tune.png)

### Rewind

Every change saves a snapshot first. Pick one to turn its apps back on. The action log
records each command with its result and timestamp.

![Rewind screen](docs/screenshots/08-rewind.png)

### About

Version, mock/ADB status, and links that open in your normal browser through a strict
allowlist — the app never navigates away from itself.

![About modal](docs/screenshots/09-about.png)

> All screenshots above are captured from the app running on its built-in **mock device**,
> so no phone was attached. The status bar prints `adb mock · no phone attached` in-app
> too — the app never pretends a mock is a real device.

---

## Safety model

This app can make a phone unusable if used carelessly. It is built to prevent that.

- **Locked packages are untouchable.** System UI, the Samsung keyboard, Knox, Galaxy-AI
  voice and friends are blocked in the **main process**, not merely greyed out in the UI.
- **Nothing runs unreviewed.** Selections go to a Plan screen first: what will change,
  which apps are protected, which have dependents installed. Confirmation is required.
- **Snapshot before action.** A JSON backup (serial, time, package states) is written to
  the app-data folder before every change and is restorable in one click from Rewind.
- **No shell strings, ever.** Commands go through `execFile` with an args array, after
  package names pass `/^[a-zA-Z0-9_.]+$/`.
- **Unknown means untouchable.** A package missing from the database is labelled
  *unlisted: leave alone*.
- **Ratings only ever get stricter.** An independent list (UAD-ng) is merged at load time
  and may raise a package's risk, never lower it. When it does, the suggested action drops
  from uninstall to disable. Provenance is shown in the inspector.
- **The owner's own apps are never candidates.** Only preinstalled system packages can be
  removed or disabled.
- **No invented claims.** Shipping entries carry `verified: false`. The app shows where a
  rating came from rather than implying it was tested on your model.

> Removing system apps can break a phone. The guard rails are real, but read the Plan
> screen every time.

---

## Install (end user)

**[Get the latest installer from GitHub Releases »](https://github.com/shaheer-00/phone-optimizer/releases/latest)**

1. **Run the installer** — `Phone Optimizer Setup x.y.z.exe` (NSIS, per-user install).
   ADB is bundled; you never install platform-tools yourself.
2. **USB driver** — Windows 10/11 usually works out of the box. If the phone is not
   detected, install the vendor driver:
   - **Samsung** — *Samsung USB Driver for Mobile Phones*
   - **Google / Pixel** — the official Google USB driver
   - **Xiaomi / OPPO / vivo** — the vendor's USB driver
3. **Developer options** — Settings → About phone → tap **Build number** seven times.
4. **USB debugging** — Settings → System → Developer options → **USB debugging** on.
   (Xiaomi also needs *USB debugging (Security settings)* for some operations.)
5. **Plug in and Allow** — tick *Always allow from this computer*, tap **Allow**.

The status bar along the bottom shows `adb ● connected` and the serial once the phone is
ready. If it reads *unauthorized*, unplug and replug, then accept the prompt again.

---

## Development

```bash
npm install
npm test            # 309 tests — no phone needed, uses the mock executor
npm run lint        # tsc --noEmit
npm run start       # build main + renderer, launch Electron
```

Force the mock device (fake phone, no hardware):

```powershell
$env:PHONE_OPTIMIZER_MOCK=1; npm run start
```

Build the installer:

```bash
npm run build       # build:main + build:renderer + electron-builder
# output: release/Phone Optimizer Setup x.y.z.exe
```

Regenerate the README screenshots — Playwright is picked up from the project or the npx
cache, and the run uses a throwaway profile so no real phone serial leaks into the images:

```bash
npm run shots        # output: docs/screenshots/*.png
```

### Architecture

```
src/
  main/                 Electron main process — every ADB call lives here
    adb/                AdbRunner (execFile, validated args), locateAdb
    executors/          AdbExecutor + MockExecutor (DeviceExecutor impls)
    actions/            runPlan, restoreBackup, grandma, slow
    store/              backup + action-log persistence
    db/                 package DB loader, UAD merge/update
  preload/              contextBridge API (window.phoneApi, channel allowlist)
  renderer/             React UI — no Node, no ADB
  shared/               types, parsers, riskEngine, safety, protect, packageDb
data/packages.samsung.json   versioned package database
platform-tools/              bundled adb.exe + DLLs
```

The renderer is UI only; it calls typed IPC channels and the main process owns
validation, safety gates and persistence. `DeviceExecutor` is the seam between app logic
and Electron, so a future Shizuku / on-device executor never touches the UI.

### Package database

Entries are versioned JSON and can be updated without an app release. An external list
(e.g. UAD-ng's `uad_lists.json`) can be imported at runtime from the Apps → "Features I
use" panel; it is mapped into this schema and merged, never copied into the repo. When the
two lists disagree, the stricter rating wins and the UI shows both.

---

## Credits & license

Application code: **MIT** — see [LICENSE](LICENSE). Third-party components and their
licenses are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md):

- Bundled **Android platform-tools** — © The Android Open Source Project, Apache License 2.0.
- Bundled typefaces **Sora**, **Manrope**, **JetBrains Mono** — SIL Open Font License 1.1,
  shipped inside the app (latin subset) so the UI renders identically offline. License
  texts live in `src/renderer/ui/fonts/`.
- Package ratings cross-checked against **[UAD-ng](https://github.com/Universal-Debloater-Alliance/universal-android-debloater-next-generation)**
  (GPL-3.0). Its data is imported at runtime and mapped, not redistributed here.

Built and maintained by [Shaheer](https://github.com/shaheer-00/).
