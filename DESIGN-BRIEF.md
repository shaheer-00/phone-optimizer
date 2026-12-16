# Phone Optimizer — Design Brief

A complete description of the app for a designer/design tool to redesign its UI.
Everything below reflects the **shipped** app (Electron + React desktop app for Windows).

---

## 1. What the product is

**Phone Optimizer** is a Windows desktop app that connects to an **Android phone over USB** using ADB
(no root) and helps the user:

1. Identify the connected device.
2. See every installed app with a **risk rating** (safe / caution / expert / locked).
3. Safely **remove or disable** bloatware, with an automatic **backup** and one-click **restore**.
4. Do light maintenance: **RAM clean**, **animation-speed tweaks**, **cache clear**, **force-stop**.
5. Set **Private DNS** (device-wide, no root) for encrypted/filtered DNS.

It is a *utility*, not a game: dense, technical, trustworthy. The user can genuinely break their
phone, so the UI must convey **confidence, warning, and reversibility**.

### Who uses it
- Tech-savvy Android owners debloating a new phone (often Samsung).
- People following a guide who are nervous about breaking something.
- Not for casual users who don't know what a "package" is.

### Core promise in the UI
- "We tell you the truth about risk."
- "Nothing happens without your confirmation."
- "You can always undo it (backup)."

---

## 2. Platform & window constraints

- **Electron desktop app, Windows.** Dark UI only.
- **Window: 1280 × 800 default**, resizable, **min 960 × 640**.
- **Frameless window with a custom title bar** (we draw the title bar ourselves):
  - Left: app icon + "Phone Optimizer".
  - Right: minimize `−`, maximize `□`, close `✕` buttons.
  - The bar is draggable.
- **Layout shell** (see §4): title bar (top) → body (sidebar + content) → status bar (bottom).

---

## 3. Design tokens (exact values in use)

```
Window background      #14171A
Title bar / sidebar    #101316
Panels / cards         #1A1E22
Borders                #2B3138
Text (primary)         #E6EAEE
Text (muted)           #98A2AD
Accent (primary)       #3DDC97   (green)
Danger                 #C8323A   (red)
Caution/amber          #F5C542
Risk "locked" text     #FF6B6B
Radius                 8px (cards), 6px (buttons/inputs), 10–20px (pills)
Sidebar width          228px
Status bar height      28px
Title bar height       40px
```

- **Contrast:** minimum **4.5:1** for all text.
- **Fonts:**
  - UI text: **Segoe UI** (system sans).
  - **Monospace: Cascadia Mono / Consolas** used ONLY for: package names, numbers, table headers, risk badges, and the status bar.
- **Line SVG icons**, stroke width **1.7**, no fills.

### Risk badge style (dark pills)
| Risk | Meaning | Color |
|---|---|---|
| `safe` | fine to remove | green |
| `caution` | removing may affect something | amber |
| `expert` | for people who know what they're doing | red |
| `locked` | protected system app, can never be removed | red (brighter `#FF6B6B`) |
| `unlisted` | not in database — leave alone | neutral/gray |

---

## 4. Global shell

```
┌───────────────────────────────────────────────────────────────────────┐
│ [icon] Phone Optimizer                          [−] [□] [✕]           │  title bar 40px
├──────────────┬────────────────────────────────────────────────────────┤
│ ▸ Dashboard  │                                                        │
│ ▸ Apps       │                    CONTENT AREA                        │
│ ▸ Speed      │                 (per screen, see §5)                   │
│ ▸ Storage    │                                                        │
│ ▸ Privacy    │                                                        │
│ ▸ Backups    │                                                        │
│ ▸ Settings   │                                                        │
│              │                                                        │
│ ┌──────────┐ │                                                        │
│ │ serial   │ │   ← device card pinned to sidebar bottom               │
│ │ adb ●conn│ │                                                        │
│ └──────────┘ │                                                        │
├──────────────┴────────────────────────────────────────────────────────┤
│ adb ● connected | serial RZCW71C16TT | adb v… | db v1 (32) | backup:  │  status bar 28px (mono)
│ ready | 0 actions logged                                              │
└───────────────────────────────────────────────────────────────────────┘
```

- **Sidebar (228px):** seven nav items, each = line icon + label. Active item is filled with the
  **accent green** and dark text. Bottom holds a small **device card**: the serial (mono) and an
  `adb ● connected` badge.
- **Status bar (bottom, mono, 11px):** one-line live state:
  `adb ● connected  |  serial [SERIAL]  |  adb v…  |  db v[VERSION] (n entries)  |  backup: ready  |  N actions logged`.
  Shows `● connected` (green dot) or `○ no device / ○ unauthorized / ○ offline` (red dot).

**Known gap to solve in redesign:** "Connect" is the first-run screen but is **not** in the sidebar,
so once you leave it you can't navigate back. A designer should decide how to re-reach it
(e.g. click the device card, or add a Connect entry when disconnected).

---

## 5. Screens

### 5.1 Connect
Purpose: get the phone connected. First thing a new user sees.

Layout: two columns.
- **Left: three numbered setup steps**, each a card with a round numbered badge (accent ring):
  1. "Enable Developer options" — *Settings → About phone → tap Build number 7 times.*
  2. "Enable USB debugging" — *Developer options → USB debugging → On.*
  3. "Plug in & tap Allow" — *Connect USB, then tap "Allow" on the phone RSA prompt.*
- **Right: a "Waiting for device…" panel**:
  - Heading changes with state: "Waiting for device…", "Device found (connected)", "Device found (unauthorized)".
  - Live status text (e.g. "Device connected", "Unauthorized — tap 'Allow' on the phone, then rescan", "No device detected", "ADB not available").
  - Serial shown in mono when a device is seen.
  - Amber help text when unauthorized: "The phone detected a new computer. On the phone, tap 'OK'…".
  - Buttons: **Rescan devices** (primary), plus links "Use Wireless debugging instead" and "Open full setup guide".

States to design: **no device**, **unauthorized**, **offline**, **connected**, **multiple devices**, **adb missing**.

---

### 5.2 Dashboard
Purpose: at-a-glance device summary + quick actions.

Layout: left device panel (300px) + right column.
- **Device card (left):** big device name ("Galaxy S23 Ultra"), then label/value rows:
  Model, Brand, Android (`16 (SDK 36)`), One UI, Serial. A connection line with a status dot.
  A **Scan apps** button.
- **Right: four meters** in a 2×2 grid: **RAM, Storage, Battery, Temperature**.
  Each meter = title + big mono value + a thin horizontal fill bar (accent green).
  *(Currently these show placeholder values until real metrics are implemented — design them to hold a value + percentage + bar.)*
- **Quick actions row:** Scan apps, Clean RAM, Speed tweaks, Backup now.
- **Recommended clean-up card:** short summary + a **Review** button.

---

### 5.3 Apps (the core screen)
Purpose: browse installed apps, classify risk, select what to remove/disable.

Layout: toolbar → body (table + detail pane) → bottom action bar.

**Toolbar:** search input ("Search apps…"), filter chips **All / User / System / Safe / Caution / Expert**,
and a **"Features I use (n)"** button that opens a panel.

**Features-I-use panel:** checkboxes for **Bixby, Gemini, Samsung DeX, Foldable screen, Samsung Pay**.
Checking a feature **protects** matching apps: they get an "in use" tag and their checkbox is disabled.
Also shows DB info line ("db v1 · 32 entries · source …") and an **Import external list…** button.

**Table columns:** checkbox · App (name + tags) · Package (mono) · Risk badge · Needed by.
Row tags: `LOCKED`, `in use`, `disabled`. Locked rows have a disabled checkbox.
Clicking a row selects it (highlight with accent left-edge) and populates the detail pane.

**Detail pane (right, 340px):** for the selected app: name, package (mono), risk badge, "action: uninstall/disable",
system/user, disabled; description; **Depends on** list; **Needed by** list (warning color);
**Feature tags** as pills; warning boxes for *Locked*, *Protected (feature in use)*, *Depended on by N apps*.
Empty state: "Select an app to view details."

**Bottom bar:** left "N selected · M locked skipped · protecting K"; right buttons
**Disable instead** and **Remove N apps** (danger-styled) → both navigate to Review.

Filters to design: each risk, system vs user, disabled. Search should match name + package.
Empty state: "No packages match."

---

### 5.4 Review (the safety checkpoint)
Purpose: show exactly what will happen, then confirm. **Nothing runs before this.**

Layout: two columns + footer.
- **Left:** "Review changes" heading, subtitle "Nothing runs until you confirm. Locked apps are never touched."
  A list of planned changes: app name, package (mono), risk badge, action (`uninstall` / `disable`).
  Then checkboxes: **"Save a backup first"** (checked; note: backup is mandatory in this build),
  **"Reboot when done"**.
- **Right panel "Protected":** explains kept features/locked apps are never removed; lists locked
  apps and any **rejected** items with their reason (e.g. "locked system package", "required by a feature you use").
  Below it, if present, a **Dependency warnings** block (red) like "com.base needed by com.dep".
- **Footer:** **Cancel**, and the confirm button (**Remove** / **Disable**) which is disabled
  while running or when there's nothing to change.

**States:** building the plan ("Building plan…"), ready, running ("Running…"), **Done** (see below), error.

**Done state:** replaces the screen after running. Heading "Done", subtitle "X/Y actions succeeded · backup <id>".
List of results with per-item ok/fail/skip and the error text. A backup panel ("Saved as <id>. Restore from the Backups screen.")
and a **Back to Apps** button.

---

### 5.5 Speed
Purpose: animation tweaks + RAM clean, with honest expectations.

Layout: main column + right info panel.
- **Animation speed** panel: note that lower scales make the phone *feel* snappier but don't make it
  actually faster. Three rows (**Window animation, Transition animation, Animator duration**),
  each with chips **Default (1×) / Faster (0.5×) / Off (0×)**. An **Apply** button.
- **RAM** panel: note that cleaning is short-lived (Android refills memory and restarts apps).
  A **Clean RAM now** button.
- **Right panel "Honest expectations":** animation scaling changes perceived not real speed; RAM
  cleaning is temporary; no root = no kernel tweaks.

---

### 5.6 Storage
Purpose: cache clear + force-stop.
- **Cache** panel: **Clear caches** button; note it frees space now but caches refill, and no app data/settings are touched.
- **Stop a running app** panel: a dropdown of user apps + **Force stop** button.
- Right panel "What this does": bullets on cache safety, force-stop vs uninstall, repeat clears normal.

---

### 5.7 Privacy
Purpose: privacy controls + data transparency.
- **Private DNS (device-wide, no root)** panel: encrypted DNS, optionally with a filtering resolver
  (blocks ads/trackers). Mode chips **Off / Automatic / Hostname**. When "Hostname": a text input +
  quick presets (AdGuard, Quad9). **Apply** button. Reads the current device setting. Requires a connected phone (shows "connect a phone first").
- **Your data stays on this PC** panel: no network backend, no telemetry, no ads, local JSON files.
- **Stored on disk** panel: data-folder path (mono), backup count, log entries, **Clear action log**.
- Right panel "What is possible without root": Private DNS = yes; **hosts-file ad blocker (AdAway-style) = needs root or a VPN app, not here**.

---

### 5.8 Backups
Purpose: see and restore backups + action log.
- Left: heading "Backups" + **Backup now** button; a table: Backup id (mono), Device, When, Packages, **Restore** button per row.
- Right: **Action log** feed (mono, compact): `✓ action pkg` green / `✗ action pkg` red + error.
- Empty states: "No backups yet.", "No actions this session."

---

### 5.9 Settings
Purpose: configuration + about.
- **Connection** panel: ADB mode (Real ADB / Mock), ADB path (mono).
- **Package database** panel: Version, Entries, Updated, Source (mono), warnings, **Import external list…**.
- **About** panel: App version, Platform, note "ADB is bundled with the app."

---

## 6. Interaction flows

```
Connect ──(device connected)──▶ Dashboard / Apps
Apps ──(select apps)──▶ [Remove / Disable] ──▶ Review ──(confirm)──▶ run
                                              │
                                              ├─ backup written automatically
                                              └─ Done ──▶ Back to Apps
Backups ──(Restore)──▶ re-enables packages from a saved backup
```

Locked packages are **never** selectable, in any path (UI, presets, scripts) — enforced in the backend.

---

## 7. Data the UI displays (for realistic mock content)

- **Device:** serial (e.g. `RZCW71C16TT`), model (`Galaxy S23 Ultra` / `SM-S918B`), brand (`samsung`),
  Android (`16`, SDK `36`), One UI (`80100` → shown as "80100" raw), state (connected/unauthorized/offline).
- **Package example rows:**
  - `com.samsung.android.honeyboard` — "Samsung Keyboard" — **locked** — "Removing can bootloop devices that use DeX."
  - `com.samsung.android.app.spay` — "Samsung Pay" — **caution** — tag `samsung-pay`.
  - `com.samsung.android.app.spage` — "Bixby Home" — **safe**.
  - `com.android.systemui` — "System UI" — **locked**.
  - `com.google.android.apps.bard` — "Google Gemini" — **caution**.
  - `com.facebook.katana` — "Facebook" — **safe**.
  - Many packages are `unlisted` (no data) → "leave alone".

---

## 8. Design constraints & principles

- **Dark, technical, calm.** Dense data is fine; clutter is not. This is a power tool.
- **Risk must be instantly legible.** Color + badge + text, never color alone.
- **Never imply a destructive action is safe.** Locked/blocked states must look inert, not just gray.
- **Reversibility is a feature** to surface (backups, restore).
- **Honesty over hype** for speed/RAM/cache features.
- **Keyboard + mouse** desktop conventions (no touch targets needed, but keep hit areas generous).
- **Long package names** must not break layout (mono, truncate with tooltip, or wrap).
- Contrast ≥ 4.5:1 everywhere.
- Empty / loading / error / disconnected states matter as much as the happy path.

---

## 9. What to redesign (the ask)

Redesign the full UI while keeping the **information architecture** and **safety semantics** above.
You may improve: visual hierarchy, spacing, the table/detail-pane relationship, badge system,
meter design, empty states, the Connect first-run experience, and how the status bar and device card communicate state.
Keep it a dark, professional Windows desktop utility with the token palette as a starting point
(you may refine it, but keep the accent-green + danger-red risk language).
