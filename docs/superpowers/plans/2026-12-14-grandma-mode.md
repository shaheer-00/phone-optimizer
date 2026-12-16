# Grandma Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guided "Simplify for Grandma" run that debloats a brand-agnostic old Android phone without ever removing its dialer, SMS, launcher, keyboard or other essentials, then applies a privacy guard and readability settings, records everything in one snapshot, and verifies/self-heals the essentials afterwards.

**Architecture:** Pure decision code in `src/shared/` (protect set, plan builder, app-op validation) so it is testable without a phone. New ADB verbs live in `AdbRunner` and are mirrored through `DeviceExecutor`/`AdbExecutor`/`MockExecutor`, exposed by main-process IPC handlers that re-derive state and never trust the renderer. The renderer adds one screen and reuses the existing backup/review/log paths.

**Tech Stack:** Electron 45, React 19, TypeScript 7, Vite 8, Vitest 5, bundled adb (platform-tools 37).

**Spec:** `docs/superpowers/specs/2026-12-14-grandma-mode-design.md`

## Global Constraints

- All ADB calls in the main process. Renderer talks only through typed preload IPC.
- `execFile` with argv arrays, never a shell string. Validate every value before argv.
- Package names must pass `isValidPackageName`; app-op names and modes must pass the new allowlists.
- Removal/disabling only for packages with `system === true`. User-installed apps are never candidates.
- The protect set wins over every level, every switch, and every unticked row.
- Backup is written before the first change; every action is logged.
- Nothing runs without the user pressing confirm on the review.
- No claim about speed. State what was applied.
- Protect list (copy verbatim into `src/shared/protect.ts`): `com.android.dialer`, `com.samsung.android.dialer`, `com.google.android.dialer`, `com.android.server.telecom`, `com.android.incallui`, `com.samsung.android.incallui`, `com.android.mms`, `com.samsung.android.messaging`, `com.google.android.apps.messaging`, `com.android.contacts`, `com.samsung.android.app.contacts`, `com.android.providers.contacts`, `com.android.phone`, `com.android.providers.telephony`, `com.android.emergency`, `com.android.stk`, `com.android.settings`, `com.android.systemui`, `com.android.packageinstaller`, `com.google.android.packageinstaller`, `com.android.permissioncontroller`, `com.google.android.permissioncontroller`, `com.android.shell`, `com.android.bluetooth`, `com.android.inputmethod.latin`, `com.google.android.inputmethod.latin`, `com.samsung.android.honeyboard`, `com.sec.android.app.camera`, `com.google.android.GoogleCamera`, `com.android.deskclock`, `com.sec.android.app.clockpackage`, `com.google.android.deskclock`, `com.samsung.android.app.clock`, `com.android.gallery3d`, `com.sec.android.gallery3d`, `com.samsung.android.gallery`, `com.google.android.apps.photos`, `com.google.android.marvin.talkback`, `com.samsung.android.accessibility.talkback`, `com.samsung.android.kgclient`.
- Protect patterns (substring/prefix): `.wifi`, `com.android.camera`, `com.samsung.android.camera`, `com.android.cellbroadcast`, `com.sec.enterprise.knox`.

## Review Focus

1. **A phone with no role support (Android < 10).** Role lookup fails; protection must still hold for the fixed list and the fallback must not throw. Tested in Task 1.
2. **A package that another installed package depends on.** Must never be uninstalled; disable at most. Tested in Task 3.
3. **UAD rating the dialer as Expert.** Level must not win over protection. Tested in Task 3.
4. **An unticked row.** The plan must not contain it, even if the level selected it. Tested in Task 3.
5. **Restore after the run.** Disabled packages must come back enabled, not merely re-installed. Tested in Task 7.

---

### Task 1: Protect set

**Files:**
- Create: `src/shared/protect.ts`
- Test: `src/shared/protect.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `RoleHolders { dialer?, sms?, home?, browser? }`, `DeviceFacts { roles, ime, accessibility, installed }`, `resolveProtectSet(facts: DeviceFacts): Set<string>`, `isProtected(pkg: string, protect: Set<string>): boolean`.

- [ ] **Step 1: Write the failing test**

```ts
// resolveProtectSet: fixed ids + patterns + roles + ime + accessibility, intersected with installed
expect(resolveProtectSet({ roles: { dialer: 'com.foo.dialer' }, ime: 'com.bar.ime/.Svc', accessibility: ['com.tb/.Svc'],
  installed: ['com.foo.dialer', 'com.bar.ime', 'com.tb', 'com.android.camera2', 'com.sec.android.app.camera', 'com.random.app'] }).has('com.foo.dialer')).toBe(true)
// pattern matches
expect(protect.has('com.android.camera2')).toBe(true)          // prefix pattern
expect(protect.has('com.samsung.android.camera.something')).toBe(true)
expect(protect.has('com.random.app')).toBe(false)
// ime package parsed from component
expect(protect.has('com.bar.ime')).toBe(true)
// not installed -> not in set
expect(resolveProtectSet({ roles: {}, ime: null, accessibility: [], installed: ['com.random.app'] }).size).toBe(0)
// unlisted-but-uninstalled fixed id is absent
// older phone with no roles: fixed list still protects what is installed
expect(resolveProtectSet({ roles: {}, ime: null, accessibility: [], installed: ['com.android.dialer', 'com.android.mms'] }).size).toBe(2)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/shared/protect.test.ts`
Expected: FAIL — cannot resolve `@shared/protect`.

- [ ] **Step 3: Implement `src/shared/protect.ts`**

Export `FIXED_DENY: readonly string[]` (Global Constraints list), `PROTECT_PATTERNS: readonly string[]`, the two interfaces, `resolveProtectSet` (iterate installed, include when exact id OR any pattern substring matches OR equals a role holder OR equals the IME package), and `isProtected`. IME parsing: split on `/`, take `[0]`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/shared/protect.test.ts` → PASS.

- [ ] **Step 5: Commit** — `git add`/`commit` (repo is not a git repo today; skip the commit step and record the change in the action log instead).

---

### Task 2: App-op validation and parsing

**Files:**
- Create: `src/shared/appops.ts`
- Test: `src/shared/appops.test.ts`

**Interfaces:**
- Produces: `APP_OPS` (`FINE_LOCATION`, `COARSE_LOCATION`, `CAMERA`, `RECORD_AUDIO`, `READ_CONTACTS`, `READ_SMS`, `READ_CALL_LOG`, `POST_NOTIFICATION`, `REQUEST_INSTALL_PACKAGES`, `RUN_ANY_IN_BACKGROUND`, `SYSTEM_ALERT_WINDOW`), `AppOp`, `APP_OP_MODES` (`allow|deny|ignore|default`), `AppOpMode`, `SettableAppOpMode` (`allow|deny|ignore`), `isValidAppOp`, `isValidAppOpMode`, `parseAppOpMode(stdout: string): AppOpMode | 'unknown'`.

- [ ] **Step 1: Failing test** — asserts `isValidAppOp('CAMERA')` true, `isValidAppOp('CAMERA; reboot')` false, `isValidAppOpMode('deny')` true, `isValidAppOpMode('maybe')` false, and `parseAppOpMode('CAMERA: deny\n')` → `'deny'`, `parseAppOpMode('CAMERA: ask')` → `'unknown'`, `parseAppOpMode('')` → `'unknown'`.
- [ ] **Step 2: Run** `npx vitest run src/shared/appops.test.ts` → FAIL.
- [ ] **Step 3: Implement** with `as const` arrays and a regex `/^\s*[A-Z_]+:\s*(allow|deny|ignore|default)\b/im` for parsing.
- [ ] **Step 4: Run** → PASS.

---

### Task 3: Plan builder

**Files:**
- Create: `src/shared/grandma.ts`
- Test: `src/shared/grandma.test.ts`

**Interfaces:**
- Consumes: `resolveProtectSet` (Task 1), `AppOp` (Task 2).
- Produces: `GrandmaLevel = 'gentle'|'standard'|'aggressive'`, `GrandmaOptions`, `PlanRow { packageName; name; risk; category }`, `PrivacyRow { packageName; op: AppOp; mode: 'deny'|'ignore'; reason }`, `SetupRow { scope: 'system'|'global'; key: string; value: string; label: string }`, `GrandmaPlan { removals; disables; skipped; privacy; setup; protected: string[] }`, `buildGrandmaPlan(packages: PackageInfo[], index: Map<string, PackageDbEntry>, protect: Set<string>, opts: GrandmaOptions): GrandmaPlan`.

`GrandmaOptions`:
```ts
{ level: GrandmaLevel; removePlay: boolean; unticked: string[];
  privacy: { background: boolean; strictPermissions: boolean; blockInstalls: boolean; privateDns: boolean; adbOff: boolean };
  setup: { fontScale: 1 | 1.15 | 1.3; animations: 'default' | 'half' | 'off'; screenTimeoutMs: number } }
```

Rules: eligible only when `system && !disabled && !protect.has(pkg)` and a DB/UAD entry exists; risk acceptance per level (gentle: safe; standard: safe uninstall, caution disable; aggressive: + expert disable); uninstall only when safe AND no installed dependent (dependent = any installed package whose `dependsOn` contains it); unticked packages excluded and listed in `skipped` with reason `'unticked'`. Play switch adds `com.google.android.gms`, `com.android.vending`, `com.google.android.gsf` to disables when level is `aggressive` and each is installed. Privacy rows built from kept non-system packages (background + strict permissions) and all kept non-system packages plus default browser (blockInstalls); privateDns row when enabled. Setup rows: font_scale, three animation scales, screen_out_timeout, per `opts.setup`.

- [ ] **Step 1: Failing tests** — fixture of one AOSP-ish phone (dialer, mms, launcher, ime, camera, gallery, clock, gms, vending, gsf, a user app `com.bank.app`, five bloat packages with safe/caution/expert/unlisted risks, one package that a kept package depends on). Assertions:
  - dialer/mms/camera/clock/gallery never appear in removals or disables.
  - `com.bank.app` (system:false) never appears.
  - unlisted never appears.
  - gentle removes only safe; standard disables caution; aggressive disables expert.
  - dependent-bearing package appears in `skipped` (never uninstall), or in disables at aggressive.
  - `unticked: ['com.bloat.two']` keeps it out and records reason.
  - `removePlay: true` adds exactly gms/vending/gsf; `level: 'standard'` ignores the switch.
  - privacy rows: install-block covers every kept user app + browser; background rows only when `privacy.background`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.

---

### Task 4: ADB verbs

**Files:**
- Modify: `src/main/adb/adbRunner.ts` (add methods before `setSetting`)
- Modify: `src/shared/adbParsers.ts` (add `parseRoleHolders`, `parseImeComponent`, `parseAccessibilityPackages`)
- Test: `src/main/adb/grandmaRunner.test.ts`, `src/shared/adbParsers.test.ts` (extend)

**Interfaces:**
- Produces on `AdbRunner`: `getRoles(): Promise<RoleHolders>`, `getDefaultIme(): Promise<string|null>`, `getAccessibilityPackages(): Promise<string[]>`, `getAppOp(pkg, op): Promise<AppOpMode|'unknown'>`, `setAppOp(pkg, op, mode): Promise<ExecResult>`, `enable(pkg): Promise<ExecResult>`.

Commands (argv arrays, serial-less except where noted): `cmd role get-role-holders android.app.role.DIALER` (and SMS/HOME/BROWSER); `settings get secure default_input_method` (needs serial → `shell(serial, [...])`, so these take a serial parameter: `getDefaultIme(serial)`, `getAccessibilityPackages(serial)`; roles are device-wide but `cmd` runs on a device, so `getRoles(serial)` too). `appops get <pkg> <op>` → `shell(serial, ['cmd','appops','get',pkg,op])`; `cmd appops set <pkg> <op> <mode>`; `pm enable <pkg>`.

- [ ] **Step 1: Failing tests** — recording runner asserts exact argv for each verb; invalid pkg/op/mode → no spawn; role parser handles empty output, one-per-line output, and `No role holders` errors; IME parser takes package before `/`; accessibility splits `:`-separated components.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**, validating with `isValidPackageName`, `isValidAppOp`, and a settable-mode check; return `{ok:false,error}` rather than throwing for invalid input, matching `setSetting`.
- [ ] **Step 4: Run** → PASS.

---

### Task 5: Executor surface

**Files:**
- Modify: `src/shared/types.ts` (`DeviceExecutor`), `src/main/executors/adbExecutor.ts`, `src/main/executors/mockExecutor.ts`, `src/main/actions/runPlan.test.ts` (fake executor)
- Test: `src/main/executors/mockExecutor.test.ts` (extend)

**Interfaces:** mirrors Task 4 on `DeviceExecutor`; mock returns a Samsung-like device with dialer/sms/home/ime facts and `ok` for every new verb.

- [ ] **Step 1: Failing test** — mock returns roles with dialer + sms, ime `com.samsung.android.honeyboard`, `getAppOp` → `'default'`, `setAppOp`/`enable` ok.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** across all three implementations.
- [ ] **Step 4: Run** → PASS (including existing suites).

---

### Task 6: Snapshot v2

**Files:**
- Modify: `src/shared/types.ts` (`BackupRecord.grandma?`), `src/main/store/store.ts` (unchanged read/write of JSON), `src/main/actions/runPlan.ts` (`restoreBackup`)
- Test: `src/main/actions/restoreGrandma.test.ts`

**Interfaces:**
- Produces: `GrandmaSnapshot { essentials: RoleHolders & { ime?: string|null }; appOps: Array<{packageName; op; prior}>; settings: Array<{scope; key; prior: string|null}> }` on `BackupRecord.grandma`.

- [ ] **Step 1: Failing test** — given a backup whose grandma block disables a package, records `appOps [{pkg, op:'CAMERA', prior:'allow'}]` and `settings [{global,'adb_enabled','1'}]`, restore calls `enable(pkg)`, `setAppOp(pkg,'CAMERA','allow')`, `setSetting(...)`, skips a prior of `'unknown'`, and applies settings in order with `adb_enabled` last.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the extra passes in `restoreBackup` (packages → appops → settings).
- [ ] **Step 4: Run** → PASS.

---

### Task 7: Run + verify in main

**Files:**
- Create: `src/main/actions/grandma.ts`
- Test: `src/main/actions/grandma.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: `runGrandma(executor, serial, plan, store): Promise<GrandmaRunReport>` where the report has `ran`, `skipped`, `backupId`, `privacy` counts, `settings` counts; `verifyEssentials(executor, serial, backup): Promise<{missing: string[]; healed: string[]}>`.

Order enforced inside `runGrandma`: capture app-op priors and current settings → write backup (with grandma block) → uninstalls → disables → app-ops → settings → optional trim → `adb_enabled 0` last.

- [ ] **Step 1: Failing test** — recording executor asserts call order; verify test: facts report dialer missing → `install-existing` called for it and reported in `healed`; when nothing missing, no healing calls.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.

---

### Task 8: IPC + preload + handlers

**Files:**
- Modify: `src/shared/ipc.ts`, `src/preload/preload.cjs`, `src/main/index.ts`, `src/renderer/ui/api.ts`
- Test: extend `src/renderer/App.test.tsx` if it touches channels (not required)

**Interfaces:** channels `grandma:preview`, `grandma:run`, `grandma:verify`; api `grandmaPreview(serial, opts)`, `grandmaRun(serial, opts)`, `grandmaVerify(serial)`.

- [ ] **Step 1: Failing typecheck** — add the api.ts calls first; `npx tsc --noEmit` reports the missing channels only through runtime, so instead assert channel strings exist in `preload.cjs` via a small test that reads the file.
- [ ] **Step 2: Implement** handlers: preview re-derives packages + facts + protect set; run re-derives again, builds `PackageInfo[]` with forced actions, runs `buildPlan` with `allowedRisks: new Set(['safe','caution','expert'])` and `protectedByFeature: protect`, then `runGrandma`, then `verifyEssentials`, then cache-bust; verify re-checks and heals.
- [ ] **Step 3: Run** `npx tsc --noEmit` → clean.

---

### Task 9: Simplify screen

**Files:**
- Create: `src/renderer/screens/Simplify.tsx`
- Test: `src/renderer/screens/Simplify.test.tsx`
- Modify: `src/renderer/App.tsx` (screen union + dock tab), `src/renderer/index.css`

- [ ] **Step 1: Failing tests** — renders three level chips; refuses to show Review when `connected` is false; unticking a removal row removes it from the plan summary; Play warning appears only when the switch is on; privacy section lists its rows with toggles; manual checklist items state that they are not automated.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the screen with local state, calling `api.grandmaPreview` on level/option change (debounced) and `api.grandmaRun` on confirm; result panel shows verification outcome and never the word "faster".
- [ ] **Step 4: Run** → PASS.

---

### Task 10: Docs, build, install

- [ ] Update `README.md` (features + safety) and the design doc's status line.
- [ ] `npx tsc --noEmit`, `npx vitest run`, `node build-main.mjs`, `npx vite build`, `npx electron-builder`.
- [ ] Install silently, launch, screenshot the Simplify screen in mock mode, confirm it renders and refuses to plan without a device.

## Self-review

- Spec §1 protect set → Task 1; §2 eligibility/editability → Task 3; §3 levels → Task 3; §4 Play switch → Task 3; §5 privacy → Tasks 2, 3, 4, 7; §6 setup → Task 3, 7; §7 snapshot → Task 6; §8 verification → Task 7; §9 modules → Tasks 1–5; §10 UI → Task 9; §11 failures → Tasks 7, 9.
- Signatures named consistently: `resolveProtectSet`, `buildGrandmaPlan`, `runGrandma`, `verifyEssentials`, `getAppOp`/`setAppOp`.
- Review Focus items each have an owning task with a test.
