import type { AppOp } from './appops';
import type { DeviceFacts } from './protect';
import { componentPackage } from './protect';
import type { ActionLogEntry, PackageDbEntry, PackageInfo, Risk } from './types';

export type GrandmaLevel = 'gentle' | 'standard' | 'aggressive';

export interface GrandmaPrivacyOptions {
  background: boolean;
  strictPermissions: boolean;
  blockInstalls: boolean;
  privateDns: boolean;
  adbOff: boolean;
}

export interface GrandmaSetupOptions {
  fontScale: 1 | 1.15 | 1.3;
  animations: 'default' | 'half' | 'off';
  screenTimeoutMs: number;
}

export interface GrandmaOptions {
  level: GrandmaLevel;
  /** Disable Play Store / GMS / GSF (Aggressive only). */
  removePlay: boolean;
  /** Rows the relative unticked in the review. */
  unticked: string[];
  /** Apps that must keep notifying, so background execution is left alone. */
  notifyApps: string[];
  /** Apps that keep camera/location/mic/contacts/SMS. */
  permissionApps: string[];
  /** Default browser, added to the install-block even when it is a system app. */
  browserPackage?: string;
  privacy: GrandmaPrivacyOptions;
  setup: GrandmaSetupOptions;
}

export interface PlanRow {
  packageName: string;
  name: string;
  risk: Risk;
}

export interface PrivacyRow {
  packageName: string;
  op: AppOp;
  mode: 'deny' | 'ignore';
  reason: string;
}

export interface SetupRow {
  scope: 'system' | 'global' | 'secure';
  key: string;
  value: string;
  label: string;
}

export interface GrandmaPlan {
  removals: PlanRow[];
  disables: PlanRow[];
  skipped: Array<{ packageName: string; reason: string }>;
  privacy: PrivacyRow[];
  setup: SetupRow[];
  protected: string[];
}

/** What a Simplify run actually did, plus the essentials check that follows it. */
export interface GrandmaRunReport {
  ran: ActionLogEntry[];
  skipped: Array<{ packageName: string; reason: string }>;
  backupId: string;
  counts: { removed: number; disabled: number; appOps: number; settings: number };
  failed: number;
  verify: VerifyReport;
  /** `adb_enabled 0` is deliberately NOT applied by the run: the caller applies
   *  it after verifying the phone, because it severs the connection. */
  adbOffPending?: SetupRow | null;
}

export interface VerifyReport {
  missing: string[];
  healed: string[];
}

/** What runGrandma alone can know; the essentials check is composed on top. */
export type GrandmaRunBase = Omit<GrandmaRunReport, 'verify'>;

const PLAY_PACKAGES = ['com.google.android.gms', 'com.android.vending', 'com.google.android.gsf'];

const STRICT_OPS: AppOp[] = ['FINE_LOCATION', 'CAMERA', 'RECORD_AUDIO', 'READ_CONTACTS', 'READ_SMS', 'READ_CALL_LOG'];

function accepts(level: GrandmaLevel, risk: Risk): 'uninstall' | 'disable' | null {
  if (risk === 'safe') return 'uninstall';
  if (risk === 'caution') return level === 'gentle' ? null : 'disable';
  if (risk === 'expert') return level === 'aggressive' ? 'disable' : null;
  return null; // locked and unlisted are never candidates
}

function toRow(p: PackageInfo): PlanRow {
  return { packageName: p.packageName, name: p.name, risk: p.risk };
}

/** Which installed packages declare a dependency on `pkg`. */
export function dependentsOf(packages: PackageInfo[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const p of packages) {
    for (const dep of p.dependsOn) {
      map.set(dep, [...(map.get(dep) ?? []), p.packageName]);
    }
  }
  return map;
}

/**
 * The whole Grandma decision, in one pure function: no ADB, no I/O.
 * The protect set always wins; user-installed apps are never candidates.
 */
export function buildGrandmaPlan(
  packages: PackageInfo[],
  _index: Map<string, PackageDbEntry>,
  protect: Set<string>,
  opts: GrandmaOptions,
): GrandmaPlan {
  const dependents = dependentsOf(packages);
  const unticked = new Set(opts.unticked);
  const removals: PlanRow[] = [];
  const disables: PlanRow[] = [];
  const skipped: GrandmaPlan['skipped'] = [];

  for (const p of packages) {
    const id = p.packageName;

    if (!p.system || p.user) continue; // user-installed apps are out of scope
    if (p.disabled) {
      skipped.push({ packageName: id, reason: 'already disabled' });
      continue;
    }
    if (protect.has(id)) continue; // shown in `protected`, not "skipped"

    const action = accepts(opts.level, p.risk);
    if (!action) {
      if (p.risk === 'unlisted') skipped.push({ packageName: id, reason: 'no rating' });
      continue;
    }
    if (unticked.has(id)) {
      skipped.push({ packageName: id, reason: 'unticked' });
      continue;
    }

    const installedDependent = (dependents.get(id) ?? []).length > 0;

    if (action === 'uninstall' && installedDependent) {
      // Never uninstall something another installed app relies on.
      if (opts.level === 'aggressive') {
        disables.push(toRow(p));
      } else {
        skipped.push({ packageName: id, reason: 'another installed app depends on it' });
      }
      continue;
    }

    if (action === 'uninstall') removals.push(toRow(p));
    else disables.push(toRow(p));
  }

  // Play switch: Aggressive only, and only ever disable these three.
  if (opts.removePlay && opts.level === 'aggressive') {
    for (const id of PLAY_PACKAGES) {
      const p = packages.find((x) => x.packageName === id);
      if (!p || p.disabled || protect.has(id) || unticked.has(id)) continue;
      if (!disables.some((d) => d.packageName === id) && !removals.some((r) => r.packageName === id)) {
        disables.push(toRow(p));
      }
    }
  }

  const privacy: PrivacyRow[] = [];
  const keptThirdParty = packages.filter((p) => !p.system && !p.disabled);
  const browser = opts.browserPackage;
  const withBrowser = browser && browser !== '' && !keptThirdParty.some((p) => p.packageName === browser)
    ? [...keptThirdParty.map((p) => p.packageName), browser]
    : keptThirdParty.map((p) => p.packageName);

  if (opts.privacy.background) {
    for (const id of keptThirdParty.map((p) => p.packageName)) {
      if (opts.notifyApps.includes(id)) continue;
      privacy.push({ packageName: id, op: 'RUN_ANY_IN_BACKGROUND', mode: 'ignore', reason: 'stops background work' });
    }
  }

  if (opts.privacy.strictPermissions) {
    for (const id of keptThirdParty.map((p) => p.packageName)) {
      if (opts.permissionApps.includes(id)) continue;
      for (const op of STRICT_OPS) {
        privacy.push({ packageName: id, op, mode: 'deny', reason: 'not needed by this app' });
      }
    }
  }

  if (opts.privacy.blockInstalls) {
    for (const id of withBrowser) {
      privacy.push({ packageName: id, op: 'REQUEST_INSTALL_PACKAGES', mode: 'deny', reason: 'blocks installing downloaded apps' });
    }
  }

  const setup: SetupRow[] = [
    { scope: 'system', key: 'font_scale', value: String(opts.setup.fontScale), label: 'Larger text' },
    { scope: 'system', key: 'screen_off_timeout', value: String(opts.setup.screenTimeoutMs), label: 'Screen stays on longer' },
  ];

  if (opts.setup.animations !== 'default') {
    const value = opts.setup.animations === 'off' ? '0' : '0.5';
    for (const key of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) {
      setup.push({ scope: 'global', key, value, label: 'Faster-feeling animations' });
    }
  }

  if (opts.privacy.privateDns) {
    setup.push({ scope: 'global', key: 'private_dns_mode', value: 'hostname', label: 'Filter known ad and tracker domains' });
    setup.push({ scope: 'global', key: 'private_dns_specifier', value: 'dns.adguard-dns.com', label: 'DNS provider' });
  }

  // Turning debugging off removes our own access, so it is always the last thing.
  if (opts.privacy.adbOff) {
    setup.push({ scope: 'global', key: 'adb_enabled', value: '0', label: 'Turn off USB debugging' });
  }

  const byId = (a: PlanRow, b: PlanRow) => a.packageName.localeCompare(b.packageName);

  return {
    removals: removals.sort(byId),
    disables: disables.sort(byId),
    skipped,
    privacy,
    setup,
    protected: [...protect].sort(),
  };
}

/**
 * Packages an essential role points at that are no longer installed.
 * A role the phone did not report is skipped: guessing would heal the wrong app.
 */
export function missingEssentials(facts: DeviceFacts): string[] {
  const installed = new Set(facts.installed);
  const wanted = new Set<string>();
  for (const pkg of [facts.roles.dialer, facts.roles.sms, facts.roles.home, facts.roles.browser, facts.ime]) {
    if (!pkg) continue;
    const name = componentPackage(pkg);
    if (name && !installed.has(name)) wanted.add(name);
  }
  return [...wanted];
}
