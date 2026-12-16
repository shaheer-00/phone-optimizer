import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '@main/store/store';
import type { BackupRecord } from '@shared/types';

let dir: string;
let store: Store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-prune-'));
  store = new Store(dir);
});
afterEach(() => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
});

function record(n: number): BackupRecord {
  const ts = new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
  return { id: `b${n}`, deviceSerial: 'S1', timestamp: ts, packages: [{ packageName: 'com.a', enabled: true }] };
}

describe('backup retention', () => {
  it('keeps the newest 40 and deletes the rest', () => {
    for (let i = 0; i < 45; i++) store.saveBackup(record(i));
    const left = store.listBackups();
    expect(left).toHaveLength(40);
    // newest survives, oldest are gone
    expect(left[0].id).toBe('b44');
    expect(left.some((b) => b.id === 'b4')).toBe(false);
  });

  it('never deletes the only snapshot', () => {
    store.saveBackup(record(1));
    expect(store.pruneBackups(0)).toBe(0);
    expect(store.listBackups()).toHaveLength(1);
  });

  it('reports how many it removed', () => {
    for (let i = 0; i < 5; i++) store.saveBackup(record(i));
    expect(store.pruneBackups(2)).toBe(3);
    expect(store.listBackups()).toHaveLength(2);
  });
});
