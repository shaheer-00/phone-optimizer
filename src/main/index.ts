import { app, BrowserWindow, ipcMain, screen, shell } from 'electron';
import path from 'node:path';
import { AdbExecutor } from './executors/adbExecutor';
import { MockExecutor } from './executors/mockExecutor';
import { AdbRunner } from './adb/adbRunner';
import { locateBundledAdb } from './adb/locateAdb';
import { loadDbState, type DbState } from './db/loadDb';
import { checkForUpdate, rollback, reload, shouldCheck } from './db/uadUpdater';
import { validateUad, parseUad } from '@shared/uad';
import { writeUadCache, diffAgainst } from './db/loadDb';
import { Store } from './store/store';
import { buildPlan } from '@shared/safety';
import { runPlan, restoreBackup } from './actions/runPlan';
import { runGrandma, verifyEssentials } from './actions/grandma';
import { gateGrandmaPlan } from './actions/gate';
import { assessRisks, permissionGroups } from '@shared/analyser';
import { buildGrandmaPlan, type GrandmaOptions } from '@shared/grandma';
import { buildSlowPlan, type SlowOptions } from '@shared/slow';
import { runSlow } from './actions/slow';
import { GRAPHICS_PROP } from './adb/adbRunner';
import { resolveProtectSet } from '@shared/protect';
import { readPrefs, writePrefs } from './prefs';
import { GRAPHICS_RENDERERS } from './adb/adbRunner';
import { enrichPackage, packagesForFeatures, type ClassifyContext } from '@shared/riskEngine';
import { IPC_CHANNELS } from '@shared/ipc';
import { isAllowedExternalUrl } from '@shared/externalLinks';
import type { AppInfo, DbInfo, DeviceExecutor, DeviceInfo, PackageInfo, PlanOptions, PlanPreview, RunReport, BackupRecord, UadUpdateResult, GrandmaSnapshot } from '@shared/types';

interface ExecutorSetup {
  executor: DeviceExecutor;
  info: AppInfo;
}

function buildExecutor(): ExecutorSetup {
  const forcedMock = process.env.PHONE_OPTIMIZER_MOCK === '1';
  const appPath = app.getAppPath();
  const adbPath = locateBundledAdb({ appPath, resourcesPath: process.resourcesPath, isPackaged: app.isPackaged });

  const base: AppInfo = { mock: true, platform: process.platform, adbPath: adbPath ?? undefined };

  if (forcedMock || !adbPath) {
    return {
      executor: new MockExecutor(),
      info: { ...base, mock: true, mockReason: forcedMock ? 'forced' : 'adb-missing' },
    };
  }
  return { executor: new AdbExecutor(new AdbRunner(adbPath)), info: { ...base, mock: false } };
}

const { executor, info: appInfo } = buildExecutor();
console.log(`[phone-optimizer] executor=${appInfo.mock ? `mock(${appInfo.mockReason})` : 'adb'} adb=${appInfo.adbPath ?? 'n/a'}`);

function dbPaths() {
  return { appPath: app.getAppPath(), resourcesPath: process.resourcesPath, isPackaged: app.isPackaged, userDataDir: app.getPath('userData') };
}

let dbState: DbState = loadDbState(dbPaths());
console.log(`[phone-optimizer] db entries=${dbState.index.size} uad=${dbState.uad.size} source=${dbState.source} errors=${dbState.errors.length}`);

function dbInfo(): DbInfo {
  return {
    version: dbState.localDb.version,
    updatedAt: dbState.localDb.updatedAt,
    entryCount: dbState.index.size,
    source: dbState.source,
    errors: dbState.errors,
    uad: dbState.uadMeta
      ? { ...dbState.uadMeta, entryCount: dbState.uad.size }
      : null,
  };
}

let mainWindow: BrowserWindow | null = null;

// The store lives in the per-user app data folder (backups + action log).
let store: Store | null = null;
function getStore(): Store {
  if (!store) store = new Store(app.getPath('userData'));
  return store;
}

/** Authoritative enriched package list for a serial. Cached so the plan gate
 *  never trusts renderer-supplied risk levels. */
const pkgCache = new Map<string, PackageInfo[]>();

async function loadEnrichedPackages(serial: string): Promise<PackageInfo[]> {
  const raw = await executor.listPackages(serial);
  let device: DeviceInfo | null = null;
  try {
    device = await executor.getDeviceInfo(serial);
  } catch {
    device = null;
  }
  const ctx: ClassifyContext = { device, index: dbState.index, crossCheck: dbState.crossCheck };
  const enriched = raw.map((p) => enrichPackage(p, ctx));
  pkgCache.set(serial, enriched);
  return enriched;
}

function buildPreview(serial: string, selectedNames: string[], opts: PlanOptions = {}): PlanPreview {
  const installed = pkgCache.get(serial) ?? [];
  const selectedSet = new Set(selectedNames);
  const selected = installed.filter((p) => selectedSet.has(p.packageName));
  const protectedByFeature = packagesForFeatures(dbState.index, (opts.features ?? []) as any);
  const plan = buildPlan(selected, installed, dbState.index, { protectedByFeature });
  return {
    changes: plan.changes,
    rejected: plan.rejected,
    warnings: plan.warnings,
    installedCount: installed.length,
  };
}

/** Snapshot the current package states for a device and persist them. */
function makeBackup(serial: string, snapshot?: GrandmaSnapshot, field: 'grandma' | 'changes' = 'grandma'): BackupRecord | null {
  const installed = pkgCache.get(serial);
  if (!installed) return null;
  const id = `${serial.replace(/[^a-zA-Z0-9]/g, '_')}-${Date.now()}`;
  const record: BackupRecord = {
    id,
    deviceSerial: serial,
    timestamp: new Date().toISOString(),
    packages: installed.map((p) => ({ packageName: p.packageName, enabled: !p.disabled, risk: p.risk })),
    ...(snapshot ? { [field]: snapshot } as Partial<BackupRecord> : {}),
  };
  getStore().saveBackup(record);
  return record;
}

/** Everything the Simplify screen needs to decide: packages, what the phone
 *  says its essentials are, and the resulting protect set. */
async function grandmaContext(serial: string) {
  const packages = await loadEnrichedPackages(serial);
  const [roles, ime, accessibility] = await Promise.all([
    executor.getRoles(serial).catch(() => ({})),
    executor.getDefaultIme(serial).catch(() => null),
    executor.getAccessibilityPackages(serial).catch(() => []),
  ]);
  const protect = resolveProtectSet({
    roles,
    ime,
    accessibility,
    installed: packages.map((p) => p.packageName),
  });
  return { packages, protect };
}

/** Run an action and append one entry to the action log (safety rule: log every action). */
async function logged(serial: string, label: string, fn: () => Promise<{ ok: boolean; output?: string; error?: string }>) {
  let res: { ok: boolean; output?: string; error?: string };
  try {
    res = await fn();
  } catch (e) {
    res = { ok: false, error: String(e) };
  }
  getStore().appendLog({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    action: label,
    serial,
    ok: res.ok,
    output: res.output,
    error: res.error,
  });
  return res;
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const w = Math.min(1280, width);
  const h = Math.min(800, height);
  mainWindow = new BrowserWindow({
    width: w,
    height: h,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    backgroundColor: '#14171A',
    show: false,
    // Packaged builds take the icon from the executable; dev needs a file.
    ...(app.isPackaged ? {} : { icon: path.join(app.getAppPath(), 'build', 'icon-256.png') }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  // The renderer is a local file: never let it navigate away or spawn windows.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) event.preventDefault();
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  // Launch check: at most once a day. Silent, never touches the phone.
  if (shouldCheck(app.getPath('userData'))) {
    checkForUpdate({ ...dbPaths(), state: dbState })
      .then((res) => {
        if (res.ok) {
          dbState = reload(dbPaths());
          console.log(`[phone-optimizer] uad updated entries=${res.entryCount}`);
          mainWindow?.webContents.send('uad:updated', res);
        } else {
          console.log(`[phone-optimizer] uad check skipped: ${res.reason}`);
        }
      })
      .catch((e) => console.log('[phone-optimizer] uad check error', String(e)));
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function registerHandlers() {
  const handlers: Record<string, (...args: any[]) => Promise<unknown>> = {
    [IPC_CHANNELS.APP_INFO]: () => Promise.resolve(appInfo),
    // Only the links hard-coded in About may leave the app.
    [IPC_CHANNELS.OPEN_EXTERNAL]: async (url: string) => {
      if (!isAllowedExternalUrl(url)) return { ok: false, error: 'link not allowed' };
      try {
        await shell.openExternal(url);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    },
    [IPC_CHANNELS.GET_PREFS]: () => Promise.resolve(readPrefs(app.getPath('userData'))),
    [IPC_CHANNELS.SET_REAPPLY]: (renderer: string | null) => {
      if (renderer !== null && !GRAPHICS_RENDERERS.has(renderer)) {
        return Promise.resolve({ ok: false, error: `renderer not allowed: ${renderer}` });
      }
      const prefs = readPrefs(app.getPath('userData'));
      writePrefs(app.getPath('userData'), { ...prefs, reapplyRenderer: renderer });
      return Promise.resolve({ ok: true });
    },
    [IPC_CHANNELS.DATA_INFO]: () => {
      const s = getStore();
      return Promise.resolve({
        userDataDir: s.basePath,
        backupCount: s.listBackups().length,
        logCount: s.countLog(),
        appVersion: app.getVersion(),
        electronVersion: process.versions.electron ?? '',
      });
    },
    [IPC_CHANNELS.CLEAR_LOG]: () => {
      getStore().clearLog();
      return Promise.resolve({ ok: true });
    },
    [IPC_CHANNELS.DB_INFO]: () => Promise.resolve(dbInfo()),
    [IPC_CHANNELS.UAD_CHECK]: async (installedPackages?: string[]): Promise<UadUpdateResult> => {
      const res = await checkForUpdate({ ...dbPaths(), state: dbState, installedPackages });
      if (res.ok) dbState = reload(dbPaths());
      return res;
    },
    [IPC_CHANNELS.UAD_ROLLBACK]: () => {
      rollback(app.getPath('userData'));
      dbState = reload(dbPaths());
      return Promise.resolve(dbInfo());
    },
    [IPC_CHANNELS.UAD_IMPORT_FILE]: async (rawJson: string): Promise<UadUpdateResult> => {
      const validation = validateUad(rawJson, { previousCount: dbState.uad.size });
      if (!validation.ok) return { ok: false, reason: validation.reason };
      const parsed = parseUad(JSON.parse(rawJson));
      const next = new Map(parsed.entries.map((e) => [e.id, e]));
      const diff = diffAgainst(dbState, next);
      writeUadCache(app.getPath('userData'), rawJson);
      dbState = reload(dbPaths());
      return { ok: true, entryCount: validation.entryCount, diff };
    },
    [IPC_CHANNELS.DEVICES_LIST]: () => executor.listDevices(),
    [IPC_CHANNELS.DEVICE_INFO]: (serial: string) => executor.getDeviceInfo(serial),
    [IPC_CHANNELS.DEVICE_PACKAGES]: async (serial: string, filter?: string) => {
      const enriched = await loadEnrichedPackages(serial);
      if (!filter) return enriched;
      if (filter === 'system') return enriched.filter((p) => p.system);
      if (filter === 'user') return enriched.filter((p) => p.user);
      if (filter === 'disabled') return enriched.filter((p) => p.disabled);
      return enriched;
    },
    [IPC_CHANNELS.DEVICE_METRICS]: (serial: string) => executor.getMetrics(serial),
    // Wireless debugging touches no phone package: it only asks adb to connect.
    [IPC_CHANNELS.WIRELESS_PAIR]: async (host: string, port: number, code: string) => {
      const res = await logged(`${host}:${port}`, 'pair wireless debugging', () => executor.pairWireless(host, port, code));
      if (res.ok) void pollDevicesOnce();
      return res;
    },
    [IPC_CHANNELS.WIRELESS_CONNECT]: async (host: string, port: number) => {
      const res = await logged(`${host}:${port}`, 'connect wireless debugging', () => executor.connectWireless(host, port));
      if (res.ok) void pollDevicesOnce();
      return res;
    },    [IPC_CHANNELS.UNINSTALL]: (serial: string, pkg: string) => executor.uninstallForUser(serial, pkg),
    [IPC_CHANNELS.DISABLE]: (serial: string, pkg: string) => executor.disableForUser(serial, pkg),
    [IPC_CHANNELS.RESTORE]: (serial: string, pkg: string) => executor.restore(serial, pkg),
    [IPC_CHANNELS.SET_SETTING]: (serial: string, scope: string, name: string, value: string) =>
      logged(serial, `setting ${name}=${value}`, () => executor.setSetting(serial, scope, name, value)),
    [IPC_CHANNELS.GET_SETTING]: (serial: string, scope: string, name: string) => executor.getSetting(serial, scope, name),
    [IPC_CHANNELS.KILL_BACKGROUND]: (serial: string) =>
      logged(serial, 'clean RAM (kill-all)', () => executor.killBackground(serial)),
    [IPC_CHANNELS.FORCE_STOP]: (serial: string, pkg: string) =>
      logged(serial, `force-stop ${pkg}`, () => executor.forceStop(serial, pkg)),
    [IPC_CHANNELS.TRIM_CACHES]: (serial: string) =>
      logged(serial, 'trim caches', () => executor.trimCaches(serial)),

    // ---- safety-gated actions ----
    [IPC_CHANNELS.PLAN_BUILD]: async (serial: string, selected: string[], opts?: PlanOptions): Promise<PlanPreview> => {
      if (pkgCache.size === 0 || !pkgCache.has(serial)) await loadEnrichedPackages(serial);
      return buildPreview(serial, selected, opts);
    },
    [IPC_CHANNELS.PLAN_RUN]: async (serial: string, selected: string[], opts?: PlanOptions): Promise<RunReport> => {
      // Re-derive authoritative state; never trust renderer.
      await loadEnrichedPackages(serial);
      const installed = pkgCache.get(serial) ?? [];
      const selectedSet = new Set(selected);
      const sel = installed.filter((p) => selectedSet.has(p.packageName));
      const protectedByFeature = packagesForFeatures(dbState.index, (opts?.features ?? []) as any);
      const plan = buildPlan(sel, installed, dbState.index, { protectedByFeature });
      if (plan.changes.length === 0) {
        return { ran: [], skipped: plan.rejected.map((r) => ({ packageName: r.packageName, reason: r.reason ?? 'rejected' })) };
      }
      // Backup BEFORE any change (mandatory safety rule).
      const backup = makeBackup(serial);
      const result = await runPlan(executor, serial, plan, getStore());
      pkgCache.delete(serial); // force refresh next read
      return {
        ran: result.ran,
        skipped: result.skipped,
        backupId: backup?.id,
      };
    },

    // ---- backups / logs ----
    [IPC_CHANNELS.BACKUP_CREATE]: (serial: string) => Promise.resolve(makeBackup(serial)),
    [IPC_CHANNELS.BACKUP_LIST]: () => Promise.resolve(getStore().listBackups()),
    [IPC_CHANNELS.BACKUP_RESTORE]: async (serial: string, backupId: string) => {
      const record = getStore().getBackup(backupId);
      if (!record) return { ok: false, error: `backup ${backupId} not found` };
      const result = await restoreBackup(executor, serial, record.packages, getStore(), record.grandma ?? record.changes);
      pkgCache.delete(serial);
      const failed = result.ran.filter((r) => !r.ok);
      return {
        ok: failed.length === 0,
        output: `restored ${result.ran.length - failed.length}/${result.ran.length}`,
        error: failed.length ? `${failed.length} failed` : undefined,
      };
    },
    [IPC_CHANNELS.LOGS_READ]: () => Promise.resolve(getStore().readLog()),

    // ---- grandma mode (simplify) ----
    [IPC_CHANNELS.GRANDMA_PREVIEW]: async (serial: string, opts: GrandmaOptions) => {
      const { packages, protect } = await grandmaContext(serial);
      return buildGrandmaPlan(packages, dbState.index, protect, opts);
    },
    [IPC_CHANNELS.GRANDMA_RUN]: async (serial: string, opts: GrandmaOptions) => {
      // Re-derive everything; never trust the renderer's plan.
      const { packages, protect } = await grandmaContext(serial);
      const plan = buildGrandmaPlan(packages, dbState.index, protect, opts);
      // Everything still passes the central safety gate.
      const gated = gateGrandmaPlan(packages, plan, dbState.index, protect);
      const finalPlan = { ...plan, ...gated };

      const report = await runGrandma(executor, serial, finalPlan, getStore(), (snap) => makeBackup(serial, snap)?.id ?? '');
      const verify = await verifyEssentials(executor, serial, getStore());

      // Debugging is switched off only now: doing it earlier would cut the
      // connection the verification just used.
      if (report.adbOffPending) {
        let res: { ok: boolean; output?: string; error?: string };
        try {
          res = await executor.setSetting(serial, 'global', 'adb_enabled', '0');
        } catch (e) {
          res = { ok: false, error: String(e) };
        }
        getStore().appendLog({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: new Date().toISOString(),
          action: 'setting adb_enabled',
          serial,
          ok: res.ok,
          output: res.output,
          error: res.error,
        });
      }

      pkgCache.delete(serial);
      return { ...report, verify };
    },
    [IPC_CHANNELS.GRANDMA_VERIFY]: (serial: string) => verifyEssentials(executor, serial, getStore()),

    // ---- slow phone ----
    [IPC_CHANNELS.SLOW_PREVIEW]: async (serial: string, opts: SlowOptions) => {
      const { packages, protect } = await grandmaContext(serial);
      return buildSlowPlan(packages, protect, opts);
    },
    [IPC_CHANNELS.SLOW_DIAGNOSE]: (serial: string) => executor.diagnose(serial),
    // The analyser is read-only: it never changes the phone.
    [IPC_CHANNELS.ANALYSE_RUN]: async (serial: string) => {
      const report = await executor.analyse(serial);
      return {
        report,
        findings: assessRisks(report, dbState.index),
        groups: permissionGroups(report),
      };
    },
    [IPC_CHANNELS.SLOW_RUN]: async (serial: string, opts: SlowOptions) => {
      const { packages, protect } = await grandmaContext(serial);
      const plan = buildSlowPlan(packages, protect, opts);
      const report = await runSlow(executor, serial, plan, getStore(), (snap) => makeBackup(serial, snap, 'changes')?.id ?? '');
      pkgCache.delete(serial);
      return report;
    },
    [IPC_CHANNELS.WINDOW_MINIMIZE]: () => {
      BrowserWindow.getFocusedWindow()?.minimize();
      return Promise.resolve();
    },
    [IPC_CHANNELS.WINDOW_MAXIMIZE]: () => {
      const win = BrowserWindow.getFocusedWindow();
      if (win) (win.isMaximized() ? win.unmaximize() : win.maximize());
      return Promise.resolve();
    },
    [IPC_CHANNELS.WINDOW_CLOSE]: () => {
      BrowserWindow.getFocusedWindow()?.close();
      return Promise.resolve();
    },
  };

  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (_event, ...args: unknown[]) => handler(...args));
  }
}

registerHandlers();

/** Watch the device list so the UI notices a phone being unplugged or appearing.
 *  Read-only: it never changes anything on the phone. */
const DEVICE_POLL_MS = 4000;
let deviceSignature = '';

async function pollDevicesOnce(): Promise<void> {
  try {
    const devices = await executor.listDevices();
    const signature = devices.map((d) => `${d.serial}:${d.state}`).sort().join('|');
    if (signature === deviceSignature) return;
    deviceSignature = signature;
    mainWindow?.webContents.send('devices:changed', devices);
    await reapplyRendererOnConnect(devices);
  } catch {
    // A failed query is not a state change we can report; try again next tick.
  }
}

/** The renderer change is runtime-only, so re-send it when a phone appears. */
async function reapplyRendererOnConnect(devices: Array<{ serial: string; state: string }>): Promise<void> {
  const renderer = readPrefs(app.getPath('userData')).reapplyRenderer;
  if (!renderer) return;
  const device = devices.find((d) => d.state === 'connected');
  if (!device) return;
  const setting = await executor
    .setSetting(device.serial, 'global', GRAPHICS_PROP, renderer)
    .catch(() => ({ ok: false as const }));
  const prop = await executor.setProp(device.serial, GRAPHICS_PROP, renderer).catch(() => ({ ok: false as const }));
  getStore().appendLog({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    action: 're-apply renderer on connect',
    serial: device.serial,
    ok: setting.ok && prop.ok,
    output: `${GRAPHICS_PROP}=${renderer}`,
    error: setting.ok && prop.ok ? undefined : 'one of the writes failed',
  });
}

function startDeviceWatcher(): void {
  const timer = setInterval(() => { void pollDevicesOnce(); }, DEVICE_POLL_MS);
  timer.unref?.();
  void pollDevicesOnce();
}

app.whenReady().then(() => startDeviceWatcher());

export {};
