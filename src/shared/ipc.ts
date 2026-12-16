export const IPC_CHANNELS = {
  // app
  APP_INFO: 'app:info',
  OPEN_EXTERNAL: 'app:openExternal',
  GET_PREFS: 'app:getPrefs',
  SET_REAPPLY: 'app:setReapply',
  DATA_INFO: 'app:dataInfo',
  CLEAR_LOG: 'app:clearLog',
  DB_INFO: 'db:info',
  DB_IMPORT: 'db:importExternal',
  UAD_CHECK: 'db:checkUpdate',
  UAD_ROLLBACK: 'db:rollback',
  UAD_IMPORT_FILE: 'db:importUadFile',
  // device
  DEVICES_LIST: 'devices:list',
  DEVICE_INFO: 'device:info',
  DEVICE_PACKAGES: 'device:packages',
  DEVICE_METRICS: 'device:metrics',
  WIRELESS_PAIR: 'device:wirelessPair',
  WIRELESS_CONNECT: 'device:wirelessConnect',
  // actions
  UNINSTALL: 'device:uninstall',
  DISABLE: 'device:disable',
  RESTORE: 'device:restore',
  SET_SETTING: 'device:setSetting',
  GET_SETTING: 'device:getSetting',
  KILL_BACKGROUND: 'device:killBackground',
  FORCE_STOP: 'device:forceStop',
  TRIM_CACHES: 'device:trimCaches',
  // backups / logs
  BACKUP_CREATE: 'backup:create',
  BACKUP_LIST: 'backup:list',
  BACKUP_RESTORE: 'backup:restore',
  LOGS_READ: 'logs:read',
  // plan (safety-gated actions)
  PLAN_BUILD: 'plan:build',
  PLAN_RUN: 'plan:run',
  // grandma mode (simplify)
  GRANDMA_PREVIEW: 'grandma:preview',
  GRANDMA_RUN: 'grandma:run',
  GRANDMA_VERIFY: 'grandma:verify',
  // slow phone
  SLOW_PREVIEW: 'slow:preview',
  SLOW_RUN: 'slow:run',
  SLOW_DIAGNOSE: 'slow:diagnose',
  ANALYSE_RUN: 'analyse:run',
  // window
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
} as const;

export type IPCChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

export interface InvokeMap {
  [IPC_CHANNELS.APP_INFO]: { args: []; result: AppInfo };
  [IPC_CHANNELS.OPEN_EXTERNAL]: { args: [url: string]; result: { ok: boolean; error?: string } };
  [IPC_CHANNELS.GET_PREFS]: { args: []; result: { reapplyRenderer: string | null } };
  [IPC_CHANNELS.SET_REAPPLY]: { args: [renderer: string | null]; result: { ok: boolean; error?: string } };
  [IPC_CHANNELS.DATA_INFO]: { args: []; result: DataInfo };
  [IPC_CHANNELS.CLEAR_LOG]: { args: []; result: { ok: boolean } };
  [IPC_CHANNELS.DB_INFO]: { args: []; result: DbInfo };
  [IPC_CHANNELS.DB_IMPORT]: { args: [rawJson: string]; result: DbInfo };
  [IPC_CHANNELS.UAD_CHECK]: { args: [installedPackages?: string[]]; result: UadUpdateResult };
  [IPC_CHANNELS.UAD_ROLLBACK]: { args: []; result: DbInfo };
  [IPC_CHANNELS.UAD_IMPORT_FILE]: { args: [rawJson: string]; result: UadUpdateResult };
  [IPC_CHANNELS.DEVICES_LIST]: { args: []; result: Device[] };
  [IPC_CHANNELS.DEVICE_INFO]: { args: [serial: string]; result: DeviceInfo };
  [IPC_CHANNELS.DEVICE_PACKAGES]: { args: [serial: string, filter?: string]; result: PackageInfo[] };
  [IPC_CHANNELS.DEVICE_METRICS]: { args: [serial: string]; result: DeviceMetrics };
  [IPC_CHANNELS.WIRELESS_PAIR]: { args: [host: string, port: number, code: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.WIRELESS_CONNECT]: { args: [host: string, port: number]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.UNINSTALL]: { args: [serial: string, pkg: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.DISABLE]: { args: [serial: string, pkg: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.RESTORE]: { args: [serial: string, pkg: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.SET_SETTING]: { args: [serial: string, scope: string, name: string, value: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.GET_SETTING]: { args: [serial: string, scope: string, name: string]; result: string };
  [IPC_CHANNELS.KILL_BACKGROUND]: { args: [serial: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.FORCE_STOP]: { args: [serial: string, pkg: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.TRIM_CACHES]: { args: [serial: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.BACKUP_CREATE]: { args: [serial: string]; result: BackupRecord };
  [IPC_CHANNELS.BACKUP_LIST]: { args: []; result: BackupRecord[] };
  [IPC_CHANNELS.BACKUP_RESTORE]: { args: [serial: string, backupId: string]; result: { ok: boolean; output?: string; error?: string } };
  [IPC_CHANNELS.LOGS_READ]: { args: []; result: ActionLogEntry[] };
  [IPC_CHANNELS.PLAN_BUILD]: { args: [serial: string, selected: string[], opts?: PlanOptions]; result: PlanPreview };
  [IPC_CHANNELS.PLAN_RUN]: { args: [serial: string, selected: string[], opts?: PlanOptions]; result: RunReport };
  [IPC_CHANNELS.GRANDMA_PREVIEW]: { args: [serial: string, opts: GrandmaOptions]; result: GrandmaPlan };
  [IPC_CHANNELS.GRANDMA_RUN]: { args: [serial: string, opts: GrandmaOptions]; result: GrandmaRunReport };
  [IPC_CHANNELS.GRANDMA_VERIFY]: { args: [serial: string]; result: VerifyReport };
  [IPC_CHANNELS.SLOW_PREVIEW]: { args: [serial: string, opts: SlowOptions]; result: SlowPlan };
  [IPC_CHANNELS.SLOW_RUN]: { args: [serial: string, opts: SlowOptions]; result: SlowRunReport };
  [IPC_CHANNELS.SLOW_DIAGNOSE]: { args: [serial: string]; result: DiagnoseReport };
  [IPC_CHANNELS.ANALYSE_RUN]: { args: [serial: string]; result: AnalyseResult };
  [IPC_CHANNELS.WINDOW_MINIMIZE]: { args: []; result: void };
  [IPC_CHANNELS.WINDOW_MAXIMIZE]: { args: []; result: void };
  [IPC_CHANNELS.WINDOW_CLOSE]: { args: []; result: void };
}

import type { Device, DeviceInfo, PackageInfo, BackupRecord, ActionLogEntry, AppInfo, DbInfo, DataInfo, PlanOptions, PlanPreview, RunReport, UadUpdateResult, DeviceMetrics } from './types';
import type { GrandmaOptions, GrandmaPlan, GrandmaRunReport, VerifyReport } from './grandma';
import type { SlowOptions, SlowPlan, SlowRunReport, DiagnoseReport } from './slow';
import type { AnalyseReport, RiskFinding, PermissionGroup } from './analyser';

/** Everything the Analyse screen draws, computed in the main process. */
export interface AnalyseResult {
  report: AnalyseReport;
  findings: RiskFinding[];
  groups: PermissionGroup[];
}
