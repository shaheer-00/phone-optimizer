import { describe, it, expect } from 'vitest';
import { mergeIndex, crossCheckIndex } from '@main/db/loadDb';
import type { PackageDb } from '@shared/types';
import type { UadEntry } from '@shared/uad';

function uad(id: string, risk: UadEntry['risk']): UadEntry {
  return { id, list: 'Oem', description: `uad ${id}`, dependencies: [], neededBy: [], removal: '', risk };
}

const local: PackageDb = {
  version: 1,
  updatedAt: '',
  entries: [
    { id: 'com.locked', name: 'Locked', brand: 'any', category: 'oem', risk: 'locked', description: '', dependsOn: [], neededBy: [], featureTags: [], action: 'disable', osScope: {}, alternatives: [], source: 'local', verified: false },
    { id: 'com.mine', name: 'Mine', brand: 'any', category: 'oem', risk: 'safe', description: '', dependsOn: [], neededBy: [], featureTags: [], action: 'uninstall', osScope: {}, alternatives: [], source: 'local', verified: false },
  ],
};

describe('mergeIndex precedence', () => {
  it('built-in locked always wins over a remote safe rating', () => {
    const idx = mergeIndex(local, new globalThis.Map([['com.locked', uad('com.locked', 'safe')]]));
    expect(idx.get('com.locked')!.risk).toBe('locked');
  });

  it('remote can raise a local rating', () => {
    const idx = mergeIndex(local, new globalThis.Map([['com.mine', uad('com.mine', 'expert')]]));
    expect(idx.get('com.mine')!.risk).toBe('expert');
  });

  it('remote cannot lower a local rating', () => {
    const idx = mergeIndex(local, new globalThis.Map([['com.mine', uad('com.mine', 'safe')]]));
    expect(idx.get('com.mine')!.risk).toBe('safe');
  });

  it('adds remote-only packages', () => {
    const idx = mergeIndex(local, new globalThis.Map([['com.new', uad('com.new', 'caution')]]));
    expect(idx.get('com.new')!.risk).toBe('caution');
  });

  it('skips unlisted remote entries (leave alone)', () => {
    const idx = mergeIndex(local, new globalThis.Map([['com.unknown', uad('com.unknown', 'unlisted')]]));
    expect(idx.has('com.unknown')).toBe(false);
  });

  it('downgrades the action when the remote list raises the rating', () => {
    const idx = mergeIndex(local, new globalThis.Map([['com.mine', uad('com.mine', 'expert')]]));
    expect(idx.get('com.mine')!.risk).toBe('expert');
    expect(idx.get('com.mine')!.action).toBe('disable');
  });

  it('keeps uninstall when both lists call it safe', () => {
    const idx = mergeIndex(local, new globalThis.Map([['com.mine', uad('com.mine', 'safe')]]));
    expect(idx.get('com.mine')!.action).toBe('uninstall');
  });

  it('never leaves a non-safe rating with the uninstall action', () => {
    const idx = mergeIndex(local, new globalThis.Map([
      ['com.mine', uad('com.mine', 'caution')],
      ['com.locked', uad('com.locked', 'expert')],
    ]));
    for (const e of idx.values()) {
      if (e.risk !== 'safe') expect(e.action, e.id).not.toBe('uninstall');
    }
  });
});

describe('crossCheckIndex', () => {
  it('reports agreement, disagreement, and missing coverage', () => {
    const cc = crossCheckIndex(local, new globalThis.Map([
      ['com.mine', uad('com.mine', 'safe')],
      ['com.locked', uad('com.locked', 'expert')],
    ]));
    expect(cc.get('com.mine')).toBe('agree');
    expect(cc.get('com.locked')).toBe('stricter');
    expect(cc.has('com.absent')).toBe(false);
  });

  it('treats an unlisted remote entry as no coverage', () => {
    const cc = crossCheckIndex(local, new globalThis.Map([['com.mine', uad('com.mine', 'unlisted')]]));
    expect(cc.get('com.mine')).toBe('none');
  });
});
