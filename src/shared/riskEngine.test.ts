import { describe, it, expect } from 'vitest';
import {
  classifyPackage,
  parseOneUi,
  inOsScope,
  packagesForFeatures,
  isSelectable,
  dependencyWarnings,
  enrichPackage,
  type ClassifyContext,
} from '@shared/riskEngine';
import { indexDb, loadPackageDb } from '@shared/packageDb';
import type { PackageInfo, CrossCheck } from '@shared/types';

function ctx(entries: any[], device?: any): ClassifyContext {
  const db = loadPackageDb({ version: 1, entries }).db!;
  return { index: indexDb(db), device: device ?? null };
}

const entries = [
  { id: 'com.safe', risk: 'safe', featureTags: [], dependsOn: [], neededBy: [] },
  { id: 'com.locked', risk: 'locked', featureTags: [], dependsOn: [], neededBy: [] },
  { id: 'com.bixby', risk: 'safe', featureTags: ['bixby'], dependsOn: [], neededBy: [] },
  { id: 'com.scoped', risk: 'safe', osScope: { minAndroid: 13 }, featureTags: [], dependsOn: [], neededBy: [] },
  { id: 'com.dep', risk: 'caution', dependsOn: ['com.base'], neededBy: [], featureTags: [] },
  { id: 'com.base', risk: 'caution', dependsOn: [], neededBy: [], featureTags: [] },
];

describe('classifyPackage', () => {
  it('unknown -> unlisted', () => {
    expect(classifyPackage('com.unknown', ctx(entries)).risk).toBe('unlisted');
  });

  it('keeps locked always locked', () => {
    expect(classifyPackage('com.locked', ctx(entries)).risk).toBe('locked');
    // even with an out-of-scope device
    expect(classifyPackage('com.locked', ctx(entries, { androidVersion: '6', brand: 'samsung' })).risk).toBe('locked');
  });

  it('downgrades out-of-scope entries to expert', () => {
    const c = ctx(entries, { androidVersion: '11', brand: 'samsung' });
    expect(classifyPackage('com.scoped', c).risk).toBe('expert');
  });

  it('keeps in-scope entries at their risk', () => {
    const c = ctx(entries, { androidVersion: '14', brand: 'samsung' });
    expect(classifyPackage('com.scoped', c).risk).toBe('safe');
  });
});

describe('osScope helpers', () => {
  it('parseOneUi converts vendor ints', () => {
    expect(parseOneUi('60100')).toBe(6.1);
    expect(parseOneUi('80000')).toBe(8);
    expect(parseOneUi('6.1')).toBe(6.1);
    expect(parseOneUi(undefined)).toBeUndefined();
  });

  it('inOsScope true when device unknown', () => {
    const c = ctx(entries);
    const entry = c.index.get('com.scoped')!;
    expect(inOsScope(entry, c)).toBe(true);
  });
});

describe('features picker', () => {
  it('returns packages matching selected features', () => {
    const c = ctx(entries);
    const keep = packagesForFeatures(c.index, ['bixby']);
    expect(keep.has('com.bixby')).toBe(true);
    expect(keep.size).toBe(1);
  });

  it('empty features keeps nothing', () => {
    const c = ctx(entries);
    expect(packagesForFeatures(c.index, []).size).toBe(0);
  });
});

describe('isSelectable', () => {
  const p = (over: Partial<PackageInfo>): PackageInfo => ({
    id: '1', name: 'x', packageName: 'com.x', system: false, user: true, disabled: false,
    risk: 'safe', action: 'disable', description: '', dependsOn: [], neededBy: [], featureTags: [], selected: false, ...over,
  });
  it('locked never selectable', () => {
    expect(isSelectable(p({ risk: 'locked' }))).toBe(false);
  });
  it('feature-guarded not selectable', () => {
    expect(isSelectable(p({ packageName: 'com.bixby' }), new Set(['com.bixby']))).toBe(false);
  });
  it('normal package selectable', () => {
    expect(isSelectable(p({}))).toBe(true);
  });
});

describe('dependencyWarnings', () => {
  it('warns when a selected package is depended on by an installed app', () => {
    const c = ctx(entries);
    const all = ['com.dep', 'com.base'].map((n) => enrichPackage({ id: n, packageName: n, system: false, user: true, disabled: false }, c));
    const selected = all.filter((p) => p.packageName === 'com.base');
    const warns = dependencyWarnings(selected, all);
    expect(warns).toHaveLength(1);
    expect(warns[0].packageName).toBe('com.base');
    expect(warns[0].neededBy).toContain('com.dep');
  });

  it('no warning if dependent also selected', () => {
    const c = ctx(entries);
    const all = ['com.dep', 'com.base'].map((n) => enrichPackage({ id: n, packageName: n, system: false, user: true, disabled: false }, c));
    const warns = dependencyWarnings(all, all);
    expect(warns).toHaveLength(0);
  });
});

describe('enrichPackage', () => {
  it('fills from DB and defaults unlisted', () => {
    const c = ctx(entries);
    const known = enrichPackage({ id: '1', packageName: 'com.safe', system: false, user: true, disabled: false }, c);
    expect(known.risk).toBe('safe');
    const unknown = enrichPackage({ id: '2', packageName: 'com.unknown.thing', system: false, user: true, disabled: false }, c);
    expect(unknown.risk).toBe('unlisted');
    expect(unknown.name).toBe('Thing');
  });

  it('carries rating provenance onto the package', () => {
    const c: ClassifyContext = { ...ctx(entries), crossCheck: new Map<string, CrossCheck>([['com.safe', 'agree']]) };
    const known = enrichPackage({ id: '1', packageName: 'com.safe', system: false, user: true, disabled: false }, c);
    expect(known.source).toBeTruthy();
    expect(known.crossCheck).toBe('agree');
  });

  it('says no independent rating when there is no cross-check entry', () => {
    const known = enrichPackage({ id: '1', packageName: 'com.safe', system: false, user: true, disabled: false }, ctx(entries));
    expect(known.crossCheck).toBe('none');
  });
});
