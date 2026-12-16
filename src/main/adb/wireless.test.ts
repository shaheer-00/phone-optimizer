import { describe, it, expect } from 'vitest';
import { AdbRunner } from '@main/adb/adbRunner';
import {
  isValidPairCode,
  isValidPort,
  isValidWirelessHost,
  wirelessTarget,
} from '@shared/types';

/** Records argv without ever spawning a process. */
class RecordingRunner extends AdbRunner {
  calls: string[][] = [];
  stdout = 'Successfully paired to 192.168.1.24:37105 [guid=adb-x]\nconnected to 192.168.1.24:37105';
  constructor() {
    super('C:/fake/adb.exe');
  }
  override run(args: string[]): Promise<any> {
    this.calls.push(args);
    return Promise.resolve({ ok: true, stdout: this.stdout, stderr: '', code: 0 });
  }
}

describe('wireless debugging validation', () => {
  it('accepts a private-network host, port and 6-digit code', () => {
    expect(isValidWirelessHost('192.168.1.24')).toBe(true);
    expect(isValidWirelessHost('phonesync.local')).toBe(true);
    expect(isValidPort(37105)).toBe(true);
    expect(isValidPort('5555')).toBe(true);
    expect(isValidPairCode('123456')).toBe(true);
  });

  it('rejects hosts that could be re-interpreted', () => {
    expect(isValidWirelessHost('192.168.1.24; rm -rf /')).toBe(false);
    expect(isValidWirelessHost('host && whoami')).toBe(false);
    expect(isValidWirelessHost('http://evil')).toBe(false);
    expect(isValidWirelessHost('a..b')).toBe(false);
    expect(isValidWirelessHost('')).toBe(false);
    expect(isValidWirelessHost('-leadingdash')).toBe(false);
  });

  it('rejects ports outside 1-65535', () => {
    expect(isValidPort(0)).toBe(false);
    expect(isValidPort(65536)).toBe(false);
    expect(isValidPort(-1)).toBe(false);
    expect(isValidPort(1.5)).toBe(false);
    expect(isValidPort('abc')).toBe(false);
  });

  it('rejects pairing codes that are not six digits', () => {
    expect(isValidPairCode('12345')).toBe(false);
    expect(isValidPairCode('1234567')).toBe(false);
    expect(isValidPairCode('12345a')).toBe(false);
    expect(isValidPairCode('')).toBe(false);
  });

  it('builds host:port only from valid parts', () => {
    expect(wirelessTarget('192.168.1.24', 37105)).toBe('192.168.1.24:37105');
    expect(wirelessTarget('192.168.1.24', 0)).toBeNull();
    expect(wirelessTarget('bad host', 5555)).toBeNull();
  });
});

describe('AdbRunner wireless argv', () => {
  it('passes host:port as one argv element and the code as another', async () => {
    const r = new RecordingRunner();
    const res = await r.pairWireless('192.168.1.24', 37105, '123456');
    expect(res.ok).toBe(true);
    expect(r.calls[0]).toEqual(['pair', '192.168.1.24:37105', '123456']);
  });

  it('passes connect target as a discrete argv element', async () => {
    const r = new RecordingRunner();
    const res = await r.connectWireless('192.168.1.24', 37105);
    expect(res.ok).toBe(true);
    expect(r.calls[0]).toEqual(['connect', '192.168.1.24:37105']);
  });

  it('refuses to run adb for invalid input', async () => {
    const r = new RecordingRunner();
    const badHost = await r.pairWireless('evil; rm -rf /', 5555, '123456');
    const badPort = await r.pairWireless('192.168.1.24', 0, '123456');
    const badCode = await r.pairWireless('192.168.1.24', 5555, 'abc');
    expect(badHost.ok).toBe(false);
    expect(badPort.ok).toBe(false);
    expect(badCode.ok).toBe(false);
    expect(r.calls).toHaveLength(0);
  });

  it('reports a non-successful pair honestly', async () => {
    const r = new RecordingRunner();
    r.stdout = 'Failed: Wrong password';
    const res = await r.pairWireless('192.168.1.24', 37105, '000000');
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/wrong password/i);
  });

  it('does not treat a failed connect as connected', async () => {
    const r = new RecordingRunner();
    r.stdout = 'failed to connect to 192.168.1.24:37105';
    const res = await r.connectWireless('192.168.1.24', 37105);
    expect(res.ok).toBe(false);
  });
});
