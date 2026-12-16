import { describe, it, expect } from 'vitest';
import { AdbRunner } from '@main/adb/adbRunner';
import { parseAccessibilityPackages, parseImeComponent, parseRoleHolder } from '@shared/adbParsers';

class RecordingRunner extends AdbRunner {
  calls: string[][] = [];
  responses: string[] = [];
  constructor() {
    super('C:/fake/adb.exe');
  }
  override run(args: string[]): Promise<any> {
    this.calls.push(args);
    const stdout = this.responses.shift() ?? '';
    return Promise.resolve({ ok: true, stdout, stderr: '', code: 0 });
  }
}

describe('role and component parsers', () => {
  it('reads a role holder, or null when the phone has none', () => {
    expect(parseRoleHolder('com.google.android.dialer\n')).toBe('com.google.android.dialer');
    expect(parseRoleHolder('')).toBeNull();
    expect(parseRoleHolder('No role holders\n')).toBeNull();
    expect(parseRoleHolder('Error: unknown role')).toBeNull();
  });

  it('takes the package from an IME component', () => {
    expect(parseImeComponent('com.samsung.android.honeyboard/.HoneyBoardService')).toBe('com.samsung.android.honeyboard');
    expect(parseImeComponent('com.android.inputmethod.latin/.LatinIME\n')).toBe('com.android.inputmethod.latin');
    expect(parseImeComponent('null')).toBeNull();
    expect(parseImeComponent('')).toBeNull();
  });

  it('splits accessibility services by colon and drops null', () => {
    expect(parseAccessibilityPackages('com.google.android.marvin.talkback/.TalkBackService:com.foo/.Bar'))
      .toEqual(['com.google.android.marvin.talkback', 'com.foo']);
    expect(parseAccessibilityPackages('null')).toEqual([]);
    expect(parseAccessibilityPackages('')).toEqual([]);
  });
});

describe('AdbRunner grandma verbs', () => {
  it('reads roles with the role command, one per role', async () => {
    const r = new RecordingRunner();
    r.responses = ['com.android.dialer', 'com.android.mms', '', 'org.mozilla.firefox'];
    const roles = await r.getRoles('S1');
    expect(roles.dialer).toBe('com.android.dialer');
    expect(roles.sms).toBe('com.android.mms');
    expect(roles.home).toBeUndefined();
    expect(roles.browser).toBe('org.mozilla.firefox');
    expect(r.calls[0]).toEqual(['-s', 'S1', 'shell', 'cmd', 'role', 'get-role-holders', 'android.app.role.DIALER']);
  });

  it('reads the default IME and accessibility list from secure settings', async () => {
    const r = new RecordingRunner();
    r.responses = ['com.samsung.android.honeyboard/.Svc', 'com.google.android.marvin.talkback/.Tb'];
    expect(await r.getDefaultIme('S1')).toBe('com.samsung.android.honeyboard');
    expect(await r.getAccessibilityPackages('S1')).toEqual(['com.google.android.marvin.talkback']);
    expect(r.calls[0]).toEqual(['-s', 'S1', 'shell', 'settings', 'get', 'secure', 'default_input_method']);
    expect(r.calls[1]).toEqual(['-s', 'S1', 'shell', 'settings', 'get', 'secure', 'enabled_accessibility_services']);
  });

  it('reads and writes one app-op', async () => {
    const r = new RecordingRunner();
    r.responses = ['CAMERA: allow\n'];
    expect(await r.getAppOp('S1', 'com.bank.app', 'CAMERA')).toBe('allow');
    expect(r.calls[0]).toEqual(['-s', 'S1', 'shell', 'cmd', 'appops', 'get', 'com.bank.app', 'CAMERA']);

    const res = await r.setAppOp('S1', 'com.bank.app', 'CAMERA', 'deny');
    expect(res.ok).toBe(true);
    expect(r.calls[1]).toEqual(['-s', 'S1', 'shell', 'cmd', 'appops', 'set', 'com.bank.app', 'CAMERA', 'deny']);
  });

  it('enables a disabled package', async () => {
    const r = new RecordingRunner();
    const res = await r.enable('S1', 'com.bloat.one');
    expect(res.ok).toBe(true);
    expect(r.calls[0]).toEqual(['-s', 'S1', 'shell', 'pm', 'enable', 'com.bloat.one']);
  });

  it('refuses invalid input before spawning adb', async () => {
    const r = new RecordingRunner();
    expect((await r.setAppOp('S1', 'com.a; reboot', 'CAMERA', 'deny')).ok).toBe(false);
    expect((await r.setAppOp('S1', 'com.a', 'CAMERA; reboot', 'deny')).ok).toBe(false);
    expect((await r.setAppOp('S1', 'com.a', 'CAMERA', 'deny; reboot')).ok).toBe(false);
    expect((await r.enable('S1', 'com.a | sh')).ok).toBe(false);
    expect(await r.getAppOp('S1', 'bad pkg', 'CAMERA')).toBe('unknown');
    expect(r.calls).toHaveLength(0);
  });

  it('returns unknown when the op cannot be read', async () => {
    const r = new RecordingRunner();
    r.responses = ['No operations.'];
    expect(await r.getAppOp('S1', 'com.a', 'CAMERA')).toBe('unknown');
  });
});
