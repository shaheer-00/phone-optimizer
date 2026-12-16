// Typed wrapper over the flat preload API (channel names contain ':' -> bracket access).
export interface Device { serial: string; state: string; model?: string; product?: string }
export interface DeviceInfo { serial: string; model: string; brand: string; androidVersion: string; sdk: string; oneui?: string; state: string }
export interface PackageInfo {
  id: string; name: string; packageName: string; system: boolean; user: boolean; disabled: boolean;
  risk: 'safe' | 'caution' | 'expert' | 'locked' | 'unlisted'; action: 'uninstall' | 'disable';
  description?: string; dependsOn: string[]; neededBy: string[]; featureTags: string[]; selected: boolean;
  source?: string; crossCheck?: 'agree' | 'stricter' | 'none';
}
export interface ExecResult { ok: boolean; output?: string; error?: string }
export interface DeviceMetrics {
  ram: { usedPct: number; usedGb: number; totalGb: number } | null;
  storage: { usedPct: number; usedGb: number; totalGb: number } | null;
  battery: { levelPct: number; temperatureC: number | null; charging: boolean } | null;
}
export interface PlanPreview {
  changes: Array<{ packageName: string; action: 'uninstall' | 'disable'; risk: string }>;
  rejected: Array<{ packageName: string; allow: boolean; reason?: string }>;
  warnings: Array<{ packageName: string; neededBy: string[] }>;
  installedCount: number;
}
export interface RunReport {
  ran: Array<{ packageName: string; action: string; ok: boolean; output?: string; error?: string }>;
  skipped: Array<{ packageName: string; reason: string }>;
  backupId?: string;
}
export interface SnapshotBlock {
  essentials: Record<string, string | null | undefined>;
  appOps: Array<{ packageName: string; op: string; prior: string }>;
  settings: Array<{ scope: string; key: string; prior: string | null }>;
  wm?: { size: string | null; density: string | null };
}
export interface BackupRecord {
  id: string;
  deviceSerial: string;
  timestamp: string;
  packages: Array<{ packageName: string; enabled: boolean; risk?: string }>;
  grandma?: SnapshotBlock;
  changes?: SnapshotBlock;
}
export interface AppInfo { mock: boolean; mockReason?: string; adbPath?: string; adbVersion?: string; platform: string }
export interface DbInfo {
  version: number; updatedAt: string; entryCount: number; source: string; errors: string[];
  uad?: { version: string; date: string; source: string; license: string; entryCount: number } | null;
}
export interface UadUpdateResult {
  ok: boolean; reason?: string; entryCount?: number;
  diff?: { added: string[]; removed: string[]; changed: Array<{ id: string; from: string; to: string }> };
  onPhone?: Array<{ id: string; change: string }>;
}
export interface DataInfo { userDataDir: string; backupCount: number; logCount: number; appVersion: string; electronVersion: string }
export interface LogEntry { id: string; timestamp: string; action: string; packageName?: string; serial?: string; ok: boolean; output?: string; error?: string }

// ---- Simplify (Grandma) ----
export type GrandmaLevel = 'gentle' | 'standard' | 'aggressive';
export interface GrandmaOptions {
  level: GrandmaLevel;
  removePlay: boolean;
  unticked: string[];
  notifyApps: string[];
  permissionApps: string[];
  browserPackage?: string;
  privacy: { background: boolean; strictPermissions: boolean; blockInstalls: boolean; privateDns: boolean; adbOff: boolean };
  setup: { fontScale: 1 | 1.15 | 1.3; animations: 'default' | 'half' | 'off'; screenTimeoutMs: number };
}
export interface PlanRow { packageName: string; name: string; risk: string }
export interface PrivacyRow { packageName: string; op: string; mode: 'deny' | 'ignore'; reason: string }
export interface SetupRow { scope: string; key: string; value: string; label: string }
export interface GrandmaPlan {
  removals: PlanRow[];
  disables: PlanRow[];
  skipped: Array<{ packageName: string; reason: string }>;
  privacy: PrivacyRow[];
  setup: SetupRow[];
  protected: string[];
}
export interface VerifyReport { missing: string[]; healed: string[] }
export interface GrandmaRunReport {
  ran: LogEntry[];
  skipped: Array<{ packageName: string; reason: string }>;
  backupId: string;
  counts: { removed: number; disabled: number; appOps: number; settings: number };
  failed: number;
  verify: VerifyReport;
}

// ---- Slow Phone ----
export interface SlowOptions {
  bootGuard: boolean;
  wakeLockGuard: boolean;
  foregroundGuard: boolean;
  guardApps: string[];
  displayScale: 'off' | 'small' | 'smaller';
  refreshCap60: boolean;
  restrictBackgroundData: boolean;
  wifiScanOff: boolean;
  roamingOff: boolean;
  locationOff: boolean;
  quiet: 'off' | 'alarms' | 'total';
  renderer: 'keep' | 'skiagl' | 'skiavk' | 'angle';
  revertUpdates: string[];
  compileApps: string[];
  maintenance: boolean;
}
export interface SlowPlan {
  appOps: Array<{ packageName: string; op: string; mode: 'deny' }>;
  settings: Array<{ scope: 'global' | 'secure' | 'system'; key: string; value: string }>;
  renderer: string | null;
  displayScaleFactor: number | null;
  netPolicyRestrictBackground: boolean;
  revertUpdates: string[];
  compileApps: string[];
  maintenance: boolean;
  skipped: Array<{ packageName: string; reason: string }>;
}
export interface SlowRunReport {
  ran: LogEntry[];
  backupId: string;
  counts: { appOps: number; settings: number; apps: number; commands: number };
  failed: number;
  skipped: Array<{ packageName: string; reason: string }>;
}
export interface DiagnoseReport {
  storage: Array<{ label: string; bytes: number }>;
  wakeLocks: Array<{ name: string; ms: number }>;
  renderer: { setting: string | null; prop: string | null };
}

// ---- Analyse ----
export interface AppFact {
  packageName: string;
  uid: number | null;
  system: boolean;
  installer: string | null;
  permissions: string[];
  batteryMah: number;
  usageMs: number;
}
export interface AnalyseReport {
  apps: AppFact[];
  wakeLocks: Array<{ name: string; ms: number }>;
  capacityMah: number | null;
  drainMah: number | null;
  readErrors: string[];
}
export interface RiskFinding { packageName: string; level: 'high' | 'medium' | 'low'; score: number; reasons: string[] }
export interface PermissionGroup { group: string; label: string; count: number; systemCount: number; apps: string[] }
export interface AnalyseResult {
  report: AnalyseReport;
  findings: RiskFinding[];
  groups: PermissionGroup[];
}

type ApiFn = (...args: unknown[]) => Promise<unknown>;
type RawApi = Record<string, ApiFn> & { channels: string[] };

declare global {
  interface Window { phoneApi: RawApi }
}

function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const fn = window.phoneApi?.[channel];
  if (!fn) return Promise.reject(new Error(`missing IPC channel: ${channel}`));
  return fn(...args) as Promise<T>;
}

/** Subscribe to a pushed event. Returns an unsubscribe function (never throws). */
export function onDevicesChanged(cb: (devices: Device[]) => void): () => void {
  const raw = window.phoneApi as unknown as {
    on?: (event: string, fn: (payload: unknown) => void) => unknown;
  } | undefined;
  if (typeof raw?.on !== 'function') return () => {};
  const off = raw.on('devices:changed', (payload) => cb((payload as Device[]) ?? []));
  return typeof off === 'function' ? (off as () => void) : () => {};
}

export const api = {
  appInfo: () => call<AppInfo>('app:info'),
  openExternal: (url: string) => call<{ ok: boolean; error?: string }>('app:openExternal', url),
  getPrefs: () => call<{ reapplyRenderer: string | null }>('app:getPrefs'),
  setReapply: (renderer: string | null) => call<{ ok: boolean; error?: string }>('app:setReapply', renderer),
  dataInfo: () => call<DataInfo>('app:dataInfo'),
  clearLog: () => call<{ ok: boolean }>('app:clearLog'),
  dbInfo: () => call<DbInfo>('db:info'),
  importExternal: (rawJson: string) => call<DbInfo>('db:importExternal', rawJson),
  uadCheck: (installed?: string[]) => call<UadUpdateResult>('db:checkUpdate', installed),
  uadRollback: () => call<DbInfo>('db:rollback'),
  uadImportFile: (rawJson: string) => call<UadUpdateResult>('db:importUadFile', rawJson),
  listDevices: () => call<Device[]>('devices:list'),
  deviceInfo: (serial: string) => call<DeviceInfo>('device:info', serial),
  devicePackages: (serial: string, filter?: string) => call<PackageInfo[]>('device:packages', serial, filter),
  deviceMetrics: (serial: string) => call<DeviceMetrics>('device:metrics', serial),
  pairWireless: (host: string, port: number, code: string) => call<ExecResult>('device:wirelessPair', host, port, code),
  connectWireless: (host: string, port: number) => call<ExecResult>('device:wirelessConnect', host, port),
  uninstall: (serial: string, pkg: string) => call<ExecResult>('device:uninstall', serial, pkg),
  disable: (serial: string, pkg: string) => call<ExecResult>('device:disable', serial, pkg),
  restore: (serial: string, pkg: string) => call<ExecResult>('device:restore', serial, pkg),
  setSetting: (serial: string, scope: string, name: string, value: string) => call<ExecResult>('device:setSetting', serial, scope, name, value),
  getSetting: (serial: string, scope: string, name: string) => call<string>('device:getSetting', serial, scope, name),
  killBackground: (serial: string) => call<ExecResult>('device:killBackground', serial),
  forceStop: (serial: string, pkg: string) => call<ExecResult>('device:forceStop', serial, pkg),
  trimCaches: (serial: string) => call<ExecResult>('device:trimCaches', serial),
  planBuild: (serial: string, selected: string[], opts?: { features?: string[] }) => call<PlanPreview>('plan:build', serial, selected, opts),
  planRun: (serial: string, selected: string[], opts?: { features?: string[] }) => call<RunReport>('plan:run', serial, selected, opts),
  grandmaPreview: (serial: string, opts: GrandmaOptions) => call<GrandmaPlan>('grandma:preview', serial, opts),
  grandmaRun: (serial: string, opts: GrandmaOptions) => call<GrandmaRunReport>('grandma:run', serial, opts),
  grandmaVerify: (serial: string) => call<VerifyReport>('grandma:verify', serial),
  slowPreview: (serial: string, opts: SlowOptions) => call<SlowPlan>('slow:preview', serial, opts),
  slowRun: (serial: string, opts: SlowOptions) => call<SlowRunReport>('slow:run', serial, opts),
  slowDiagnose: (serial: string) => call<DiagnoseReport>('slow:diagnose', serial),
  analyseRun: (serial: string) => call<AnalyseResult>('analyse:run', serial),
  backupCreate: (serial: string) => call<BackupRecord>('backup:create', serial),
  backupList: () => call<BackupRecord[]>('backup:list'),
  backupRestore: (serial: string, id: string) => call<ExecResult>('backup:restore', serial, id),
  logsRead: () => call<LogEntry[]>('logs:read'),
  windowMinimize: () => call<void>('window:minimize'),
  windowMaximize: () => call<void>('window:maximize'),
  windowClose: () => call<void>('window:close'),
};
