import { describe, it, expect } from 'vitest';
import { gateGrandmaPlan } from '@main/actions/gate';
import type { GrandmaPlan } from '@shared/grandma';
import type { PackageDbEntry, PackageInfo } from '@shared/types';

function pkg(name: string, over: Partial<PackageInfo> = {}): PackageInfo {
  return {
    id: name, name, packageName: name, system: true, user: false, disabled: false,
    risk: 'safe', action: 'uninstall', description: '', dependsOn: [], neededBy: [],
    featureTags: [], selected: false, ...over,
  };
}

function entry(name: string, risk: PackageDbEntry['risk']): PackageDbEntry {
  return {
    id: name, name, brand: 'any', category: 'oem', risk, description: '',
    dependsOn: [], neededBy: [], featureTags: [], action: 'disable', osScope: {},
    alternatives: [], source: 'test', verified: false,
  };
}

const packages: PackageInfo[] = [
  pkg('com.bloat.one'),
  pkg('com.bloat.two', { risk: 'caution' }),
  pkg('com.android.systemui', { risk: 'locked' }),
  pkg('com.android.dialer', { risk: 'expert' }),
];

const index = new Map<string, PackageDbEntry>([
  ['com.bloat.one', entry('com.bloat.one', 'safe')],
  ['com.bloat.two', entry('com.bloat.two', 'caution')],
  ['com.android.systemui', entry('com.android.systemui', 'locked')],
  ['com.android.dialer', entry('com.android.dialer', 'expert')],
]);

const protect = new Set(['com.android.dialer']);

function plan(over: Partial<GrandmaPlan> = {}): GrandmaPlan {
  return {
    removals: [{ packageName: 'com.bloat.one', name: 'One', risk: 'safe' }],
    disables: [{ packageName: 'com.bloat.two', name: 'Two', risk: 'caution' }],
    skipped: [], privacy: [], setup: [], protected: [...protect],
    ...over,
  };
}

describe('gateGrandmaPlan', () => {
  it('keeps an allowed removal and a disable mapped correctly', () => {
    const g = gateGrandmaPlan(packages, plan(), index, protect);
    expect(g.removals.map((r) => r.packageName)).toEqual(['com.bloat.one']);
    expect(g.disables.map((r) => r.packageName)).toEqual(['com.bloat.two']);
    expect(g.skipped).toEqual([]);
  });

  it('refuses a locked package even when the plan asks for it', () => {
    const g = gateGrandmaPlan(packages, plan({
      removals: [{ packageName: 'com.android.systemui', name: 'System UI', risk: 'safe' }],
    }), index, protect);
    expect(g.removals).toEqual([]);
    expect(g.skipped.some((s) => s.packageName === 'com.android.systemui')).toBe(true);
  });

  it('refuses an essential package even when the plan asks for it', () => {
    const g = gateGrandmaPlan(packages, plan({
      removals: [{ packageName: 'com.android.dialer', name: 'Dialer', risk: 'safe' }],
    }), index, protect);
    expect(g.removals).toEqual([]);
    expect(g.skipped.some((s) => s.packageName === 'com.android.dialer')).toBe(true);
  });

  it('refuses a package the phone does not have', () => {
    const g = gateGrandmaPlan(packages, plan({
      removals: [{ packageName: 'com.absent', name: 'Absent', risk: 'safe' }],
    }), index, protect);
    expect(g.removals).toEqual([]);
  });

  it('carries the plan\'s own skips through', () => {
    const g = gateGrandmaPlan(packages, plan({ skipped: [{ packageName: 'x', reason: 'unticked' }] }), index, protect);
    expect(g.skipped).toContainEqual({ packageName: 'x', reason: 'unticked' });
  });
});
