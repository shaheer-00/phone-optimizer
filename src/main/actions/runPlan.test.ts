import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '@main/store/store';
import { runPlan, restoreBackup } from '@main/actions/runPlan';
import type { BuildPlanResult } from '@shared/safety';
import type { DeviceExecutor, ExecResult } from '@shared/types';

let dir: string;
let store: Store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-store-'));
  store = new Store(dir);
});
afterEach(() => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

function fakeExecutor(record: string[], result: ExecResult = { ok: true, output: 'ok' }): DeviceExecutor {
  const mk = async (kind: string, serial: string, pkg: string) => {
    record.push(`${kind}:${serial}:${pkg}`);
    return result;
  };
  return {
    listDevices: async () => [],
    getDeviceInfo: async () => ({ serial: 'S', state: 'connected', model: '', brand: '', androidVersion: '', sdk: '' }),
    listPackages: async () => [],
    uninstallForUser: (s, p) => mk('uninstall', s, p),
    disableForUser: (s, p) => mk('disable', s, p),
    restore: (s, p) => mk('restore', s, p),
    setSetting: async () => result,
    deleteSetting: async () => result,
    setProp: async () => result,
    getProp: async () => '',
    getSetting: async () => '',
    killBackground: async () => result,
    forceStop: async () => result,
    trimCaches: async () => result,
    getMetrics: async () => ({ ram: null, storage: null, battery: null }),
    pairWireless: async () => result,
    connectWireless: async () => result,
    getRoles: async () => ({}),
    getDefaultIme: async () => null,
    getAccessibilityPackages: async () => [],
    getAppOp: async () => 'default',
    setAppOp: async () => result,
    enable: async () => result,
    getWmSize: async () => ({ physical: '1080x2400', override: null }),
    getWmDensity: async () => null,
    setWmSize: async () => result,
    setWmDensity: async () => result,
    setRestrictBackgroundData: async () => result,
    uninstallSystemUpdates: async () => result,
    compilePackage: async () => result,
    runBgDexopt: async () => result,
    diagnose: async () => ({ storage: [], wakeLocks: [], renderer: { setting: null, prop: null } }),
    analyse: async () => ({ apps: [], wakeLocks: [], capacityMah: null, drainMah: null, readErrors: [] }),
  };
}

describe('Store backups', () => {
  it('saves, lists and gets a backup', () => {
    store.saveBackup({ id: 'b1', deviceSerial: 'S1', timestamp: '2026-01-01T00:00:00Z', packages: [{ packageName: 'com.a', enabled: true }] });
    const list = store.listBackups();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('b1');
    expect(store.getBackup('b1')?.deviceSerial).toBe('S1');
  });

  it('rejects path traversal in getBackup', () => {
    expect(store.getBackup('../evil')).toBeNull();
  });

  it('returns null for missing backup', () => {
    expect(store.getBackup('nope')).toBeNull();
  });
});

describe('Store action log', () => {
  it('appends and reads newest-first', () => {
    store.appendLog({ id: '1', timestamp: 't1', action: 'uninstall', ok: true });
    store.appendLog({ id: '2', timestamp: 't2', action: 'disable', ok: false, error: 'x' });
    const log = store.readLog();
    expect(log).toHaveLength(2);
    expect(log[0].id).toBe('2'); // newest first
    expect(log[1].id).toBe('1');
  });

  it('empty when no log', () => {
    expect(store.readLog()).toEqual([]);
  });
});

describe('runPlan', () => {
  const plan: BuildPlanResult = {
    changes: [
      { packageName: 'com.a', action: 'uninstall', risk: 'safe' },
      { packageName: 'com.b', action: 'disable', risk: 'caution' },
    ],
    rejected: [{ packageName: 'com.locked', allow: false, reason: 'locked system package' }],
    warnings: [],
  };

  it('executes only planned changes and logs everything', async () => {
    const record: string[] = [];
    const res = await runPlan(fakeExecutor(record), 'SER', plan, store);
    expect(record).toEqual(['uninstall:SER:com.a', 'disable:SER:com.b']);
    expect(res.ran).toHaveLength(2);
    expect(res.skipped).toHaveLength(1);
    expect(res.skipped[0].packageName).toBe('com.locked');
    const log = store.readLog();
    // 2 ran + 1 skipped
    expect(log).toHaveLength(3);
  });

  it('records failures without throwing', async () => {
    const record: string[] = [];
    const res = await runPlan(fakeExecutor(record, { ok: false, error: 'boom' }), 'SER', plan, store);
    expect(res.ran.every((r) => !r.ok)).toBe(true);
    expect(store.readLog().filter((l) => !l.ok).length).toBeGreaterThanOrEqual(2);
  });

  it('catches executor exceptions', async () => {
    const ex = fakeExecutor([]);
    ex.uninstallForUser = async () => { throw new Error('kaboom'); };
    const res = await runPlan(ex, 'SER', plan, store);
    const a = res.ran.find((r) => r.packageName === 'com.a');
    expect(a?.ok).toBe(false);
    expect(a?.error).toContain('kaboom');
  });
});

describe('restoreBackup', () => {
  it('restores only packages recorded as enabled', async () => {
    const record: string[] = [];
    const res = await restoreBackup(
      fakeExecutor(record),
      'SER',
      [
        { packageName: 'com.a', enabled: true },
        { packageName: 'com.b', enabled: false },
        { packageName: 'com.c', enabled: true },
      ],
      store,
    );
    expect(record).toEqual(['restore:SER:com.a', 'restore:SER:com.c']);
    expect(res.ran).toHaveLength(2);
  });
});
