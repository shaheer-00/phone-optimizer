import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readPrefs, writePrefs } from '@main/prefs';

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'po-prefs-')); });
afterEach(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });

describe('prefs', () => {
  it('defaults to no re-apply when nothing is stored', () => {
    expect(readPrefs(dir)).toEqual({ reapplyRenderer: null });
  });

  it('round-trips the renderer choice', () => {
    writePrefs(dir, { reapplyRenderer: 'skiavk' });
    expect(readPrefs(dir).reapplyRenderer).toBe('skiavk');
  });

  it('clears the choice', () => {
    writePrefs(dir, { reapplyRenderer: 'angle' });
    writePrefs(dir, { reapplyRenderer: null });
    expect(readPrefs(dir).reapplyRenderer).toBeNull();
  });

  it('survives a corrupt file without throwing', () => {
    fs.writeFileSync(path.join(dir, 'prefs.json'), '{ not json', 'utf8');
    expect(readPrefs(dir)).toEqual({ reapplyRenderer: null });
  });

  it('ignores a non-string renderer', () => {
    fs.writeFileSync(path.join(dir, 'prefs.json'), JSON.stringify({ reapplyRenderer: 42 }), 'utf8');
    expect(readPrefs(dir).reapplyRenderer).toBeNull();
  });
});
