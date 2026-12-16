import { describe, it, expect } from 'vitest';
import { loadPackageDb, indexDb, importExternalList, mergeDb } from '@shared/packageDb';

const goodDb = {
  version: 2,
  updatedAt: '2026-12-09',
  entries: [
    { id: 'com.a', name: 'A', brand: 'samsung', category: 'oem', risk: 'safe', description: '', dependsOn: [], neededBy: [], featureTags: ['bixby'], action: 'uninstall', osScope: {}, alternatives: [], source: 'x', verified: false },
    { id: 'com.b', name: 'B', brand: 'samsung', category: 'oem', risk: 'locked', description: '', dependsOn: [], neededBy: [], featureTags: [], action: 'disable', osScope: {}, alternatives: [], source: 'x', verified: false },
  ],
};

describe('loadPackageDb', () => {
  it('loads a valid DB', () => {
    const r = loadPackageDb(goodDb);
    expect(r.ok).toBe(true);
    expect(r.db?.entries).toHaveLength(2);
    expect(r.db?.version).toBe(2);
  });

  it('rejects a non-object', () => {
    expect(loadPackageDb(null).ok).toBe(false);
    expect(loadPackageDb('nope').ok).toBe(false);
  });

  it('drops entries with invalid ids', () => {
    const r = loadPackageDb({ version: 1, entries: [{ id: 'bad id;' }, { id: 'com.ok' }] });
    expect(r.db?.entries.map((e) => e.id)).toEqual(['com.ok']);
    expect(r.errors.some((e) => e.includes('invalid id'))).toBe(true);
  });

  it('defaults unknown risk to expert (never safe)', () => {
    const r = loadPackageDb({ version: 1, entries: [{ id: 'com.x', risk: 'whatever' }] });
    expect(r.db?.entries[0].risk).toBe('expert');
  });

  it('dedupes ids (first wins)', () => {
    const r = loadPackageDb({ version: 1, entries: [{ id: 'com.x', risk: 'safe' }, { id: 'com.x', risk: 'locked' }] });
    expect(r.db?.entries).toHaveLength(1);
    expect(r.db?.entries[0].risk).toBe('safe');
  });

  it('indexDb first-wins', () => {
    const r = loadPackageDb(goodDb);
    const idx = indexDb(r.db!);
    expect(idx.get('com.a')?.name).toBe('A');
    expect(idx.get('com.b')?.risk).toBe('locked');
  });
});

describe('importExternalList', () => {
  it('maps UAD-style removal levels to risk', () => {
    const uad = [
      { id: 'com.recommended', list: 'Oem', removal: 'Recommended', description: 'd' },
      { id: 'com.advanced', list: 'Aosp', removal: 'Advanced' },
      { id: 'com.expert', list: 'Google', removal: 'Expert' },
      { id: 'com.unsafe', list: 'Carrier', removal: 'Unsafe' },
      { id: 'com.unlisted', list: 'Misc', removal: 'Unlisted' },
    ];
    const out = importExternalList(uad);
    expect(out.find((e) => e.id === 'com.recommended')?.risk).toBe('safe');
    expect(out.find((e) => e.id === 'com.advanced')?.risk).toBe('caution');
    expect(out.find((e) => e.id === 'com.expert')?.risk).toBe('expert');
    expect(out.find((e) => e.id === 'com.unsafe')?.risk).toBe('locked');
    expect(out.find((e) => e.id === 'com.unlisted')?.risk).toBe('caution');
  });

  it('maps list -> category', () => {
    const out = importExternalList([{ id: 'com.a', list: 'Aosp' }, { id: 'com.b', list: 'Carrier' }, { id: 'com.c', list: 'Google' }]);
    expect(out.map((e) => e.category)).toEqual(['aosp', 'carrier', 'google']);
  });

  it('skips invalid ids and non-arrays', () => {
    expect(importExternalList('garbage')).toEqual([]);
    expect(importExternalList([{ id: 'bad id' }, { id: 'com.ok' }])).toHaveLength(1);
  });

  it('accepts {packages:[...]} shape', () => {
    expect(importExternalList({ packages: [{ id: 'com.x' }] })).toHaveLength(1);
  });
});

describe('mergeDb', () => {
  it('base entries win on conflict', () => {
    const base = loadPackageDb(goodDb).db!;
    const extra = [{ ...base.entries[0], name: 'SHOULD NOT WIN' }];
    const merged = mergeDb(base, extra);
    expect(merged.entries.find((e) => e.id === 'com.a')?.name).toBe('A');
    expect(merged.entries).toHaveLength(2);
  });

  it('adds new ids', () => {
    const base = loadPackageDb(goodDb).db!;
    const merged = mergeDb(base, [{ ...base.entries[0], id: 'com.new' }]);
    expect(merged.entries).toHaveLength(3);
  });
});
