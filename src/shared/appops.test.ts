import { describe, it, expect } from 'vitest';
import {
  APP_OPS,
  APP_OP_MODES,
  isValidAppOp,
  isValidAppOpMode,
  parseAppOpMode,
} from '@shared/appops';

describe('app-op allowlist', () => {
  it('accepts the ops the privacy guard uses', () => {
    for (const op of ['CAMERA', 'RECORD_AUDIO', 'FINE_LOCATION', 'RUN_ANY_IN_BACKGROUND', 'REQUEST_INSTALL_PACKAGES']) {
      expect(isValidAppOp(op), op).toBe(true);
    }
    expect(APP_OPS).toContain('READ_SMS');
  });

  it('rejects anything else', () => {
    for (const bad of ['CAMERA; reboot', 'camera', '', 'READ_SMS && id', 'OP_WITH-DASH']) {
      expect(isValidAppOp(bad), bad).toBe(false);
    }
  });

  it('rejects unknown modes', () => {
    expect(isValidAppOpMode('deny')).toBe(true);
    expect(isValidAppOpMode('ignore')).toBe(true);
    expect(isValidAppOpMode('maybe')).toBe(false);
    expect(isValidAppOpMode('allow; reboot')).toBe(false);
    expect(APP_OP_MODES).toContain('default');
  });
});

describe('parseAppOpMode', () => {
  it('reads the mode from real adb output', () => {
    expect(parseAppOpMode('CAMERA: deny\n')).toBe('deny');
    expect(parseAppOpMode('FINE_LOCATION: allow; time=+1h2m3s')).toBe('allow');
    expect(parseAppOpMode('  RUN_ANY_IN_BACKGROUND: ignore')).toBe('ignore');
  });

  it('reports default and unknown honestly', () => {
    expect(parseAppOpMode('CAMERA: default')).toBe('default');
    expect(parseAppOpMode('CAMERA: ask')).toBe('unknown');
    expect(parseAppOpMode('')).toBe('unknown');
    expect(parseAppOpMode('No operations.')).toBe('unknown');
  });
});
