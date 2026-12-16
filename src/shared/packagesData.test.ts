import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadPackageDb, indexDb } from '@shared/packageDb';

const DB_PATH = path.resolve(__dirname, '../../data/packages.samsung.json');

describe('shipped packages.samsung.json', () => {
  const raw = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  const res = loadPackageDb(raw);
  const idx = indexDb(res.db!);

  it('loads without fatal errors', () => {
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('has ~30 seed entries', () => {
    expect(res.db!.entries.length).toBeGreaterThanOrEqual(28);
  });

  it('marks every seed entry unverified (honest)', () => {
    expect(res.db!.entries.every((e) => e.verified === false)).toBe(true);
  });

  it('includes the required locked examples', () => {
    for (const id of [
      'com.samsung.android.honeyboard',
      'com.samsung.android.intellivoiceservice',
      'com.android.systemui',
    ]) {
      expect(idx.get(id)?.risk, id).toBe('locked');
    }
  });

  it('includes at least one Knox locked component', () => {
    const knoxLocked = [...idx.values()].filter((e) => e.id.includes('knox') && e.risk === 'locked');
    expect(knoxLocked.length).toBeGreaterThan(0);
  });

  it('every id is a valid package name and unique', () => {
    const ids = res.db!.entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-zA-Z0-9_.]+$/.test(id))).toBe(true);
  });

  it('covers the five feature tags', () => {
    const tags = new Set(res.db!.entries.flatMap((e) => e.featureTags));
    for (const t of ['bixby', 'gemini', 'dex', 'foldable', 'samsung-pay']) {
      expect(tags.has(t), t).toBe(true);
    }
  });

  it('never rates a package looser than the independent list', () => {
    const uadPath = path.resolve(__dirname, '../../resources/uad/uad_lists.json');
    if (!fs.existsSync(uadPath)) return; // independent list not downloaded here
    const uad = JSON.parse(fs.readFileSync(uadPath, 'utf8')) as Record<string, { removal?: string }>;
    const rank: Record<string, number> = { unlisted: 0, safe: 1, caution: 2, expert: 3, locked: 4 };
    const toRisk = (removal?: string): string => {
      switch ((removal ?? '').toLowerCase()) {
        case 'recommended': return 'safe';
        case 'advanced': return 'caution';
        case 'expert': return 'expert';
        case 'unsafe': return 'locked';
        default: return 'unlisted';
      }
    };
    const violations: string[] = [];
    for (const e of res.db!.entries) {
      const theirs = toRisk(uad[e.id]?.removal);
      if (theirs === 'unlisted') continue;
      if (rank[e.risk] < rank[theirs]) violations.push(`${e.id}: ours ${e.risk}, list ${theirs}`);
    }
    expect(violations).toEqual([]);
  });
});
