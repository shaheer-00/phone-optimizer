import { describe, it, expect } from 'vitest';
import { summarizeBackup } from '@shared/backupSummary';
import type { BackupRecord } from '@shared/types';

const base: BackupRecord = {
  id: 'b1', deviceSerial: 'S1', timestamp: '2026-12-15T00:00:00Z',
  packages: [
    { packageName: 'com.a', enabled: true },
    { packageName: 'com.b', enabled: true },
    { packageName: 'com.c', enabled: false },
  ],
};

describe('summarizeBackup', () => {
  it('describes a plain snapshot as packages only', () => {
    const s = summarizeBackup(base);
    expect(s.kind).toBe('plain');
    expect(s.line).toContain('2 of 3 apps enabled');
    expect(s.line).toContain('packages only');
  });

  it('names the run that wrote it', () => {
    const grandma = summarizeBackup({ ...base, grandma: { essentials: {}, appOps: [], settings: [] } });
    expect(grandma.kind).toBe('grandma');
    expect(grandma.line).toContain('Grandma Mode');

    const slow = summarizeBackup({ ...base, changes: { essentials: {}, appOps: [], settings: [] } });
    expect(slow.kind).toBe('slow');
    expect(slow.line).toContain('Slow Phone');
  });

  it('counts app-ops, settings and display overrides', () => {
    const s = summarizeBackup({
      ...base,
      changes: {
        essentials: {},
        appOps: [{ packageName: 'com.a', op: 'CAMERA', prior: 'allow' }],
        settings: [{ scope: 'system', key: 'font_scale', prior: '1.0' }],
        wm: { size: null, density: '420' },
      },
    });
    expect(s.appOps).toBe(1);
    expect(s.settings).toBe(1);
    expect(s.display).toBe(true);
    expect(s.line).toContain('1 app-op');
    expect(s.line).toContain('1 setting');
    expect(s.line).toContain('display size');
    expect(s.line).not.toContain('packages only');
  });

  it('never claims contents it does not have', () => {
    const s = summarizeBackup({ ...base, packages: [] });
    expect(s.line).toContain('0 of 0 apps enabled');
    expect(s.appOps).toBe(0);
  });
});
