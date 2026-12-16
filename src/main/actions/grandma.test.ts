import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '@main/store/store';
import { runGrandma, verifyEssentials } from '@main/actions/grandma';
import type { GrandmaPlan } from '@shared/grandma';
import type { DeviceExecutor, ExecResult, GrandmaSnapshot, PackageInfo, RoleHolders } from '@shared/types';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-grun-'));
  store = new Store(dir);
});
afterEach(() => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

const ok: ExecResult = { ok: true, output: 'ok' };

function executor(order: string[], roles: RoleHolders = { dialer: 'com.android.dialer' }, installed = ['com.android.dialer', 'com.android.mms', 'com.android.inputmethod.latin']): DeviceExecutor {
  const mark = (s: string, res: ExecResult = ok) => { order.push(s); return Promise.resolve(res); };
  return {
    listDevices: async () => [],
    getDeviceInfo: async () => ({ serial: 'S', state: 'connected', model: '', brand: '', androidVersion: '', sdk: '' }),
    listPackages: async () => installed.map((p): PackageInfo => ({
      id: p, name: p, packageName: p, system: true, user: false, disabled: false,
      risk: 'safe', action: 'disable', dependsOn: [], neededBy: [], featureTags: [], selected: false,
    })),
    uninstallForUser: (s, p) => mark(`uninstall:${p}`),
    disableForUser: (s, p) => mark(`disable:${p}`),
    restore: (s, p) => mark(`restore:${p}`),
    setSetting: (s, scope, key, value) => mark(`setting:${scope}/${key}=${value}`),
    deleteSetting: async () => ok,
    setProp: async () => ok,
    getProp: async () => '',
    getSetting: async (s, scope, key) => (key === 'adb_enabled' ? '1' : '1.0'),
    killBackground: async () => ok,
    forceStop: async () => ok,
    trimCaches: async () => ok,
    getMetrics: async () => ({ ram: null, storage: null, battery: null }),
    pairWireless: async () => ok,
    connectWireless: async () => ok,
    getRoles: async () => roles,
    getDefaultIme: async () => 'com.android.inputmethod.latin',
    getAccessibilityPackages: async () => [],
    getAppOp: async () => 'allow',
    setAppOp: (s, p, op, mode) => mark(`appop:${p}/${op}=${mode}`),
    enable: (s, p) => mark(`enable:${p}`),
    getWmSize: async () => ({ physical: null, override: null }),
    getWmDensity: async () => null,
    setWmSize: async () => ok,
    setWmDensity: async () => ok,
    setRestrictBackgroundData: async () => ok,
    uninstallSystemUpdates: async () => ok,
    compilePackage: async () => ok,
    runBgDexopt: async () => ok,
    diagnose: async () => ({ storage: [], wakeLocks: [], renderer: { setting: null, prop: null } }),
    analyse: async () => ({ apps: [], wakeLocks: [], capacityMah: null, drainMah: null, readErrors: [] }),
  };
}

const plan: GrandmaPlan = {
  removals: [{ packageName: 'com.bloat.one', name: 'One', risk: 'safe' }],
  disables: [{ packageName: 'com.bloat.two', name: 'Two', risk: 'caution' }],
  skipped: [],
  privacy: [{ packageName: 'com.bank.app', op: 'CAMERA', mode: 'deny', reason: 'not needed' }],
  setup: [
    { scope: 'system', key: 'font_scale', value: '1.2', label: 'Larger text' },
    { scope: 'global', key: 'adb_enabled', value: '0', label: 'Turn off USB debugging' },
  ],
  protected: ['com.android.dialer'],
};

describe('runGrandma', () => {
  it('snapshots before the first change and records prior values', async () => {
    const order: string[] = [];
    let snapshot: GrandmaSnapshot | null = null;
    const res = await runGrandma(executor(order), 'S1', plan, store, (s) => { snapshot = s; order.push('backup'); return 'b1'; });

    expect(order[0]).toBe('backup');
    expect(res.backupId).toBe('b1');
    expect(snapshot!.essentials.dialer).toBe('com.android.dialer');
    expect(snapshot!.essentials.ime).toBe('com.android.inputmethod.latin');
    expect(snapshot!.appOps).toEqual([{ packageName: 'com.bank.app', op: 'CAMERA', prior: 'allow' }]);
    expect(snapshot!.settings.some((s) => s.key === 'adb_enabled' && s.prior === '1')).toBe(true);
  });

  it('runs uninstalls, then disables, then app-ops, then settings', async () => {
    const order: string[] = [];
    await runGrandma(executor(order), 'S1', plan, store, () => 'b1');
    const changes = order.filter((c) => !c.startsWith('get'));
    expect(changes).toEqual([
      'uninstall:com.bloat.one',
      'disable:com.bloat.two',
      'appop:com.bank.app/CAMERA=deny',
      'setting:system/font_scale=1.2',
    ]);
  });

  it('defers turning debugging off until the caller has verified the phone', async () => {
    const order: string[] = [];
    const res = await runGrandma(executor(order), 'S1', plan, store, () => 'b1');
    // Writing adb_enabled=0 would sever the connection the verify step needs.
    expect(order).not.toContain('setting:global/adb_enabled=0');
    expect(res.adbOffPending?.key).toBe('adb_enabled');
    expect(res.adbOffPending?.value).toBe('0');
  });

  it('logs every change', async () => {
    await runGrandma(executor([]), 'S1', plan, store, () => 'b1');
    const log = store.readLog();
    expect(log.filter((l) => l.ok).length).toBeGreaterThanOrEqual(3);
  });
});

describe('verifyEssentials', () => {
  it('reinstalls an essential that is no longer installed and reports it', async () => {
    const order: string[] = [];
    const res = await verifyEssentials(executor(order, { dialer: 'com.android.dialer', sms: 'com.android.mms' }, ['com.android.dialer']), 'S1', store);
    expect(res.missing).toContain('com.android.mms');
    expect(res.healed).toContain('com.android.mms');
    expect(order).toContain('restore:com.android.mms');
  });

  it('does nothing when every essential is present', async () => {
    const order: string[] = [];
    const res = await verifyEssentials(executor(order), 'S1', store);
    expect(res.missing).toEqual([]);
    expect(res.healed).toEqual([]);
    expect(order).toEqual([]);
  });
});
