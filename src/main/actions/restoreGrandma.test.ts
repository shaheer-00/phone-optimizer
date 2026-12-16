import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '@main/store/store';
import { restoreBackup } from '@main/actions/runPlan';
import type { DeviceExecutor, ExecResult, GrandmaSnapshot } from '@shared/types';

let dir: string;
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-grandma-'));
  store = new Store(dir);
});
afterEach(() => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

function recordingExecutor(order: string[]): DeviceExecutor {
  const ok: ExecResult = { ok: true, output: 'ok' };
  const mark = (s: string) => { order.push(s); return Promise.resolve(ok); };
  return {
    listDevices: async () => [],
    getDeviceInfo: async () => ({ serial: 'S', state: 'connected', model: '', brand: '', androidVersion: '', sdk: '' }),
    listPackages: async () => [],
    uninstallForUser: () => mark('uninstall'),
    disableForUser: () => mark('disable'),
    restore: (s, p) => mark(`restore:${p}`),
    setSetting: (s, scope, key, value) => mark(`setting:${scope}/${key}=${value}`),
    deleteSetting: (s, scope, key) => mark(`delete:${scope}/${key}`),
    setProp: (s, key, value) => mark(`prop:${key}=${value}`),
    getProp: async () => '',
    getSetting: async () => '',
    killBackground: async () => ok,
    forceStop: async () => ok,
    trimCaches: async () => ok,
    getMetrics: async () => ({ ram: null, storage: null, battery: null }),
    pairWireless: async () => ok,
    connectWireless: async () => ok,
    getRoles: async () => ({}),
    getDefaultIme: async () => null,
    getAccessibilityPackages: async () => [],
    getAppOp: async () => 'default',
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

const grandma: GrandmaSnapshot = {
  essentials: { dialer: 'com.android.dialer', ime: 'com.android.inputmethod.latin' },
  appOps: [
    { packageName: 'com.bank.app', op: 'CAMERA', prior: 'allow' },
    { packageName: 'com.bank.app', op: 'FINE_LOCATION', prior: 'unknown' },
  ],
  settings: [
    { scope: 'global', key: 'adb_enabled', prior: '1' },
    { scope: 'system', key: 'font_scale', prior: '1.0' },
    { scope: 'global', key: 'private_dns_mode', prior: null },
  ],
};

describe('restoreBackup with a grandma snapshot', () => {
  it('re-enables before reinstalling, then app-ops, then settings with adb last', async () => {
    const order: string[] = [];
    await restoreBackup(
      recordingExecutor(order),
      'S1',
      [{ packageName: 'com.bloat.one', enabled: true }],
      store,
      grandma,
    );
    expect(order).toEqual([
      'enable:com.bloat.one',
      'restore:com.bloat.one',
      'appop:com.bank.app/CAMERA=allow',
      'setting:system/font_scale=1.0',
      'delete:global/private_dns_mode',
      'setting:global/adb_enabled=1',
    ]);
  });

  it('skips app-ops whose prior mode could not be read', async () => {
    const order: string[] = [];
    await restoreBackup(recordingExecutor(order), 'S1', [], store, grandma);
    expect(order.some((c) => c.includes('FINE_LOCATION'))).toBe(false);
  });

  it('applies adb_enabled after every other setting', async () => {
    const order: string[] = [];
    await restoreBackup(recordingExecutor(order), 'S1', [], store, grandma);
    const settings = order.filter((c) => c.startsWith('setting:'));
    expect(settings[settings.length - 1]).toBe('setting:global/adb_enabled=1');
  });

  it('deletes a setting that did not exist before, instead of leaving it changed', async () => {
    const order: string[] = [];
    await restoreBackup(recordingExecutor(order), 'S1', [], store, grandma);
    expect(order).toContain('delete:global/private_dns_mode');
  });

  it('logs every restored change', async () => {
    await restoreBackup(recordingExecutor([]), 'S1', [{ packageName: 'com.bloat.one', enabled: true }], store, grandma);
    const log = store.readLog();
    expect(log.some((l) => l.action.includes('app-op'))).toBe(true);
    expect(log.some((l) => l.action.includes('setting'))).toBe(true);
  });

  it('still works for backups with no grandma block', async () => {
    const order: string[] = [];
    await restoreBackup(recordingExecutor(order), 'S1', [{ packageName: 'com.a', enabled: true }], store);
    expect(order).toEqual(['enable:com.a', 'restore:com.a']);
  });
});
