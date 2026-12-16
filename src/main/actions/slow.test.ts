import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '@main/store/store';
import { runSlow } from '@main/actions/slow';
import type { SlowPlan } from '@shared/slow';
import type { DeviceExecutor, ExecResult, GrandmaSnapshot } from '@shared/types';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-slow-'));
  store = new Store(dir);
});
afterEach(() => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

const ok: ExecResult = { ok: true, output: 'ok' };

function executor(order: string[]): DeviceExecutor {
  const mark = (s: string, res: ExecResult = ok) => { order.push(s); return Promise.resolve(res); };
  return {
    listDevices: async () => [],
    getDeviceInfo: async () => ({ serial: 'S', state: 'connected', model: '', brand: '', androidVersion: '', sdk: '' }),
    listPackages: async () => [],
    uninstallForUser: async () => ok,
    disableForUser: async () => ok,
    restore: async () => ok,
    setSetting: (s, scope, key, value) => mark(`setting:${scope}/${key}=${value}`),
    deleteSetting: (s, scope, key) => mark(`delete:${scope}/${key}`),
    setProp: (s, key, value) => mark(`prop:${key}=${value}`),
    getProp: async () => '',
    getSetting: async (s, scope, key) => (key === 'zen_mode' ? '1' : key === 'peak_refresh_rate' ? '120' : ''),
    killBackground: async () => mark('kill'),
    forceStop: async () => ok,
    trimCaches: async () => mark('trim'),
    getMetrics: async () => ({ ram: null, storage: null, battery: null }),
    pairWireless: async () => ok,
    connectWireless: async () => ok,
    getRoles: async () => ({}),
    getDefaultIme: async () => null,
    getAccessibilityPackages: async () => [],
    getAppOp: async () => 'allow',
    setAppOp: (s, p, op, mode) => mark(`appop:${p}/${op}=${mode}`),
    enable: async () => ok,
    getWmSize: async () => ({ physical: '1080x2400', override: null }),
    getWmDensity: async () => '420',
    setWmSize: (s, spec) => mark(`size:${spec}`),
    setWmDensity: (s, spec) => mark(`density:${spec}`),
    setRestrictBackgroundData: async (s, r) => mark(`netpolicy:${r}`),
    uninstallSystemUpdates: (s, p) => mark(`revert:${p}`),
    compilePackage: (s, p) => mark(`compile:${p}`),
    runBgDexopt: async () => mark('dexopt'),
    diagnose: async () => ({ storage: [], wakeLocks: [], renderer: { setting: null, prop: null } }),
    analyse: async () => ({ apps: [], wakeLocks: [], capacityMah: null, drainMah: null, readErrors: [] }),
  };
}

const plan: SlowPlan = {
  appOps: [{ packageName: 'com.app.one', op: 'WAKE_LOCK', mode: 'deny' }],
  settings: [{ scope: 'system', key: 'peak_refresh_rate', value: '60' }],
  renderer: 'skiavk',
  displayScaleFactor: 0.85,
  netPolicyRestrictBackground: true,
  revertUpdates: ['com.system.bloat'],
  compileApps: ['com.app.one'],
  maintenance: true,
  skipped: [],
};

describe('runSlow', () => {
  it('snapshots before the first change and records priors', async () => {
    const order: string[] = [];
    let snap: GrandmaSnapshot | null = null;
    const res = await runSlow(executor(order), 'S1', plan, store, (s) => { snap = s; order.push('backup'); return 'b1'; });

    expect(order[0]).toBe('backup');
    expect(res.backupId).toBe('b1');
    expect(snap!.appOps).toEqual([{ packageName: 'com.app.one', op: 'WAKE_LOCK', prior: 'allow' }]);
    expect(snap!.settings).toEqual([
      { scope: 'system', key: 'peak_refresh_rate', prior: '120' },
      { scope: 'global', key: 'debug.hwui.renderer', prior: null },
    ]);
    expect(snap!.wm).toEqual({ size: null, density: '420' });
  });

  it('runs guards, settings, renderer, network, scaling, app work, then maintenance', async () => {
    const order: string[] = [];
    await runSlow(executor(order), 'S1', plan, store, () => 'b1');
    expect(order).toEqual([
      'appop:com.app.one/WAKE_LOCK=deny',
      'setting:system/peak_refresh_rate=60',
      'netpolicy:true',
      'setting:global/debug.hwui.renderer=skiavk',
      'prop:debug.hwui.renderer=skiavk',
      'size:918x2040',
      'density:357',
      'revert:com.system.bloat',
      'compile:com.app.one',
      'trim',
      'kill',
      'dexopt',
    ]);
  });

  it('records the previous renderer so a revert can delete it', async () => {
    let snap: GrandmaSnapshot | null = null;
    await runSlow(executor([]), 'S1', plan, store, (s) => { snap = s; return 'b1'; });
    expect(snap!.settings.some((s) => s.key === 'debug.hwui.renderer' && s.prior === null)).toBe(true);
  });

  it('records why display scaling was skipped when the size cannot be read', async () => {
    const order: string[] = [];
    const ex = executor(order);
    ex.getWmSize = async () => ({ physical: null, override: null });
    const res = await runSlow(ex, 'S1', plan, store, () => 'b1');
    expect(order).not.toContain('size:918x2040');
    expect(res.ran.some((r) => !r.ok && /screen size/.test(r.error ?? ''))).toBe(true);
  });

  it('logs every action to the store', async () => {
    await runSlow(executor([]), 'S1', plan, store, () => 'b1');
    expect(store.readLog().length).toBeGreaterThanOrEqual(10);
  });

  it('counts failures without aborting the run', async () => {
    const ex = executor([]);
    ex.setWmSize = async () => ({ ok: false, error: 'boom' });
    const res = await runSlow(ex, 'S1', plan, store, () => 'b1');
    expect(res.failed).toBe(1);
    expect(res.ran.some((r) => r.action === 'pre-compile' && r.ok)).toBe(true);
  });
});
