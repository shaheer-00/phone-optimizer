import type { DeviceExecutor, ActionLogEntry, ExecResult, GrandmaSnapshot } from '@shared/types';
import type { SlowPlan, SlowRunReport } from '@shared/slow';
import type { Store } from '../store/store';

/** HWUI rendering backend. Settings row + live property, both needed. */
const RENDERER_KEY = 'debug.hwui.renderer';

function logId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Run an approved Slow Phone plan.
 *
 * The snapshot is written before the first change. Display scaling is
 * reversible with `wm size reset`, and its prior override is recorded so the
 * reset puts the phone back exactly as it was.
 */
export async function runSlow(
  executor: DeviceExecutor,
  serial: string,
  plan: SlowPlan,
  store: Store,
  saveBackup: (snapshot: GrandmaSnapshot) => string,
): Promise<SlowRunReport> {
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

  // 1. Capture priors.
  const appOps: GrandmaSnapshot['appOps'] = [];
  const seen = new Set<string>();
  for (const row of plan.appOps) {
    const key = `${row.packageName}|${row.op}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const prior = await executor.getAppOp(serial, row.packageName, row.op).catch(() => 'unknown' as const);
    appOps.push({ packageName: row.packageName, op: row.op, prior });
  }

  const settings: GrandmaSnapshot['settings'] = [];
  for (const row of plan.settings) {
    const prior = await executor.getSetting(serial, row.scope, row.key).catch(() => '');
    settings.push({ scope: row.scope, key: row.key, prior: prior === '' ? null : prior });
  }

  // The renderer is written twice (settings row + live property), so its prior
  // settings value must be captured like any other setting.
  let rendererPrior: string | null = null;
  if (plan.renderer) {
    const prior = await executor.getSetting(serial, 'global', RENDERER_KEY).catch(() => '');
    rendererPrior = prior === '' ? null : prior;
    settings.push({ scope: 'global', key: RENDERER_KEY, prior: rendererPrior });
  }

  let wm: GrandmaSnapshot['wm'];
  if (plan.displayScaleFactor !== null) {
    const size = await executor.getWmSize(serial).catch(() => ({ physical: null, override: null }));
    const density = await executor.getWmDensity(serial).catch(() => null);
    wm = { size: size.override, density };
  }

  // 2. Snapshot before the first change.
  const backupId = saveBackup({ essentials: {}, appOps, settings, ...(wm ? { wm } : {}) });

  // 3. App-op guards.
  for (const row of plan.appOps) {
    log(`app-op ${row.op}`, row.packageName, await safely(() => executor.setAppOp(serial, row.packageName, row.op, row.mode)));
  }

  // 4. Settings.
  for (const row of plan.settings) {
    log(`setting ${row.key}`, '', await safely(() => executor.setSetting(serial, row.scope, row.key, row.value)));
  }

  // 5. Network policy.
  if (plan.netPolicyRestrictBackground) {
    log('restrict background data', '', await safely(() => executor.setRestrictBackgroundData(serial, true)));
  }

  // 5b. Graphics renderer: settings row persists, property takes effect now.
  // A phone restart clears the property, which is the built-in escape hatch.
  if (plan.renderer) {
    log('renderer setting', '', await safely(() => executor.setSetting(serial, 'global', RENDERER_KEY, plan.renderer!)));
    log('renderer property', '', await safely(() => executor.setProp(serial, RENDERER_KEY, plan.renderer!)));
  }

  // 6. Display scaling: shrink both size and density together, or text reflows oddly.
  const factor = plan.displayScaleFactor;
  if (factor !== null) {
    const size = await executor.getWmSize(serial).catch(() => ({ physical: null, override: null }));
    const density = await executor.getWmDensity(serial).catch(() => null);
    const base = size.physical ?? size.override;
    if (base) {
      const [w, h] = base.split('x').map(Number);
      const target = `${Math.round(w * factor)}x${Math.round(h * factor)}`;
      log('display size', '', await safely(() => executor.setWmSize(serial, target)));
      if (density) {
        log('display density', '', await safely(() => executor.setWmDensity(serial, String(Math.round(Number(density) * factor)))));
      }
    } else {
      log('display size', '', { ok: false, error: 'screen size could not be read' });
    }
  }

  // 7. Per-app work.
  for (const pkg of plan.revertUpdates) {
    log('roll back updates', pkg, await safely(() => executor.uninstallSystemUpdates(serial, pkg)));
  }
  for (const pkg of plan.compileApps) {
    log('pre-compile', pkg, await safely(() => executor.compilePackage(serial, pkg)));
  }

  // 8. Maintenance last: it closes background processes, so nothing else may
  //    depend on them still running afterwards.
  if (plan.maintenance) {
    log('trim caches', '', await safely(() => executor.trimCaches(serial)));
    log('close background', '', await safely(() => executor.killBackground(serial)));
    log('dexopt job', '', await safely(() => executor.runBgDexopt(serial)));
  }

  return {
    ran,
    backupId,
    counts: {
      appOps: plan.appOps.length,
      settings: plan.settings.length,
      apps: plan.revertUpdates.length + plan.compileApps.length,
      commands: (plan.netPolicyRestrictBackground ? 1 : 0) + (plan.displayScaleFactor !== null ? 2 : 0) + (plan.maintenance ? 3 : 0),
    },
    failed: ran.filter((r) => !r.ok).length,
    skipped: plan.skipped,
  };
}
