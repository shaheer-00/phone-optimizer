# Phone Optimizer — rating provenance, multi-device, drop detection

Date: 2026-12-14

## Context

Four gaps were identified after the metrics milestone.

1. **Rating provenance is invisible.** `data/packages.samsung.json` has 32 entries, all `verified: false`, all sourced `community reports`. The app never shows where a rating came from, so a user cannot tell a UAD-corroborated rating from an unbacked guess. Cross-checking the shipped DB against the bundled UAD list shows 28/32 covered and 27 in agreement — the data is better than it looks, but nothing surfaces that.
2. **Merge raises risk without lowering the action.** `mergeIndex` (src/main/db/loadDb.ts) resolves conflicts with `stricter()` but spreads `...existing`, keeping the local `action`. A package local-rated `safe`/`uninstall` that UAD rates `Expert` therefore keeps `action: "uninstall"`.
3. **Multi-device silently picks the first phone.** `src/renderer/App.tsx` uses `devs[0]`. `Connect.tsx` already renders a `multiple` branch but with literal `[SERIAL]` placeholders, and no code ever produces the `multiple` state.
4. **Unplugging goes unnoticed.** No polling anywhere. The banner only appears if `loadDevice` runs again.

Shizuku support was also requested but is a separate, weeks-scale project (Android-side service, not Electron-only). It is **out of scope** here.

## Goals

- Every package shows where its rating came from and whether an independent list agrees.
- A rating can never be looser than the independent list's rating, and a non-safe rating can never carry the `uninstall` action.
- With several phones attached, the user picks; the choice sticks across rescans.
- A disconnect is visible within a few seconds without user action.

## Non-goals

- Claiming hardware verification. `verified` keeps meaning "tested on a real device by us"; no entry is flipped to `true` here.
- Building a Shizuku executor.
- Changing the safety gate's rules. `buildPlan` is untouched.

## Approaches considered

**Provenance.** (a) Flip `verified: true` on entries UAD corroborates — rejected, it would claim a test that never happened. (b) Store a `crossCheck` verdict per entry in the JSON — rejected, it goes stale the moment the UAD list updates. (c) Compute agreement at load time from both lists and ship it to the UI — chosen; always current, no stored duplication.

**Multi-device.** (a) Make the user choose on every load — rejected, annoying on the common single-phone case. (b) Derive the active device from a `selectedSerial` state falling back to the first connected device — chosen.

**Drop detection.** (a) `adb track-devices` long-running child process — rejected, more failure modes to own. (b) Main-process interval calling the existing `listDevices()` and pushing `devices:changed` on change — chosen, reuses the executor contract, no new ADB knowledge.

## Design

### Provenance

- `PackageInfo` gains `source?: string` and `crossCheck?: 'agree' | 'stricter' | 'none'`.
- New `crossCheckIndex(local, uad)` in `src/main/db/loadDb.ts` returns the verdict per local entry: `agree` (same risk), `stricter` (lists disagree), `none` (no usable UAD entry).
- `DbState` carries that map; `loadEnrichedPackages` passes it into `ClassifyContext`; `enrichPackage` copies `source` and `crossCheck` onto each `PackageInfo`.
- `Map.tsx` inspector shows two new rows: **Source** and **Cross-check**, worded `agrees with Universal Android Debloater`, `stricter of the two shown`, `no independent rating`.

### Merge invariant

In `mergeIndex`, action becomes `mergedRisk === 'safe' ? existing.action : 'disable'`. A rating that is not `safe` can never carry `uninstall`.

### Data fix

`com.samsung.android.app.routines` is local `safe`/`uninstall` and UAD `Expert`. Set local to `expert`/`disable` so the shipped DB stops contradicting its independent source.

### Multi-device

- `App.tsx` holds `devices: Device[]`; `loadDevice(want?: string)` prefers the requested serial, then the first connected device.
- `Connect.tsx` takes `devices`, `selectedSerial`, `onSelect` and renders one button per device with its real serial and state.
- `onConnect` / rescan passes no argument, so the current selection is kept via a ref.

### Drop detection

- Main: `setInterval` (4 s, `unref`'d) calls `executor.listDevices()`, builds a `serial:state` signature, and on change sends `devices:changed` to the window.
- Preload: `on` allowlist gains `devices:changed`.
- Renderer: subscribes and calls `loadDevice()` — which keeps the selected serial, and clears device/info/packages/metrics when it is gone.

## Verification

- `npm run lint` clean; `npm test` green.
- New tests: cross-check verdicts, merge action invariant, the shipped-DB conflict test, Pulse metric rendering (live + null), Connect multi-device rendering.
- `PHONE_OPTIMIZER_MOCK=1 npx electron .` boots; `npm run build` produces the installer.
- Real-phone verification is not possible this session (no device attached) and will be stated as such.
