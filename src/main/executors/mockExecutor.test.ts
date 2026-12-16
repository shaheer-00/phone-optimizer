import { describe, it, expect } from 'vitest';
import { MockExecutor } from '@main/executors/mockExecutor';

describe('MockExecutor', () => {
  const ex = new MockExecutor();

  it('lists a connected device', async () => {
    const devices = await ex.listDevices();
    expect(devices).toHaveLength(1);
    expect(devices[0].state).toBe('connected');
    expect(devices[0].serial).toBeTruthy();
  });

  it('returns device info', async () => {
    const devices = await ex.listDevices();
    const info = await ex.getDeviceInfo(devices[0].serial);
    expect(info.model).toContain('Galaxy');
    expect(info.brand).toBe('samsung');
    expect(info.androidVersion).toBe('14');
  });

  it('lists packages including locked entries', async () => {
    const devices = await ex.listDevices();
    const pkgs = await ex.listPackages(devices[0].serial);
    expect(pkgs.length).toBeGreaterThan(0);
    expect(pkgs.some((p) => p.risk === 'locked')).toBe(true);
    expect(pkgs.some((p) => p.packageName === 'com.samsung.android.honeyboard')).toBe(true);
  });

  it('filters system vs user packages', async () => {
    const devices = await ex.listDevices();
    const system = await ex.listPackages(devices[0].serial, 'system');
    const user = await ex.listPackages(devices[0].serial, 'user');
    expect(system.every((p) => p.system)).toBe(true);
    expect(user.every((p) => p.user)).toBe(true);
  });

  it('reports ok for uninstall/disable/restore', async () => {
    const devices = await ex.listDevices();
    const s = devices[0].serial;
    expect((await ex.uninstallForUser(s, 'com.foo')).ok).toBe(true);
    expect((await ex.disableForUser(s, 'com.foo')).ok).toBe(true);
    expect((await ex.restore(s, 'com.foo')).ok).toBe(true);
    expect((await ex.killBackground(s)).ok).toBe(true);
    expect((await ex.trimCaches(s)).ok).toBe(true);
  });

  it('returns deterministic metrics for the mock device', async () => {
    const devices = await ex.listDevices();
    const m = await ex.getMetrics(devices[0].serial);
    expect(m.ram?.usedPct).toBe(62);
    expect(m.storage?.totalGb).toBe(256);
    expect(m.battery?.levelPct).toBe(82);
    expect(m.battery?.charging).toBe(false);
  });
});
