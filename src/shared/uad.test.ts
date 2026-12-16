import { describe, it, expect } from 'vitest';
import { mapRemoval, parseUad, validateUad, diffUad, stricter, riskRank, uadToDbEntry, type UadEntry } from '@shared/uad';

// Real UAD-ng shape: object keyed by package name.
const realShape = {
  'org.lineageos.jelly': { list: 'Oem', description: 'LineageOS Browser', dependencies: [], neededBy: [], labels: [], removal: 'Recommended' },
  'com.samsung.android.app.spage': { list: 'Oem', description: 'Bixby Home', dependencies: [], neededBy: [], labels: [], removal: 'Advanced' },
  'com.android.systemui': { list: 'Aosp', description: 'System UI', dependencies: [], neededBy: [], labels: [], removal: 'Unsafe' },
  'com.example.weird': { list: 'Misc', description: 'odd', dependencies: ['a'], neededBy: ['b'], labels: [], removal: 'Weird' },
};

describe('mapRemoval', () => {
  it('maps the four known levels', () => {
    expect(mapRemoval('Recommended')).toBe('safe');
    expect(mapRemoval('Advanced')).toBe('caution');
    expect(mapRemoval('Expert')).toBe('expert');
    expect(mapRemoval('Unsafe')).toBe('locked');
  });
  it('is case-insensitive', () => {
    expect(mapRemoval('recommended')).toBe('safe');
  });
  it('unknown/missing -> unlisted', () => {
    expect(mapRemoval('Weird')).toBe('unlisted');
    expect(mapRemoval(undefined)).toBe('unlisted');
  });
});

describe('parseUad on the real shape', () => {
  it('parses an object keyed by package name', () => {
    const r = parseUad(realShape);
    expect(r.errors).toEqual([]);
    expect(r.entries).toHaveLength(4);
    const jelly = r.entries.find((e) => e.id === 'org.lineageos.jelly')!;
    expect(jelly).toMatchObject({ removal: 'Recommended', risk: 'safe', list: 'Oem' });
    expect(jelly.dependencies).toEqual([]);
  });
  it('keeps unknown removal as unlisted entry', () => {
    const r = parseUad(realShape);
    expect(r.entries.find((e) => e.id === 'com.example.weird')!.risk).toBe('unlisted');
  });
  it('rejects arrays and garbage', () => {
    expect(parseUad([]).errors.length).toBeGreaterThan(0);
    expect(parseUad(null).errors.length).toBeGreaterThan(0);
    expect(parseUad('x').errors.length).toBeGreaterThan(0);
  });
  it('skips invalid ids', () => {
    const r = parseUad({ 'bad id;': { removal: 'Recommended' }, 'com.ok': { removal: 'Recommended' } });
    expect(r.entries.map((e) => e.id)).toEqual(['com.ok']);
    expect(r.skipped).toBe(1);
  });
});

describe('validateUad', () => {
  const text = JSON.stringify(realShape);
  it('accepts a valid file', () => {
    expect(validateUad(text, { minBytes: 10 }).ok).toBe(true);
  });
  it('rejects non-JSON', () => {
    expect(validateUad('not json').ok).toBe(false);
  });
  it('rejects a too-small file', () => {
    expect(validateUad('{}').ok).toBe(false);
  });
  it('rejects when it loses too many entries', () => {
    const r = validateUad(text, { minBytes: 10, previousCount: 100, minKeepRatio: 0.8 });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/lost too many/);
  });
  it('accepts when it keeps enough', () => {
    const r = validateUad(text, { minBytes: 10, previousCount: 4 });
    expect(r.ok).toBe(true);
  });
  it('rejects oversized input', () => {
    expect(validateUad(text, { maxBytes: 10 }).ok).toBe(false);
  });
});

describe('diffUad', () => {
  it('reports added, removed, changed', () => {
    const prev = new Map<string, UadEntry>([
      ['a', { id: 'a', list: '', description: '', dependencies: [], neededBy: [], removal: 'Recommended', risk: 'safe' }],
      ['b', { id: 'b', list: '', description: '', dependencies: [], neededBy: [], removal: 'Advanced', risk: 'caution' }],
    ]);
    const next = new Map<string, UadEntry>([
      ['b', { id: 'b', list: '', description: '', dependencies: [], neededBy: [], removal: 'Expert', risk: 'expert' }],
      ['c', { id: 'c', list: '', description: '', dependencies: [], neededBy: [], removal: 'Recommended', risk: 'safe' }],
    ]);
    const d = diffUad(prev, next);
    expect(d.added).toEqual(['c']);
    expect(d.removed).toEqual(['a']);
    expect(d.changed).toEqual([{ id: 'b', from: 'caution', to: 'expert' }]);
  });
});

describe('risk precedence', () => {
  it('ranks locked highest', () => {
    expect(riskRank('locked')).toBeGreaterThan(riskRank('expert'));
    expect(riskRank('expert')).toBeGreaterThan(riskRank('caution'));
    expect(riskRank('caution')).toBeGreaterThan(riskRank('safe'));
    expect(riskRank('safe')).toBeGreaterThan(riskRank('unlisted'));
  });
  it('stricter never lowers locked', () => {
    expect(stricter('locked', 'safe')).toBe('locked');
    expect(stricter('safe', 'locked')).toBe('locked');
    expect(stricter('safe', 'caution')).toBe('caution');
  });
});

describe('uadToDbEntry', () => {
  it('maps unlisted to a 4-value risk without crashing', () => {
    const e: UadEntry = { id: 'x.y', list: 'Aosp', description: 'd', dependencies: [], neededBy: [], removal: 'Weird', risk: 'unlisted' };
    const db = uadToDbEntry(e);
    expect(['safe', 'caution', 'expert', 'locked']).toContain(db.risk);
    expect(db.category).toBe('aosp');
  });
});
