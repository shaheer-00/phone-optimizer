# Grandma mode — aggressive simplification for an elderly person's old phone

Date: 2026-12-14
Status: awaiting approval
Revision 2 — incorporates the builder-check review.

## Intent

One guided pass that turns an old, slow Android phone into a phone an elderly
person can actually live with: far fewer apps, no background noise, sensible
privacy defaults, and a readable screen. The person doing the work is the
younger relative with the laptop; the person using the phone is not the user of
this app.

Why this is worth doing carefully: the failure that matters is not "the phone is
still slow". It is "Grandma can no longer call an ambulance", "her bank's OTP
SMS never arrives", or "the keyboard is gone so she cannot type her PIN".

## Who it is for

- A **brand-agnostic** old Android phone. No fixed list of Samsung package ids
  can be assumed. Anything specific to one OEM must come from the phone itself.
- An owner with minimal needs: calls, messages, camera, photos, maybe one or two
  apps (WhatsApp, a bank app). Settings are chosen by the relative, not the owner.

## Goals

1. Remove or disable the largest safe set of **preinstalled** apps the phone will
   tolerate, with an honest, itemised review before anything runs.
2. Make it impossible for this feature to remove the phone's ability to place
   calls, send/receive SMS, reach a launcher, or type — even when the package
   database says otherwise.
3. Give a privacy guard that changes real, reversible Android state (app
   permissions, background execution, unknown-app installs, DNS), not a page of
   advice.
4. Apply a small set of readability/performance settings in the same run.
5. End in a state that is verifiable: re-check the essential roles afterwards and
   self-heal if anything essential disappeared.
6. Everything this feature changes is recorded in one snapshot and can be undone
   from Rewind — packages, privacy modes and settings alike.

## Non-goals

- Root, Magisk, custom ROMs, bootloader unlocking.
- Setting a PIN, lock screen, emergency contact or accessibility shortcut — ADB
  cannot do these reliably, and pretending otherwise would be dishonest.
- Freeing storage by deleting personal data (photos, downloads, caches of
  personal files). Only `pm trim-caches` is used.
- Amphetamine-level tweaks (task killers, "RAM boosters") that don't hold.
- Working below Android 8.0 for the privacy guard (debloat and settings still work).

## Anti-goals — what would make this a failure even if it "works"

- Removing dialer, SMS, telephony provider, launcher, keyboard, settings, system
  UI, package installer, permission controller, SIM toolkit, cell broadcast
  (emergency alerts), or emergency calling on any phone.
- Removing camera, gallery/photos, or clock/alarm — the three apps an elderly
  owner most often actually uses.
- Removing an app the owner installed herself (bank, WhatsApp, a game).
- Leaving the phone in a state where the relative cannot tell it went wrong.
- Silently skipping a step and reporting success.
- A preset that removes more on an unfamiliar brand because it never asked the
  phone what its essentials are.

## Constraints

From the project's own rules (CLAUDE.md), all still binding:

- All ADB in the main process; renderer is UI only, through typed preload IPC.
- `execFile` with argv arrays. Never a shell string. Validate every value before
  it reaches argv.
- Locked packages are never selectable; the safety gate is enforced in the main
  process, not the UI.
- Backup written before any change; every action logged with timestamp and result.
- Review screen before anything runs; nothing runs without confirmation.
- Honesty in the UI: state what is not done, not just what is.

New constraints discovered while designing:

- The package database (UAD) rates `com.android.dialer` **Expert**,
  `com.samsung.android.dialer`/messaging/contacts/`com.android.emergency`
  **Advanced**. A risk-allowlist-based preset would remove them. Therefore the
  protect set must be independent of risk and must win unconditionally.
- The ADB layer currently has no `appops`, `pm revoke`, `pm enable`, or role
  lookup. These must be added with the same validation discipline as existing verbs.
- Only **system** packages are eligible for removal or disabling. User-installed
  apps are never candidates, so the owner's own bank/WhatsApp/game cannot be
  touched by any level. They *can* receive privacy changes, which is where the
  risk of breaking them is, so those rows are explicit and off by default.

## Approaches considered

**A. One guided run (chosen).** Level + Play switch + privacy items + setup
items produce a single plan, one snapshot, one confirm, one run, then a
verification step. One undo, one restore point; the review is bigger but
everything is visible together.

**B. Three separate passes** (debloat, privacy, setup). Lower blast radius per
step; three snapshots and three confirmations, and a half-finished state is easy
to walk away from.

**C. Fixed "nuke" preset.** Rejected: with an unknown brand this is the design
that deletes a stranger's dialer.

A was chosen because the real hazard is stranding the owner, and the mitigation
that matters is a device-derived protect set plus a post-run self-check — not
splitting the run.

## Design

### 1. The protect set is derived from the device, not from a list

Resolved before anything else, from the connected phone:

| Fact | Source |
|---|---|
| Default dialer, SMS app, launcher, browser | `cmd role get-role-holders android.app.role.DIALER / SMS / HOME / BROWSER` (API 29+) |
| Fallback for older phones | `cmd package resolve-activity --brief -a android.intent.action.DIAL` / `...SMS` / `...MAIN`+category HOME, then `dumpsys package <pkg>` to read the resolved component's package |
| Keyboard | `settings get secure default_input_method`, take the package before `/` |
| Accessibility services in use (TalkBack etc.) | `settings get secure enabled_accessibility_services` |

Fixed deny list, matched against installed packages. Every id here is protected
regardless of level, switch, rating, or whether it is currently in use:

```
# telephony / emergency
com.android.dialer              com.samsung.android.dialer      com.google.android.dialer
com.android.server.telecom      com.android.incallui            com.samsung.android.incallui
com.android.mms                 com.samsung.android.messaging   com.google.android.apps.messaging
com.android.contacts            com.samsung.android.app.contacts com.android.providers.contacts
com.android.phone               com.android.providers.telephony com.android.emergency
com.android.stk                 com.android.cellbroadcast*
# system surface
com.android.settings            com.android.systemui            com.android.packageinstaller
com.google.android.packageinstaller                             com.android.permissioncontroller
com.google.android.permissioncontroller                         com.android.shell
com.android.bluetooth           any id containing .wifi
# input
com.android.inputmethod.latin   com.google.android.inputmethod.latin
com.samsung.android.honeyboard
# the owner's everyday apps
com.android.camera*             com.sec.android.app.camera       com.google.android.GoogleCamera
com.samsung.android.camera*     com.android.deskclock            com.sec.android.app.clockpackage
com.google.android.deskclock    com.samsung.android.app.clock
com.android.gallery3d           com.sec.android.gallery3d        com.samsung.android.gallery
com.google.android.apps.photos
# accessibility — protected even when not yet enabled, because enabling TalkBack
# is one of the manual checklist items
com.google.android.marvin.talkback                              com.samsung.android.accessibility.talkback
# security
com.samsung.android.kgclient    com.sec.enterprise.knox*
```

Protect set = fixed deny list ∩ installed, ∪ role holders, ∪ IME, ∪ enabled
accessibility packages.

**Dependents.** A package that another installed package declares a dependency on
is never uninstalled. The data exists for both sources: the local DB and every
UAD entry (`dependencies` / `neededBy`, already parsed and unioned by
`mergeIndex`). Trinly unlisted packages carry no dependency data — and those are
never touched, so the gap cannot cause a removal.

### 2. Eligibility and the editability of the review

A package is a removal/disable candidate only when **all** hold:

- `system === true` (user-installed apps are out of scope entirely)
- installed, not already disabled
- not in the protect set
- has a DB or UAD rating that the chosen level accepts
- for uninstall: no installed dependent

Every row in the review's remove and disable groups is **individually untickable**,
defaulting to what the level chose. Nothing is removed because a level said so if
the relative has unticked it. This is the escape hatch for the preinstalled app
she does use that no protect list can know about (Samsung Notes, a carrier app).

### 3. Levels

| | Gentle | Standard | Aggressive |
|---|---|---|---|
| UAD `Recommended` (= safe) | uninstall | uninstall | uninstall |
| UAD `Advanced` (= caution) | — | disable | disable |
| UAD `Expert` | — | — | disable |
| Has an installed dependent | skip | skip | disable |
| Google Play switch off | Google extras only | Google extras only | Google extras only |
| Google Play switch on | — | — | Play Store + GMS + GSF disabled, Play Protect stops updating (stated in review) |

Anything disabled instead of uninstalled is reversible without a snapshot;
anything uninstalled is restored by `cmd package install-existing`.

### 4. Play Services switch

A boolean in the review, default **off** (keep Play Services). Turning it on adds
`com.google.android.gms`, `com.android.vending`, `com.google.android.gsf` — and
only those — to the *disable* list (never uninstall: leaving them installed means
re-enabling is one command and the phone can be revived without a PC). The review
states exactly what breaks: no app installs or updates, push notifications stop
for most apps, some banking apps refuse to launch, Play Protect stops updating.

### 5. Privacy guard

New ADB verb, allowlisted on both sides:

```
cmd appops set <package> <OP> <allow|deny|ignore>
```

`OP` is restricted to a fixed set:
`FINE_LOCATION`, `COARSE_LOCATION`, `CAMERA`, `RECORD_AUDIO`, `READ_CONTACTS`,
`READ_SMS`, `READ_CALL_LOG`, `POST_NOTIFICATION`, `REQUEST_INSTALL_PACKAGES`,
`RUN_ANY_IN_BACKGROUND`, `SYSTEM_ALERT_WINDOW`.
Mode is restricted to `allow|deny|ignore`. Package name via the existing
validator. No free-form strings reach argv.

Rows, each with a toggle:

1. **Background restriction** — `RUN_ANY_IN_BACKGROUND ignore` for every kept
   third-party app the user does not tick as "must notify me". Default: off for
   all, because delayed notifications are the most likely complaint.
2. **Strict permissions preset** — `deny` location, camera, microphone, contacts,
   SMS and call log for kept third-party apps, except packages the user marks as
   needed (camera app, maps, the messaging app). One click, fully listed before
   it runs.
3. **Block app installs** — `REQUEST_INSTALL_PACKAGES deny` for **every kept
   non-system package, plus the default browser**. Deliberately not limited to
   "file managers": there is no file-manager role to query, so a fixed guess could
   miss the one that matters. Denying it for all user-installed apps means no
   downloaded APK can be installed by anything she might tap, which is the
   anti-scam measure that matters most here.
4. **Private DNS** — reuse the existing `private_dns_mode=hostname` /
   `private_dns_specifier=dns.adguard-dns.com` setting from Tune, with the same
   honesty note (it filters known ad/tracker domains; it is not a VPN).
5. **Turn off USB debugging** — `settings put global adb_enabled 0` as the final
   action, opt-in, default **on**. The result screen warns that restoring from
   this PC later requires re-enabling USB debugging on the phone first
   (Developer options), and Rewind prints the same warning above any restore.

Honest limits, printed in the section: this changes per-app Android state; it
does not firewall the device, does not stop the OS or Google Play from
contacting their servers, and cannot revoke permissions from apps the user has
already granted something the OS does not expose as an app-op.

If `cmd appops` is unavailable (Android < 8), the whole section is disabled with
one line explaining why, rather than silently skipped.

### 6. Setup changes

Applied through the existing validated `settings put` path:

- `system/font_scale` — 1.0 / 1.15 / 1.3, chosen as a big / bigger / biggest chip,
  with a live preview line of sample text.
- `global/window_animation_scale`, `transition_animation_scale`,
  `animator_duration_scale` — 0.5 by default (not 0: on an old phone zero
  animation makes the UI feel broken), with an "off" chip.
- `system/screen_off_timeout` — 60000 offered alongside the current value.
- Private DNS as above, when privacy is enabled.

Everything else the relative must do on the phone is listed as a **manual
checklist** with checkboxes that hold no ADB action and say so: set a PIN, save
an emergency contact, enable TalkBack if needed, sign into Google. Claiming these
were done would be a lie.

### 7. Snapshot and undo (schema v2)

The promise in Goal 6 is "everything we change can be undone", so the snapshot
must hold more than package state. `BackupRecord` gains an optional
`grandma?: {...}` block; older backups without it stay valid and restorable.

Recorded before the first change:

- every installed package with its enabled state (as today)
- `essentials`: role packages + IME, so Rewind can show which phone a snapshot
  belongs to
- `appOps`: for each `(package, op)` about to change, the prior mode as read by
  `cmd appops get <pkg> <op>` (missing/unreadable → recorded as `unknown`, and
  the UI says so rather than pretending it can restore it)
- `settings`: prior value of every key about to change
  (`font_scale`, the three animation scales, `screen_off_timeout`,
  `private_dns_mode`, `private_dns_specifier`, `adb_enabled`)

Restore (Rewind) then:

1. `pm enable` every package the snapshot shows enabled but the phone shows
   disabled — new `enable` verb; `install-existing` alone does not clear
   `disable-user` reliably across OEMs.
2. `install-existing` every package in the snapshot that is no longer installed.
3. Re-apply recorded app-op modes (`unknown` ones are skipped and listed).
4. Re-apply recorded settings values.
5. Re-run the essentials check and report the result.

Order matters: packages first, then the settings that could remove our own access
(`adb_enabled`) last.

### 8. Verification and self-heal

Immediately after the run, re-resolve the essentials:

- DIAL role holder present?
- SMS role holder present?
- HOME role holder present?
- Default IME present?

If any is missing, the app **automatically re-installs it** from the snapshot
(`cmd package install-existing <pkg>`) and shows a red panel naming exactly what
was restored. If the launcher is gone, the app says plainly: the screen may be
black until the restore finishes, keep the phone connected. This runs before the
run is reported as successful — there is no "done" screen that has not passed
this check.

### 9. Module layout

New pure code, all testable without a phone:

```
src/shared/protect.ts        resolveProtectSet(facts) + FIXED_DENY patterns
src/shared/grandma.ts        buildGrandmaPlan(packages, index, protect, opts)
                             → { removals, disables, skipped[], privacy[], setup[] }
src/shared/appops.ts         APP_OP_RE allowlist + mode type + validation
```

New ADB surface in `AdbRunner`, mirrored in `DeviceExecutor`, `AdbExecutor`,
`MockExecutor`:

```
getRoles(): Promise<{ dialer?: string; sms?: string; home?: string; browser?: string }>
getDefaultIme(): Promise<string | null>
getAccessibilityPackages(): Promise<string[]>
getAppOp(pkg, op): Promise<'allow'|'deny'|'ignore'|'default'|'unknown'>
setAppOp(pkg, op, mode): Promise<ExecResult>
enable(pkg): Promise<ExecResult>
hasAppOps(): Promise<boolean>            // probes once, cached in main
```

IPC: `grandma:preview`, `grandma:run`, `grandma:verify`, each taking a serial and
the chosen options. The main process re-derives packages and the protect set on
`run` — it never trusts the renderer's list, exactly as `plan:run` does today.

### 10. UI

New screen **Simplify**, reachable from the dock, only meaningful with a phone
connected:

```
Simplify for Grandma
Level   ( Gentle ) ( Standard ) ( Aggressive )
──────────────────────────────────────────────
Kept no matter what                    8 packages  ▸
Will remove                           41 apps      ▸ by category, each untickable
Will disable                          18 services  ▸ each untickable
Privacy guard                       9 changes      ▸
Readable screen                     4 changes      ▸
[ ] Remove Google Play services   ⚠ what breaks
──────────────────────────────────────────────
[ Save snapshot and show review ]
```

Review lists every item grouped, with per-item toggles for removals, disables,
privacy and setup, and a single confirm that states the backup id it will use.
Run shows progress per action, then the verification result. Results land in the
existing action log.

### 11. Failure handling

- Multi-device or no device: the screen refuses to open a plan and says why.
- ADB drops mid-run: stop, do not continue, show how many actions completed and
  the backup id; the next run re-derives from the phone.
- `Failure [not installed for 0]` on uninstall: treat as already gone, log it,
  do not fail the whole run.
- Any OEM error string: logged verbatim, surfaced in the run summary rather than
  swallowed.
- If the phone stops responding entirely: instructions for safe mode and for
  restoring from the PC with the snapshot, printed on the result screen.

## What this will not promise

The UI must not claim the phone will be faster, only that the listed apps and
changes were applied. On a genuinely old device the largest gains come from the
removals; animation scales and cache trims are small. If Play Services is
removed, the review says the phone stops receiving app updates and push mail —
that is a trade the relative is making, not a hidden cost.

## Testing

Pure functions, no phone needed:

- `protect.ts`: Samsung fixture, AOSP fixture, Xiaomi-style fixture, and a phone
  with no role support (fallback path). Case: UAD says dialer is Expert → still
  protected. Case: IME is a third-party keyboard → protected. Case: TalkBack not
  yet enabled → still protected. Case: camera/clock/gallery protected.
- `grandma.ts`: each level against the same fixture; assert the protect set wins,
  assert user-installed packages never appear, assert Advanced is disabled not
  uninstalled, assert dependent-bearing packages are never uninstalled, assert
  unlisted packages never appear, assert the Play switch adds exactly three
  packages and only when the level allows it, assert an unticked package is not
  in the plan.
- `appops.ts`: op allowlist and mode enum reject anything else.
- `AdbRunner`: argv shape for `appops set/get`, roles, IME, accessibility,
  `enable`; injection attempts in package name, op name and mode are refused
  before spawn.
- Renderer: Simplify screen renders levels, keeps list, warning when Play removal
  is on, refuses to enable review when disconnected, and unticking removes a row
  from the plan.

Not testable without hardware, and will be stated as such: the real role output
on a given OEM, whether a specific OEM package survives uninstall, whether
`appops` reports prior modes on a given build, and boot behaviour after removal.

## Out of scope

- Shizuku/wireless-only execution (wireless already works for the same verbs).
- Automatic OEM-specific bootloop recovery — impossible from ADB.
- Anything requiring root.
- Localisation.

## Decisions made while answering the builder-check review

1. Camera, gallery/photos, clock/alarm and TalkBack added to the fixed deny list;
   review rows made individually untickable. (Anti-goal said these must be safe;
   the first draft didn't enforce it.)
2. Removal limited to system packages, so an app the owner installed herself is
   never a candidate. This fixes an inconsistency between Intent and §2.
3. Snapshot extended to record app-op modes and settings values, with restore
   extended to match, so Goal 6 is true rather than aspirational.
4. Anti-install deny applied to all kept non-system apps plus the default browser
   instead of guessing "file managers" on an unknown phone.
5. Dependent detection documented as DB + UAD (`dependencies`/`neededBy`), not
   DB-only; unlisted packages are never touched so the gap is unreachable.
6. New `pm enable` verb; Rewind re-enables disabled packages rather than relying
   on `install-existing` to clear `disable-user`.

## Left to the builder

- Exact wording of the honesty notes and the verification failure panel.
- Whether "Aggressive" also offers `pm trim-caches` and `am kill-all` at the end
  (proposed: yes, as a single logged action).
- Fixture contents for the tests.
- Whether the Simplify screen sits in the dock (proposed) or behind the device pill.
