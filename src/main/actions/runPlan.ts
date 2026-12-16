import type { DeviceExecutor, ActionLogEntry, GrandmaSnapshot } from '@shared/types';
import type { BuildPlanResult } from '@shared/safety';
import type { Store } from '../store/store';

export interface RunPlanResult {
  ran: { packageName: string; action: string; ok: boolean; output?: string; error?: string }[];
  skipped: { packageName: string; reason: string }[];
  log: ActionLogEntry[];
}

function logId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Execute an approved plan. Only entries in `plan.changes` run; `plan.rejected`
 * are recorded as skipped. Every attempt is appended to the store's action log.
 */
export async function runPlan(
  executor: DeviceExecutor,
  serial: string,
  plan: BuildPlanResult,
  store: Store,
): Promise<RunPlanResult> {
  const ran: RunPlanResult['ran'] = [];
  const skipped = plan.rejected.map((r) => ({ packageName: r.packageName, reason: r.reason ?? 'rejected' }));
  const log: ActionLogEntry[] = [];

  for (const change of plan.changes) {
    let res: { ok: boolean; output?: string; error?: string };
    try {
      res =
        change.action === 'uninstall'
          ? await executor.uninstallForUser(serial, change.packageName)
          : await executor.disableForUser(serial, change.packageName);
    } catch (e) {
      res = { ok: false, error: String(e) };
    }
    ran.push({ packageName: change.packageName, action: change.action, ...res });
    const entry: ActionLogEntry = {
      id: logId(),
      timestamp: new Date().toISOString(),
      action: change.action,
      packageName: change.packageName,
      serial,
      ok: res.ok,
      output: res.output,
      error: res.error,
    };
    store.appendLog(entry);
    log.push(entry);
  }

  for (const s of skipped) {
    const entry: ActionLogEntry = {
      id: logId(),
      timestamp: new Date().toISOString(),
      action: 'skipped',
      packageName: s.packageName,
      serial,
      ok: false,
      error: s.reason,
    };
    store.appendLog(entry);
    log.push(entry);
  }

  return { ran, skipped, log };
}

/**
 * Restore a backup: re-enable then reinstall every package recorded as enabled,
 * then replay the Simplify snapshot's app-op modes and settings.
 *
 * Order matters: packages first, and `adb_enabled` last, because writing it to 0
 * would cut the connection the rest of the restore needs.
 */
export async function restoreBackup(
  executor: DeviceExecutor,
  serial: string,
  packages: { packageName: string; enabled: boolean }[],
  store: Store,
  grandma?: GrandmaSnapshot,
): Promise<RunPlanResult> {
  const ran: RunPlanResult['ran'] = [];
  const log: ActionLogEntry[] = [];

  const record = (action: string, packageName: string, res: { ok: boolean; output?: string; error?: string }) => {
    const entry: ActionLogEntry = {
      id: logId(),
      timestamp: new Date().toISOString(),
      action,
      packageName,
      serial,
      ok: res.ok,
      output: res.output,
      error: res.error,
    };
    store.appendLog(entry);
    log.push(entry);
    ran.push({ packageName, action, ...res });
  };

  for (const p of packages) {
    if (!p.enabled) continue; // only restore what was enabled before
    // enable() clears `disable-user`; install-existing alone does not
    // reliably do that across OEMs, so both run.
    let res: { ok: boolean; output?: string; error?: string };
    try {
      const enabled = await executor.enable(serial, p.packageName);
      const installed = await executor.restore(serial, p.packageName);
      res = {
        ok: enabled.ok || installed.ok,
        output: [enabled.output, installed.output].filter(Boolean).join(' · ') || undefined,
        error: enabled.ok || installed.ok ? undefined : enabled.error ?? installed.error,
      };
    } catch (e) {
      res = { ok: false, error: String(e) };
    }
    record('restore', p.packageName, res);
  }

  if (grandma) {
    for (const a of grandma.appOps) {
      if (!a.prior || a.prior === 'unknown') {
        record('restore app-op', a.packageName, { ok: false, error: `${a.op}: previous mode unknown, left as is` });
        continue;
      }
      let res: { ok: boolean; output?: string; error?: string };
      try {
        res = await executor.setAppOp(serial, a.packageName, a.op, a.prior);
      } catch (e) {
        res = { ok: false, error: String(e) };
      }
      record(`restore app-op ${a.op}`, a.packageName, res);
    }

    // adb_enabled last, whatever order the snapshot stored.
    const ordered = [...grandma.settings].sort((x, y) => Number(x.key === 'adb_enabled') - Number(y.key === 'adb_enabled'));
    for (const s of ordered) {
      let res: { ok: boolean; output?: string; error?: string };
      if (s.prior === null) {
        // The key did not exist before the run, so a revert must remove it —
        // writing a value would leave the phone changed.
        try {
          res = await executor.deleteSetting(serial, s.scope, s.key);
        } catch (e) {
          res = { ok: false, error: String(e) };
        }
        record(`restore setting ${s.key} (delete)`, '', res);
        continue;
      }
      try {
        res = await executor.setSetting(serial, s.scope, s.key, s.prior);
      } catch (e) {
        res = { ok: false, error: String(e) };
      }
      record(`restore setting ${s.key}`, '', res);
    }
  }

  return { ran, skipped: [], log };
}
