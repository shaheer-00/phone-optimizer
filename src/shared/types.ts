export type DeviceState =
  | 'connected' // adb reports "device"
  | 'unauthorized' // user has not tapped Allow
  | 'offline'
  | 'bootloader'
  | 'recovery'
  | 'sideload'
  | 'unknown';

export interface Device {
  serial: string;
  state: DeviceState;
  model?: string;
  product?: string;
  transport?: string;
}

/** Default apps the phone reports for itself. Used to keep them alive. */
export interface RoleHolders {
  dialer?: string;
  sms?: string;
  home?: string;
  browser?: string;
}

export interface DeviceInfo {  serial: string;
  state: DeviceState;
  model: string;
  brand: string;
  androidVersion: string;
  sdk: string;
  oneui?: string;
  product?: string;
}

/** Live device metrics. Each is null when it could not be read (never estimated). */
export interface DeviceMetrics {
  ram: { usedPct: number; usedGb: number; totalGb: number } | null;
  storage: { usedPct: number; usedGb: number; totalGb: number } | null;
  battery: { levelPct: number; temperatureC: number | null; charging: boolean } | null;
}

export type Risk = 'safe' | 'caution' | 'expert' | 'locked' | 'unlisted';

/** App-op modes the privacy guard reads and writes. */
export type AppOpMode = 'allow' | 'deny' | 'ignore' | 'default';

/** How the local DB's rating relates to the independent list (UAD-ng).
 *  'agree'  — both rate it the same
 *  'stricter' — they disagree, and the stricter rating is the one shown
 *  'none'   — no usable independent rating
 */
export type CrossCheck = 'agree' | 'stricter' | 'none';

export interface PackageInfo {
  id: string;
  name: string;
  packageName: string;
  system: boolean;
  user: boolean;
  disabled: boolean;
  risk: Risk;
  action: 'uninstall' | 'disable';
  description?: string;
  dependsOn: string[];
  neededBy: string[];
  featureTags: string[];
  selected: boolean;
  /** Where this rating came from, verbatim from the DB entry. */
  source?: string;
  /** Whether an independent list backs this rating up. */
  crossCheck?: CrossCheck;
}

export interface ExecResult {
  ok: boolean;
  output?: string;
  error?: string;
}

export interface BackupRecord {
  id: string;
  deviceSerial: string;
  timestamp: string;
  packages: Array<{ packageName: string; enabled: boolean; risk?: Risk }>;
  /** Present when the snapshot was taken by the Simplify (Grandma) run. */
  grandma?: GrandmaSnapshot;
  /** Present when the snapshot was taken by the Slow Phone run. Same shape. */
  changes?: GrandmaSnapshot;
}

/** Everything the Simplify run changed, so Rewind can put it back. */
export interface GrandmaSnapshot {
  essentials: RoleHolders & { ime?: string | null };
  appOps: Array<{ packageName: string; op: string; prior: string }>;
  settings: Array<{ scope: string; key: string; prior: string | null }>;
  /** Display overrides, when a run changed them. */
  wm?: { size: string | null; density: string | null };
}

export interface ActionLogEntry {
  id: string;
  timestamp: string;
  action: string;
  packageName?: string;
  serial?: string;
  ok: boolean;
  output?: string;
  error?: string;
}

export interface AppInfo {
  mock: boolean;
  mockReason?: 'forced' | 'adb-missing';
  adbPath?: string;
  adbVersion?: string;
  platform: string;
}

export interface DbInfo {
  version: number;
  updatedAt: string;
  entryCount: number;
  source: string;
  errors: string[];
  uad?: {
    version: string;
    date: string;
    source: string;
    license: string;
    entryCount: number;
  } | null;
}

export interface UadUpdateResult {
  ok: boolean;
  reason?: string;
  entryCount?: number;
  diff?: { added: string[]; removed: string[]; changed: Array<{ id: string; from: string; to: string }> };
  onPhone?: Array<{ id: string; change: string }>;
}

export interface PlanOptions {
  /** Feature tags in use; matching packages are protected. */
  features?: string[];
  /** Canonical risk levels from the DB index are authoritative. */
}

export interface PlanPreview {
  changes: Array<{ packageName: string; action: 'uninstall' | 'disable'; risk: Risk }>;
  rejected: Array<{ packageName: string; allow: boolean; reason?: string }>;
  warnings: Array<{ packageName: string; neededBy: string[] }>;
  installedCount: number;
}

export interface RunReport {
  ran: Array<{ packageName: string; action: string; ok: boolean; output?: string; error?: string }>;
  skipped: Array<{ packageName: string; reason: string }>;
  backupId?: string;
}

export interface DataInfo {
  userDataDir: string;
  backupCount: number;
  logCount: number;
  appVersion: string;
  electronVersion: string;
}

/** Contract every ADB-backed executor must implement. Kept free of Electron so
 *  future executors (Shizuku, etc.) reuse the same logic. */
export interface DeviceExecutor {
  listDevices(): Promise<Device[]>;
  getDeviceInfo(serial: string): Promise<DeviceInfo>;
  listPackages(serial: string, filter?: 'system' | 'user' | 'disabled'): Promise<PackageInfo[]>;
  uninstallForUser(serial: string, pkg: string): Promise<ExecResult>;
  disableForUser(serial: string, pkg: string): Promise<ExecResult>;
  restore(serial: string, pkg: string): Promise<ExecResult>;
  setSetting(serial: string, scope: string, name: string, value: string): Promise<ExecResult>;
  getSetting(serial: string, scope: string, name: string): Promise<string>;
  killBackground(serial: string): Promise<ExecResult>;
  forceStop(serial: string, pkg: string): Promise<ExecResult>;
  trimCaches(serial: string): Promise<ExecResult>;
  getMetrics(serial: string): Promise<DeviceMetrics>;
  /** Wireless debugging: pair with a code, then connect to the device's port. */
  pairWireless(host: string, port: number, code: string): Promise<ExecResult>;
  connectWireless(host: string, port: number): Promise<ExecResult>;
  // ---- Grandma mode facts and verbs ----
  getRoles(serial: string): Promise<RoleHolders>;
  getDefaultIme(serial: string): Promise<string | null>;
  getAccessibilityPackages(serial: string): Promise<string[]>;
  getAppOp(serial: string, pkg: string, op: string): Promise<AppOpMode | 'unknown'>;
  setAppOp(serial: string, pkg: string, op: string, mode: string): Promise<ExecResult>;
  enable(serial: string, pkg: string): Promise<ExecResult>;
  // ---- Slow Phone ----
  getWmSize(serial: string): Promise<{ physical: string | null; override: string | null }>;
  getWmDensity(serial: string): Promise<string | null>;
  /** Set/delete a settings row; `delete` is how a revert removes a key that did not exist. */
  deleteSetting(serial: string, scope: string, key: string): Promise<ExecResult>;
  /** Only the graphics renderer switch may be set as a property. */
  setProp(serial: string, key: string, value: string): Promise<ExecResult>;
  getProp(serial: string, key: string): Promise<string>;
  setWmSize(serial: string, spec: string): Promise<ExecResult>;
  setWmDensity(serial: string, spec: string): Promise<ExecResult>;
  setRestrictBackgroundData(serial: string, restrict: boolean): Promise<ExecResult>;
  uninstallSystemUpdates(serial: string, pkg: string): Promise<ExecResult>;
  compilePackage(serial: string, pkg: string): Promise<ExecResult>;
  runBgDexopt(serial: string): Promise<ExecResult>;
  diagnose(serial: string): Promise<{
    storage: Array<{ label: string; bytes: number }>;
    wakeLocks: Array<{ name: string; ms: number }>;
    renderer: { setting: string | null; prop: string | null };
  }>;
  /** Raw material for the Analyse screen. */
  analyse(serial: string): Promise<{
    apps: Array<{
      packageName: string;
      uid: number | null;
      system: boolean;
      installer: string | null;
      permissions: string[];
      batteryMah: number;
      usageMs: number;
    }>;
    wakeLocks: Array<{ name: string; ms: number }>;
    capacityMah: number | null;
    drainMah: number | null;
    readErrors: string[];
  }>;
}

/** Package database entry (versioned, loadable without app update). */
export interface PackageDbEntry {
  id: string;
  name: string;
  brand: 'samsung' | 'xiaomi' | 'oppo' | 'vivo' | 'google' | 'motorola' | 'any';
  category: 'oem' | 'carrier' | 'google' | 'aosp';
  risk: 'safe' | 'caution' | 'expert' | 'locked';
  description: string;
  dependsOn: string[];
  neededBy: string[];
  featureTags: string[];
  action: 'uninstall' | 'disable';
  osScope: { minAndroid?: number; maxAndroid?: number; oneui?: number };
  alternatives: string[];
  source: string;
  verified: boolean;
  verifiedOn?: { device: string; osVersion: string; date: string };
}

export interface PackageDb {
  version: number;
  updatedAt: string;
  entries: PackageDbEntry[];
}

export const PACKAGE_NAME_RE = /^[a-zA-Z0-9_.]+$/;
export const SETTING_SCOPE_RE = /^(global|system|secure)$/;
export const SETTING_NAME_RE = /^[a-zA-Z0-9_.]+$/;
export const SETTING_VALUE_RE = /^[a-zA-Z0-9._-]+$/;

export function isValidPackageName(pkg: string): boolean {
  return PACKAGE_NAME_RE.test(pkg) && !pkg.includes('..');
}

/** Wireless debugging (adb pair / adb connect). Phone shows a host, a port and
 *  a 6-digit code; all three reach argv, so each is validated strictly. */
export const WIRELESS_HOST_RE = /^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;
export const PAIR_CODE_RE = /^\d{6}$/;

export function isValidWirelessHost(host: string): boolean {
  return WIRELESS_HOST_RE.test(host) && !host.includes('..');
}

export function isValidPort(port: number | string): boolean {
  const n = typeof port === 'number' ? port : Number(port);
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}

export function isValidPairCode(code: string): boolean {
  return PAIR_CODE_RE.test(code);
}

/** `host:port` as adb wants it, or null when either part is invalid. */
export function wirelessTarget(host: string, port: number | string): string | null {
  if (!isValidWirelessHost(host) || !isValidPort(port)) return null;
  return `${host}:${Number(port)}`;
}

/** Serial numbers come from adb but are still interpolated into argv after '-s'.
 *  Reject anything that is not a plain device id / emulator-x / ip:port form. */
export function isValidSerial(serial: string): boolean {
  return /^[A-Za-z0-9._:\[\]-]+$/.test(serial) && serial.length > 0 && serial.length <= 128;
}
