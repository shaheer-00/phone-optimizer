import { describe, it, expect } from 'vitest';
import { buildPlan, planHasBlockingWarnings, type BuildPlanOptions } from '@shared/safety';
import type { PackageInfo, PackageDbEntry } from '@shared/types';

function pkg(over: Partial<PackageInfo> & { packageName: string }): PackageInfo {
  return {
    id: over.packageName,
    name: over.packageName,
    system: false,
    user: true,
    disabled: false,
    risk: 'safe',
    action: 'uninstall',
    description: '',
    dependsOn: [],
    neededBy: [],
    featureTags: [],
    selected: true,
    ...over,
  };
}

function dbEntry(over: Partial<PackageDbEntry> & { id: string }): PackageDbEntry {
  const base: PackageDbEntry = {
    id: over.id,
    name: over.id,
    brand: 'any',
    category: 'oem',
    risk: 'safe',
    description: '',
    dependsOn: [],
    neededBy: [],
    featureTags: [],
    action: 'uninstall',
    osScope: {},
    alternatives: [],
    source: 'test',
    verified: false,
  };
  return { ...base, ...over };
}

describe('buildPlan — locked enforcement', () => {
  const index = new Map<string, PackageDbEntry>([
    ['com.locked', dbEntry({ id: 'com.locked', risk: 'locked' })],
    ['com.safe', dbEntry({ id: 'com.safe', risk: 'safe' })],
  ]);

  it('never allows a locked package, even if the UI claims it is safe', () => {
    const selected = [pkg({ packageName: 'com.locked', risk: 'safe', selected: true })];
    const r = buildPlan(selected, selected, index);
    expect(r.changes).toHaveLength(0);
    expect(r.rejected[0]).toMatchObject({ packageName: 'com.locked', allow: false, reason: 'locked system package' });
  });

  it('never allows a locked package even with a permissive allowedRisks set', () => {
    const selected = [pkg({ packageName: 'com.locked', risk: 'locked' })];
    const opts: BuildPlanOptions = { allowedRisks: new Set(['safe', 'caution', 'expert', 'locked', 'unlisted']) };
    const r = buildPlan(selected, selected, index, opts);
    expect(r.changes).toHaveLength(0);
  });

  it('allows a non-locked package', () => {
    const selected = [pkg({ packageName: 'com.safe', risk: 'safe' })];
    const r = buildPlan(selected, selected, index);
    expect(r.changes).toHaveLength(1);
  });
});

describe('buildPlan — feature protection', () => {
  const index = new Map<string, PackageDbEntry>([['com.bixby', dbEntry({ id: 'com.bixby' })]]);
  it('rejects feature-protected packages', () => {
    const selected = [pkg({ packageName: 'com.bixby' })];
    const r = buildPlan(selected, selected, index, { protectedByFeature: new Set(['com.bixby']) });
    expect(r.changes).toHaveLength(0);
    expect(r.rejected[0].reason).toMatch(/feature/);
  });
});

describe('buildPlan — risk allowlist', () => {
  const index = new Map<string, PackageDbEntry>();
  it('default allows safe/caution/expert but not unlisted', () => {
    const installed = [
      pkg({ packageName: 'com.safe', risk: 'safe' }),
      pkg({ packageName: 'com.caution', risk: 'caution' }),
      pkg({ packageName: 'com.expert', risk: 'expert' }),
      pkg({ packageName: 'com.unlisted', risk: 'unlisted' }),
    ];
    const r = buildPlan(installed, installed, index);
    expect(r.changes.map((c) => c.packageName).sort()).toEqual(['com.caution', 'com.expert', 'com.safe']);
    expect(r.rejected.find((x) => x.packageName === 'com.unlisted')?.allow).toBe(false);
  });
});

describe('buildPlan — validation', () => {
  const index = new Map<string, PackageDbEntry>();
  it('rejects injection attempts', () => {
    const bad = [pkg({ packageName: 'com.foo; rm -rf /', risk: 'safe' }), pkg({ packageName: 'com.ok', risk: 'safe' })];
    const r = buildPlan(bad, bad, index);
    expect(r.changes.map((c) => c.packageName)).toEqual(['com.ok']);
    expect(r.rejected[0].reason).toBe('invalid package name');
  });
});

describe('buildPlan — dependency warnings', () => {
  const index = new Map<string, PackageDbEntry>();
  it('warns when selecting a package another installed app depends on', () => {
    const installed = [
      pkg({ packageName: 'com.dep', dependsOn: ['com.base'] }),
      pkg({ packageName: 'com.base' }),
    ];
    const r = buildPlan([installed[1]], installed, index);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatchObject({ packageName: 'com.base', neededBy: ['com.dep'] });
    expect(planHasBlockingWarnings(r)).toBe(true);
  });

  it('no warning when dependent is also in the plan', () => {
    const installed = [
      pkg({ packageName: 'com.dep', dependsOn: ['com.base'] }),
      pkg({ packageName: 'com.base' }),
    ];
    const r = buildPlan(installed, installed, index);
    expect(r.warnings).toHaveLength(0);
  });

  it('warns from DB neededBy too', () => {
    const idx = new Map<string, PackageDbEntry>([['com.base', dbEntry({ id: 'com.base', neededBy: ['com.dep'] })]]);
    const installed = [pkg({ packageName: 'com.dep' }), pkg({ packageName: 'com.base' })];
    const r = buildPlan([installed[1]], installed, idx);
    expect(r.warnings[0].neededBy).toContain('com.dep');
  });
});

describe('buildPlan — action mapping', () => {
  const index = new Map<string, PackageDbEntry>();
  it('maps action to plan action, defaults disable', () => {
    const installed = [
      pkg({ packageName: 'com.u', action: 'uninstall' }),
      pkg({ packageName: 'com.d', action: 'disable' }),
    ];
    const r = buildPlan(installed, installed, index);
    expect(r.changes.find((c) => c.packageName === 'com.u')?.action).toBe('uninstall');
    expect(r.changes.find((c) => c.packageName === 'com.d')?.action).toBe('disable');
  });
});
