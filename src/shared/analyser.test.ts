import { describe, it, expect } from 'vitest';
import { assessRisks, permissionGroups, topBattery, topUsage, type AnalyseReport, type AppFact } from '@shared/analyser';
import type { PackageDbEntry } from '@shared/types';

function app(name: string, over: Partial<AppFact> = {}): AppFact {
  return {
    packageName: name, uid: 10000, system: false, installer: 'com.android.vending',
    permissions: [], batteryMah: 0, usageMs: 0, ...over,
  };
}

function report(apps: AppFact[], over: Partial<AnalyseReport> = {}): AnalyseReport {
  return { apps, wakeLocks: [], capacityMah: 5000, drainMah: 800, readErrors: [], ...over };
}

function entry(id: string, risk: PackageDbEntry['risk']): PackageDbEntry {
  return {
    id, name: id, brand: 'any', category: 'oem', risk, description: '', dependsOn: [],
    neededBy: [], featureTags: [], action: 'disable', osScope: {}, alternatives: [], source: 't', verified: false,
  };
}

const index = new Map<string, PackageDbEntry>([
  ['com.good.app', entry('com.good.app', 'safe')],
]);

describe('assessRisks', () => {
  it('flags a sideloaded app that reads SMS and uses accessibility as high', () => {
    const findings = assessRisks(report([
      app('com.totally.fine', {
        installer: null,
        permissions: ['android.permission.RECEIVE_SMS', 'android.permission.BIND_ACCESSIBILITY_SERVICE'],
      }),
    ]), index);

    expect(findings).toHaveLength(1);
    expect(findings[0].level).toBe('high');
    expect(findings[0].reasons.join(' ')).toMatch(/accessibility/i);
    expect(findings[0].reasons.join(' ')).toMatch(/text messages/i);
  });

  it('leaves a store-installed app with no dangerous permissions alone', () => {
    expect(assessRisks(report([app('com.good.app')]), index)).toEqual([]);
  });

  it('flags device admin and overlay separately', () => {
    const admin = assessRisks(report([app('com.a', { permissions: ['android.permission.BIND_DEVICE_ADMIN'] })]), index);
    expect(admin[0].reasons.join(' ')).toMatch(/administrator/i);

    const overlay = assessRisks(report([app('com.b', { permissions: ['android.permission.SYSTEM_ALERT_WINDOW'] })]), index);
    expect(overlay[0].reasons.join(' ')).toMatch(/draw over/i);
  });

  it('notes an app missing from the database', () => {
    const f = assessRisks(report([app('com.unknown.app')]), index);
    expect(f[0].reasons.join(' ')).toMatch(/not in the package database/i);
    expect(f[0].level).toBe('low');
  });

  it('ranks the worse app first', () => {
    const f = assessRisks(report([
      app('com.mild', { installer: null }),
      app('com.bad', { installer: null, permissions: ['android.permission.BIND_ACCESSIBILITY_SERVICE', 'android.permission.BIND_DEVICE_ADMIN'] }),
    ]), index);
    expect(f[0].packageName).toBe('com.bad');
  });

  it('never uses the word malware', () => {
    const f = assessRisks(report([app('com.x', { installer: null, permissions: ['android.permission.BIND_ACCESSIBILITY_SERVICE'] })]), index);
    expect(JSON.stringify(f).toLowerCase()).not.toContain('malware');
  });
});

describe('topBattery and topUsage', () => {
  it('orders by mAh and drops zero rows', () => {
    const r = report([app('a', { batteryMah: 5 }), app('b', { batteryMah: 50 }), app('c')]);
    expect(topBattery(r).map((a) => a.packageName)).toEqual(['b', 'a']);
  });

  it('orders by foreground time', () => {
    const r = report([app('a', { usageMs: 1000 }), app('b', { usageMs: 9000 })]);
    expect(topUsage(r).map((a) => a.packageName)).toEqual(['b', 'a']);
  });
});

describe('permissionGroups', () => {
  it('counts holders and how many are system apps', () => {
    const r = report([
      app('com.a', { permissions: ['android.permission.CAMERA'] }),
      app('com.system.cam', { permissions: ['android.permission.CAMERA'], system: true }),
    ]);
    const cam = permissionGroups(r).find((g) => g.label === 'Camera');
    expect(cam?.count).toBe(2);
    expect(cam?.systemCount).toBe(1);
  });

  it('omits groups nobody holds', () => {
    expect(permissionGroups(report([app('a')]))).toEqual([]);
  });
});
