import type { ActionLogEntry, PackageInfo } from './types';

/** Everything the Slow Phone screen can change. */
export interface SlowOptions {
  /** Deny these app-ops on the chosen apps. */
  bootGuard: boolean;
  wakeLockGuard: boolean;
  foregroundGuard: boolean;
  /** Apps the guards apply to (non-protected, installed). */
  guardApps: string[];
  /** Shrink the display so the GPU does less work. */
  displayScale: 'off' | 'small' | 'smaller';
  refreshCap60: boolean;
  restrictBackgroundData: boolean;
  wifiScanOff: boolean;
  roamingOff: boolean;
  /** Turn the device location switch off. */
  locationOff: boolean;
  /** One-shot Do Not Disturb. */
  quiet: 'off' | 'alarms' | 'total';
  /** HWUI rendering backend. 'keep' leaves the phone alone. */
  renderer: 'keep' | 'skiagl' | 'skiavk' | 'angle';
  /** System apps whose updates will be rolled back. */
  revertUpdates: string[];
  /** Apps to ahead-of-time compile. */
  compileApps: string[];
  /** Trim caches, kill background, run the dexopt job. */
  maintenance: boolean;
}

export interface SlowPlan {
  appOps: Array<{ packageName: string; op: string; mode: 'deny' }>;
  settings: Array<{ scope: 'global' | 'secure' | 'system'; key: string; value: string }>;
  /** Renderer backend to set as a property, or null to leave it alone. */
  renderer: string | null;
  /** 0.85 or 0.75 of the native resolution, resolved in main where it is known. */
  displayScaleFactor: number | null;
  netPolicyRestrictBackground: boolean;
  revertUpdates: string[];
  compileApps: string[];
  maintenance: boolean;
  skipped: Array<{ packageName: string; reason: string }>;
}

/** One row of the UI, with the honest trade written next to it. */
export interface SlowRow {
  key: keyof SlowOptions;
  label: string;
  gain: string;
  loss: string;
  danger?: boolean;
}

export const SLOW_ROWS: SlowRow[] = [
  {
    key: 'bootGuard', label: 'Stop apps starting at boot',
    gain: 'Fewer things running before you touch the phone.',
    loss: 'Some apps will not refresh in the background until you open them.',
  },
  {
    key: 'wakeLockGuard', label: 'Stop apps holding the CPU awake',
    gain: 'The single biggest battery saving on an old phone.',
    loss: 'Background sync and step counters may stall.',
  },
  {
    key: 'foregroundGuard', label: 'Stop apps starting foreground services',
    gain: 'Fewer permanent notifications and less CPU.',
    loss: 'Music players and call recording may misbehave.',
  },
  {
    key: 'displayScale', label: 'Render the screen at a lower resolution',
    gain: 'Large, immediate drop in GPU and CPU work.',
    loss: 'Text is slightly softer until you press Reset.',
    danger: false,
  },
  {
    key: 'refreshCap60', label: 'Cap the screen at 60 Hz',
    gain: 'Less battery used by a high-refresh panel.',
    loss: 'Scrolling looks less smooth.',
  },
  {
    key: 'restrictBackgroundData', label: 'Restrict background data',
    gain: 'Apps stop syncing behind your back on mobile data.',
    loss: 'Messages from apps other than SMS may arrive late.',
  },
  {
    key: 'wifiScanOff', label: 'Turn off Wi-Fi scanning in the background',
    gain: 'Stops constant radio wake-ups.',
    loss: 'Location accuracy drops indoors.',
  },
  {
    key: 'roamingOff', label: 'Turn off mobile data while roaming',
    gain: 'No surprise charges abroad.',
    loss: 'No mobile internet when travelling until you re-enable it.',
  },
  {
    key: 'locationOff', label: 'Turn device location off',
    gain: 'Big battery and privacy win.',
    loss: 'Maps, weather and "find my phone" stop working.',
    danger: true,
  },
  {
    key: 'quiet', label: 'Quiet mode now (alarms only / total silence)',
    gain: 'No notification noise until you change it back.',
    loss: 'Missed calls will not ring unless set as an alarm.',
    danger: true,
  },
  {
    key: 'renderer', label: 'Change the graphics renderer',
    gain: 'On some chips this cuts heat and battery use while drawing the UI.',
    loss: 'On some models it causes flicker or camera glitches. Restart the phone and it goes back to the default.',
    danger: true,
  },
  {
    key: 'revertUpdates', label: 'Roll back system app updates',
    gain: 'Frees storage and can undo a bad update that slowed the phone.',
    loss: 'Those apps lose their security fixes until they update again.',
    danger: true,
  },
  {
    key: 'compileApps', label: 'Pre-compile the apps you actually use',
    gain: 'Faster first launch on slow storage.',
    loss: 'Takes minutes per app and uses extra storage.',
  },
  {
    key: 'maintenance', label: 'Trim caches, close background, run the dexopt job',
    gain: 'A quick tidy that keeps the phone steady.',
    loss: 'Caches rebuild themselves, so this is temporary.',
  },
];

/** App-ops each guard sets, and why they are safe to set as a group. */
export const GUARD_OPS = {
  bootGuard: 'BOOT_COMPLETED',
  wakeLockGuard: 'WAKE_LOCK',
  foregroundGuard: 'START_FOREGROUND',
} as const;

const SUPPORTED_GUARD_OPS = new Set<string>(Object.values(GUARD_OPS));

/**
 * Turn the chosen options into the exact operations to run. Pure: no ADB.
 * Protected packages and anything not installed are never touched.
 */
export function buildSlowPlan(
  packages: PackageInfo[],
  protect: Set<string>,
  opts: SlowOptions,
): SlowPlan {
  const installed = new Map(packages.map((p) => [p.packageName, p] as const));
  const skipped: SlowPlan['skipped'] = [];
  const appOps: SlowPlan['appOps'] = [];

  for (const pkg of opts.guardApps) {
    const p = installed.get(pkg);
    if (!p) { skipped.push({ packageName: pkg, reason: 'not installed' }); continue; }
    if (protect.has(pkg)) { skipped.push({ packageName: pkg, reason: 'essential package' }); continue; }
    if (p.disabled) { skipped.push({ packageName: pkg, reason: 'already disabled' }); continue; }
    for (const [flag, op] of Object.entries(GUARD_OPS) as Array<[keyof typeof GUARD_OPS, string]>) {
      if (!opts[flag]) continue;
      if (!SUPPORTED_GUARD_OPS.has(op)) continue;
      appOps.push({ packageName: pkg, op, mode: 'deny' });
    }
  }

  const settings: SlowPlan['settings'] = [];
  if (opts.refreshCap60) settings.push({ scope: 'system', key: 'peak_refresh_rate', value: '60' });
  if (opts.wifiScanOff) {
    settings.push({ scope: 'global', key: 'wifi_scan_always_enabled', value: '0' });
    settings.push({ scope: 'global', key: 'wifi_scan_throttle_enabled', value: '1' });
  }
  if (opts.roamingOff) settings.push({ scope: 'global', key: 'data_roaming', value: '0' });
  if (opts.locationOff) settings.push({ scope: 'secure', key: 'location_mode', value: '0' });
  if (opts.quiet === 'alarms') settings.push({ scope: 'global', key: 'zen_mode', value: '3' });
  if (opts.quiet === 'total') settings.push({ scope: 'global', key: 'zen_mode', value: '0' });

  const factor = opts.displayScale === 'small' ? 0.85 : opts.displayScale === 'smaller' ? 0.75 : null;

  return {
    appOps,
    settings,
    renderer: opts.renderer === 'keep' ? null : opts.renderer,
    displayScaleFactor: factor,
    netPolicyRestrictBackground: opts.restrictBackgroundData,
    revertUpdates: opts.revertUpdates.filter((id) => installed.has(id) && !protect.has(id)),
    compileApps: opts.compileApps.filter((id) => installed.has(id) && !protect.has(id)),
    maintenance: opts.maintenance,
    skipped,
  };
}

/** True when the plan would change nothing — the UI uses this to disable Apply. */
export function isSlowPlanEmpty(plan: SlowPlan): boolean {
  return plan.appOps.length === 0
    && plan.settings.length === 0
    && plan.renderer === null
    && plan.displayScaleFactor === null
    && !plan.netPolicyRestrictBackground
    && plan.revertUpdates.length === 0
    && plan.compileApps.length === 0
    && !plan.maintenance;
}

export interface SlowRunReport {
  ran: ActionLogEntry[];
  backupId: string;
  counts: { appOps: number; settings: number; apps: number; commands: number };
  failed: number;
  skipped: Array<{ packageName: string; reason: string }>;
}

export interface DiagnoseReport {
  storage: Array<{ label: string; bytes: number }>;
  wakeLocks: Array<{ name: string; ms: number }>;
}
