import { describe, it, expect } from 'vitest';
import { buildSlowPlan, isSlowPlanEmpty, SLOW_ROWS, type SlowOptions } from '@shared/slow';
import type { PackageInfo } from '@shared/types';

function pkg(name: string, over: Partial<PackageInfo> = {}): PackageInfo {
  return {
    id: name, name, packageName: name, system: false, user: true, disabled: false,
    risk: 'caution', action: 'disable', description: '', dependsOn: [], neededBy: [],
    featureTags: [], selected: false, ...over,
  };
}

const packages = [
  pkg('com.app.one'),
  pkg('com.app.two'),
  pkg('com.system.bloat', { system: true, user: false }),
  pkg('com.app.off', { disabled: true }),
  pkg('com.android.dialer', { system: true, user: false }),
];

const protect = new Set(['com.android.dialer']);

function opts(over: Partial<SlowOptions> = {}): SlowOptions {
  return {
    bootGuard: false, wakeLockGuard: false, foregroundGuard: false, guardApps: [],
    displayScale: 'off', refreshCap60: false, restrictBackgroundData: false,
    wifiScanOff: false, roamingOff: false, locationOff: false, quiet: 'off', renderer: 'keep',
    revertUpdates: [], compileApps: [], maintenance: false,
    ...over,
  };
}

describe('buildSlowPlan guards', () => {
  it('sets only the ops that were chosen, on the chosen apps', () => {
    const plan = buildSlowPlan(packages, protect, opts({ wakeLockGuard: true, guardApps: ['com.app.one'] }));
    expect(plan.appOps).toEqual([{ packageName: 'com.app.one', op: 'WAKE_LOCK', mode: 'deny' }]);
  });

  it('never touches protected or disabled packages', () => {
    const plan = buildSlowPlan(packages, protect, opts({
      bootGuard: true, wakeLockGuard: true, guardApps: ['com.android.dialer', 'com.app.off', 'com.missing'],
    }));
    expect(plan.appOps).toEqual([]);
    expect(plan.skipped.map((s) => s.reason)).toContain('essential package');
    expect(plan.skipped.map((s) => s.reason)).toContain('already disabled');
    expect(plan.skipped.map((s) => s.reason)).toContain('not installed');
  });

  it('sets all three guards when all are chosen', () => {
    const plan = buildSlowPlan(packages, protect, opts({ bootGuard: true, wakeLockGuard: true, foregroundGuard: true, guardApps: ['com.app.one'] }));
    expect(plan.appOps.map((a) => a.op).sort()).toEqual(['BOOT_COMPLETED', 'START_FOREGROUND', 'WAKE_LOCK']);
  });
});

describe('buildSlowPlan settings', () => {
  it('writes exactly the settings that were chosen', () => {
    const plan = buildSlowPlan(packages, protect, opts({ refreshCap60: true, wifiScanOff: true, roamingOff: true, locationOff: true, quiet: 'alarms' }));
    expect(plan.settings).toEqual([
      { scope: 'system', key: 'peak_refresh_rate', value: '60' },
      { scope: 'global', key: 'wifi_scan_always_enabled', value: '0' },
      { scope: 'global', key: 'wifi_scan_throttle_enabled', value: '1' },
      { scope: 'global', key: 'data_roaming', value: '0' },
      { scope: 'secure', key: 'location_mode', value: '0' },
      { scope: 'global', key: 'zen_mode', value: '3' },
    ]);
  });

  it('maps display scaling to a factor, and off to nothing', () => {
    expect(buildSlowPlan(packages, protect, opts({ displayScale: 'small' })).displayScaleFactor).toBe(0.85);
    expect(buildSlowPlan(packages, protect, opts({ displayScale: 'smaller' })).displayScaleFactor).toBe(0.75);
    expect(buildSlowPlan(packages, protect, opts()).displayScaleFactor).toBeNull();
  });

  it('keeps revert and compile targets that actually exist and are not essential', () => {
    const plan = buildSlowPlan(packages, protect, opts({
      revertUpdates: ['com.system.bloat', 'com.android.dialer', 'com.absent'],
      compileApps: ['com.app.one', 'com.android.dialer'],
    }));
    expect(plan.revertUpdates).toEqual(['com.system.bloat']);
    expect(plan.compileApps).toEqual(['com.app.one']);
  });

  it('passes the renderer through, and nothing when left alone', () => {
    expect(buildSlowPlan(packages, protect, opts({ renderer: 'skiavk' })).renderer).toBe('skiavk');
    expect(buildSlowPlan(packages, protect, opts()).renderer).toBeNull();
  });
});

describe('isSlowPlanEmpty', () => {
  it('is true for a plan that changes nothing', () => {
    expect(isSlowPlanEmpty(buildSlowPlan(packages, protect, opts()))).toBe(true);
  });

  it('is false once anything is selected', () => {
    expect(isSlowPlanEmpty(buildSlowPlan(packages, protect, opts({ maintenance: true })))).toBe(false);
  });
});

describe('honesty copy', () => {
  it('every row states both a gain and a loss', () => {
    for (const row of SLOW_ROWS) {
      expect(row.gain.length, row.key).toBeGreaterThan(10);
      expect(row.loss.length, row.key).toBeGreaterThan(10);
    }
  });
});
