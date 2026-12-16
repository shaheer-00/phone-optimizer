import type { DeviceExecutor, ActionLogEntry, ExecResult, GrandmaSnapshot, RoleHolders } from '@shared/types';
import { missingEssentials, type GrandmaPlan, type GrandmaRunBase, type VerifyReport } from '@shared/grandma';
import type { Store } from '../store/store';

function logId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Run an approved Simplify plan.
 *
 * Order is a safety property, not a preference:
 *   capture priors -> backup -> uninstalls -> disables -> app-ops -> settings,
 * with `adb_enabled 0` always last because it severs our own connection.
 */
export async function runGrandma(
  executor: DeviceExecutor,
  serial: string,
  plan: GrandmaPlan,
  store: Store,
  saveBackup: (snapshot: GrandmaSnapshot) => string,
): Promise<GrandmaRunBase> {
  const ran: ActionLogEntry[] = [];

  const log = (action: string, packageName: string, res: ExecResult) => {
    const entry: ActionLogEntry = {
      id: logId(), timestamp: new Date().toISOString(), action, packageName, serial,
      ok: res.ok, output: res.output, error: res.error,
    };
    store.appendLog(entry);
    ran.push(entry);
  };

  const safely = async (fn: () => Promise<ExecResult>): Promise<ExecResult> => {
    try { return await fn(); } catch (e) { return { ok: false, error: String(e) }; }
  };

  // 1. Capture what the phone looks like now, for the snapshot.
  let roles: RoleHolders = {};
  try { roles = await executor.getRoles(serial); } catch { roles = {}; }
  const ime = await executor.getDefaultIme(serial).catch(() => null);

  const appOps: GrandmaSnapshot['appOps'] = [];
  const seenOps = new Set<string>();
  for (const row of plan.privacy) {
    const key = `${row.packageName}|${row.op}`;
    if (seenOps.has(key)) continue;
    seenOps.add(key);
    const prior = await executor.getAppOp(serial, row.packageName, row.op).catch(() => 'unknown' as const);
    appOps.push({ packageName: row.packageName, op: row.op, prior });
  }

  const settings: GrandmaSnapshot['settings'] = [];
  for (const row of plan.setup) {
    const prior = await executor.getSetting(serial, row.scope, row.key).catch(() => '');
    settings.push({ scope: row.scope, key: row.key, prior: prior === '' ? null : prior });
  }

  // 2. Snapshot before the first change.
  const backupId = saveBackup({ essentials: { ...roles, ime }, appOps, settings });

  // 3. Removals, then disables.
  for (const row of plan.removals) {
    log('uninstall', row.packageName, await safely(() => executor.uninstallForUser(serial, row.packageName)));
  }
  for (const row of plan.disables) {
    log('disable', row.packageName, await safely(() => executor.disableForUser(serial, row.packageName)));
  }

  // 4. Privacy app-ops.
  for (const row of plan.privacy) {
    log(`app-op ${row.op}`, row.packageName, await safely(() => executor.setAppOp(serial, row.packageName, row.op, row.mode)));
  }

  // 5. Settings — except `adb_enabled`, which would cut the connection the
  //    essentials check needs. The caller applies it after verification.
  const adbOffPending = plan.setup.find((s) => s.key === 'adb_enabled') ?? null;
  for (const row of plan.setup) {
    if (row.key === 'adb_enabled') continue;
    log(`setting ${row.key}`, '', await safely(() => executor.setSetting(serial, row.scope, row.key, row.value)));
  }

  return {
    ran,
    skipped: plan.skipped,
    backupId,
    counts: {
      removed: plan.removals.length,
      disabled: plan.disables.length,
      appOps: plan.privacy.length,
      settings: plan.setup.length,
    },
    failed: ran.filter((r) => !r.ok).length,
    adbOffPending,
  };
}

export interface VerifyReportLocal {
  missing: string[];
  healed: string[];
}

/**
 * Re-check the essentials after a run and put back anything that vanished.
 * Runs before the UI may call the run successful.
 */
export async function verifyEssentials(
  executor: DeviceExecutor,
  serial: string,
  store: Store,
): Promise<VerifyReport> {
  let roles: RoleHolders = {};
  try { roles = await executor.getRoles(serial); } catch { /* older phone: no roles */ }
  let ime: string | null = null;
  try { ime = await executor.getDefaultIme(serial); } catch { /* ignore */ }
  let accessibility: string[] = [];
  try { accessibility = await executor.getAccessibilityPackages(serial); } catch { /* ignore */ }
  let installed: string[] = [];
  try { installed = (await executor.listPackages(serial)).map((p) => p.packageName); } catch { /* ignore */ }

  const missing = missingEssentials({ roles, ime, accessibility, installed });
  const healed: string[] = [];

  for (const pkg of missing) {
    let res: ExecResult;
    try { res = await executor.restore(serial, pkg); } catch (e) { res = { ok: false, error: String(e) }; }
    const entry: ActionLogEntry = {
      id: logId(), timestamp: new Date().toISOString(),
      action: res.ok ? 'self-heal essential' : 'self-heal failed',
      packageName: pkg, serial, ok: res.ok, output: res.output, error: res.error,
    };
    store.appendLog(entry);
    if (res.ok) healed.push(pkg);
  }

  return { missing, healed };
}
