import { execFile } from 'node:child_process';
import type { ExecResult, DeviceMetrics, RoleHolders } from '@shared/types';
import { isValidPackageName, isValidPairCode, isValidPort, isValidSerial, isValidWirelessHost, SETTING_NAME_RE, SETTING_SCOPE_RE, SETTING_VALUE_RE, wirelessTarget } from '@shared/types';
import { parseAccessibilityPackages, parseImeComponent, parseRoleHolder, parseDiskStats, parseWakeLocks, parseWmSize, parseMeminfo, parseDf, parseBattery, parseUidMap, parseSystemPackages, parseBatteryPower, parsePackageDump, parseUsageStats } from '@shared/adbParsers';
import { isSettableAppOpMode, isValidAppOp, parseAppOpMode, type AppOp, type AppOpMode, type SettableAppOpMode } from '@shared/appops';

export interface AdbRunOptions {
  timeoutMs?: number;
  maxBuffer?: number;
}

/** The only property this app may write, and the only values it accepts. */
export const GRAPHICS_PROP_KEYS = new Set(['debug.hwui.renderer']);
export const GRAPHICS_RENDERERS = new Set(['skiagl', 'skiavk', 'angle']);
export const GRAPHICS_PROP = 'debug.hwui.renderer';

export interface AdbRawResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
}

/**
 * Thin, safe wrapper around the adb binary.
 *
 * Every invocation goes through `execFile` with an argv array — never a shell
 * string — so package names / serials can never be re-interpreted by a shell on
 * the host. Values are additionally validated before they reach argv.
 *
 * NOTE: `adb shell <cmd...>` itself runs the tail as a command on the *device*
 * shell. Callers pass fixed command tokens plus validated values only.
 */
export class AdbRunner {
  constructor(
    private readonly adbPath: string,
    private readonly defaultTimeoutMs = 20_000,
  ) {}

  get path(): string {
    return this.adbPath;
  }

  /** Run adb with raw argv (already split). No shell interpretation. */
  run(args: string[], opts: AdbRunOptions = {}): Promise<AdbRawResult> {
    return new Promise((resolve) => {
      execFile(
        this.adbPath,
        args,
        {
          timeout: opts.timeoutMs ?? this.defaultTimeoutMs,
          maxBuffer: opts.maxBuffer ?? 16 * 1024 * 1024,
          windowsHide: true,
        },
        (err, stdout, stderr) => {
          const out = stdout?.toString() ?? '';
          const errText = stderr?.toString() ?? '';
          const code = err && typeof (err as any).code === 'number' ? (err as any).code : err ? 1 : 0;
          resolve({ ok: !err, stdout: out, stderr: errText, code });
        },
      );
    });
  }

  /** Run `adb -s <serial> shell <shellArgs...>`. */
  async shell(serial: string, shellArgs: string[], opts: AdbRunOptions = {}): Promise<AdbRawResult> {
    this.assertSerial(serial);
    return this.run(['-s', serial, 'shell', ...shellArgs], opts);
  }

  /** `adb devices -l` */
  devices(): Promise<AdbRawResult> {
    return this.run(['devices', '-l']);
  }

  /** Single getprop for a serial. */
  async getprop(serial: string, key: string): Promise<string> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['getprop', key], { timeoutMs: 8_000 });
    return res.stdout.trim();
  }

  /** Bulk getprop dump (one round-trip, more reliable than N calls). */
  async getpropAll(serial: string): Promise<string> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['getprop'], { timeoutMs: 10_000 });
    return res.stdout;
  }

  async uninstallForUser(serial: string, pkg: string): Promise<ExecResult> {
    this.assertPackage(pkg);
    const res = await this.shell(serial, ['pm', 'uninstall', '-k', '--user', '0', pkg], { timeoutMs: 30_000 });
    return interpretPmResult(res, /success/i);
  }

  async disableForUser(serial: string, pkg: string): Promise<ExecResult> {
    this.assertPackage(pkg);
    const res = await this.shell(serial, ['pm', 'disable-user', '--user', '0', pkg], { timeoutMs: 20_000 });
    return interpretPmResult(res, /disabled-user/i);
  }

  async restore(serial: string, pkg: string): Promise<ExecResult> {
    this.assertPackage(pkg);
    const res = await this.shell(serial, ['cmd', 'package', 'install-existing', pkg], { timeoutMs: 30_000 });
    return interpretPmResult(res, /installed|success/i);
  }

  async forceStop(serial: string, pkg: string): Promise<ExecResult> {
    this.assertPackage(pkg);
    const res = await this.shell(serial, ['am', 'force-stop', pkg], { timeoutMs: 15_000 });
    return { ok: res.ok, output: res.stdout.trim() || 'force-stopped', error: res.ok ? undefined : res.stderr.trim() };
  }

  async killBackground(serial: string): Promise<ExecResult> {
    const res = await this.shell(serial, ['am', 'kill-all'], { timeoutMs: 15_000 });
    return { ok: res.ok, output: res.stdout.trim() || 'killed background', error: res.ok ? undefined : res.stderr.trim() };
  }

  async trimCaches(serial: string): Promise<ExecResult> {
    const res = await this.shell(serial, ['pm', 'trim-caches', '999G'], { timeoutMs: 60_000 });
    return { ok: res.ok, output: res.stdout.trim() || 'caches trimmed', error: res.ok ? undefined : res.stderr.trim() };
  }

  /** Live RAM / storage / battery. Each part is null when it could not be read. */
  async getMetrics(serial: string): Promise<DeviceMetrics> {
    this.assertSerial(serial);
    const [mem, df, bat] = await Promise.all([
      this.shell(serial, ['cat', '/proc/meminfo'], { timeoutMs: 8000 }),
      this.shell(serial, ['df', '-k', '/data'], { timeoutMs: 8000 }),
      this.shell(serial, ['dumpsys', 'battery'], { timeoutMs: 8000 }),
    ]);
    return {
      ram: mem.ok ? parseMeminfo(mem.stdout) : null,
      storage: df.ok ? parseDf(df.stdout) : null,
      battery: bat.ok ? parseBattery(bat.stdout) : null,
    };
  }

  /** `adb pair host:port code` — the phone shows the code on its wireless screen.
   *  Pairing can take a while, so give it a longer timeout than a normal command. */
  async pairWireless(host: string, port: number, code: string): Promise<ExecResult> {
    const target = wirelessTarget(host, port);
    if (!target || !isValidWirelessHost(host)) return { ok: false, error: `invalid host: ${host}` };
    if (!isValidPort(port)) return { ok: false, error: `invalid port: ${port}` };
    if (!isValidPairCode(code)) return { ok: false, error: 'invalid pairing code: expected 6 digits' };
    const res = await this.run(['pair', target, code], { timeoutMs: 60_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    // adb exits non-zero on failure, but prints "Successfully paired" on success.
    const ok = res.ok && /successfully paired/i.test(combined);
    return { ok, output: combined, error: ok ? undefined : combined || 'pairing failed' };
  }

  /** `adb connect host:port` — for a phone that is already paired. */
  async connectWireless(host: string, port: number): Promise<ExecResult> {
    if (!isValidWirelessHost(host)) return { ok: false, error: `invalid host: ${host}` };
    if (!isValidPort(port)) return { ok: false, error: `invalid port: ${port}` };
    const target = wirelessTarget(host, port)!;
    const res = await this.run(['connect', target], { timeoutMs: 30_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    const ok = res.ok && /connected to/i.test(combined) && !/failed/i.test(combined);
    return { ok, output: combined, error: ok ? undefined : combined || 'connection failed' };
  }

  /** Which package currently holds each default-app role. Older phones return
   *  errors for `cmd role`; those read as "not reported", never as a guess. */
  async getRoles(serial: string): Promise<RoleHolders> {
    this.assertSerial(serial);
    const read = async (role: string): Promise<string | undefined> => {
      const res = await this.shell(serial, ['cmd', 'role', 'get-role-holders', role], { timeoutMs: 8_000 });
      return parseRoleHolder(res.stdout) ?? undefined;
    };
    const [dialer, sms, home, browser] = await Promise.all([
      read('android.app.role.DIALER'),
      read('android.app.role.SMS'),
      read('android.app.role.HOME'),
      read('android.app.role.BROWSER'),
    ]);
    return { dialer, sms, home, browser };
  }

  async getDefaultIme(serial: string): Promise<string | null> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['settings', 'get', 'secure', 'default_input_method'], { timeoutMs: 8_000 });
    return parseImeComponent(res.stdout);
  }

  async getAccessibilityPackages(serial: string): Promise<string[]> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['settings', 'get', 'secure', 'enabled_accessibility_services'], { timeoutMs: 8_000 });
    return parseAccessibilityPackages(res.stdout);
  }

  /** Current mode of one app-op. Unreadable / unsupported reads as 'unknown'. */
  async getAppOp(serial: string, pkg: string, op: string): Promise<AppOpMode | 'unknown'> {
    if (!isValidSerial(serial) || !isValidPackageName(pkg) || !isValidAppOp(op)) return 'unknown';
    const res = await this.shell(serial, ['cmd', 'appops', 'get', pkg, op], { timeoutMs: 8_000 });
    return parseAppOpMode(res.stdout);
  }

  async setAppOp(serial: string, pkg: string, op: string, mode: string): Promise<ExecResult> {
    this.assertSerial(serial);
    if (!isValidPackageName(pkg)) return { ok: false, error: `invalid package name: ${pkg}` };
    if (!isValidAppOp(op)) return { ok: false, error: `invalid app-op: ${op}` };
    if (!isSettableAppOpMode(mode)) return { ok: false, error: `invalid app-op mode: ${mode}` };
    const res = await this.shell(serial, ['cmd', 'appops', 'set', pkg, op, mode], { timeoutMs: 10_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    return { ok: res.ok, output: combined || `${op}=${mode}`, error: res.ok ? undefined : combined || 'appops failed' };
  }

  /** Re-enable a package disabled with `pm disable-user`. `install-existing`
   *  does not reliably clear that state across OEMs. */
  async enable(serial: string, pkg: string): Promise<ExecResult> {
    this.assertSerial(serial);
    // Returns a result instead of throwing: it runs inside a restore loop that
    // must report per-package failures rather than abort the whole restore.
    if (!isValidPackageName(pkg)) return { ok: false, error: `invalid package name: ${pkg}` };
    const res = await this.shell(serial, ['pm', 'enable', pkg], { timeoutMs: 20_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    const ok = res.ok && !/exception|error/i.test(combined);
    return { ok, output: combined || 'enabled', error: ok ? undefined : combined || 'enable failed' };
  }

  // ---- Slow Phone verbs ----

  async getWmSize(serial: string): Promise<{ physical: string | null; override: string | null }> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['wm', 'size'], { timeoutMs: 8_000 });
    return parseWmSize(res.stdout);
  }

  /** Current physical density (`wm density` -> "Physical density: 420"). */
  async getWmDensity(serial: string): Promise<string | null> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['wm', 'density'], { timeoutMs: 8_000 });
    const m = /Physical density:\s*(\d{3})/i.exec(res.stdout);
    return m ? m[1] : null;
  }

  /** Remove a settings row. Used when a revert must restore "unset". */
  async deleteSetting(serial: string, scope: string, key: string): Promise<ExecResult> {
    this.assertSerial(serial);
    if (!SETTING_SCOPE_RE.test(scope)) return { ok: false, error: `invalid settings scope: ${scope}` };
    if (!SETTING_NAME_RE.test(key)) return { ok: false, error: `invalid settings name: ${key}` };
    const res = await this.shell(serial, ['settings', 'delete', scope, key], { timeoutMs: 10_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    return { ok: res.ok, output: combined || `deleted ${scope}/${key}`, error: res.ok ? undefined : combined };
  }

  /** Only the renderer property is settable, and only to known backends. */
  async setProp(serial: string, key: string, value: string): Promise<ExecResult> {
    this.assertSerial(serial);
    if (!GRAPHICS_PROP_KEYS.has(key)) return { ok: false, error: `property not allowed: ${key}` };
    if (!GRAPHICS_RENDERERS.has(value)) return { ok: false, error: `renderer not allowed: ${value}` };
    const res = await this.shell(serial, ['setprop', key, value], { timeoutMs: 8_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    return { ok: res.ok, output: combined || `${key}=${value}`, error: res.ok ? undefined : combined };
  }

  async getProp(serial: string, key: string): Promise<string> {
    this.assertSerial(serial);
    if (!GRAPHICS_PROP_KEYS.has(key)) return '';
    const res = await this.shell(serial, ['getprop', key], { timeoutMs: 8_000 });
    return res.stdout.trim();
  }

  /** `reset` or `<w>x<h>`. Anything else never reaches argv. */
  async setWmSize(serial: string, spec: string): Promise<ExecResult> {
    this.assertSerial(serial);
    if (!/^(\d{3,5}x\d{3,5}|reset)$/.test(spec)) return { ok: false, error: `invalid size: ${spec}` };
    const res = await this.shell(serial, ['wm', 'size', ...(spec === 'reset' ? ['reset'] : [spec])], { timeoutMs: 10_000 });
    return { ok: res.ok, output: res.stdout.trim() || spec, error: res.ok ? undefined : res.stderr.trim() };
  }

  /** `reset` or a dpi between 120 and 700. */
  async setWmDensity(serial: string, spec: string): Promise<ExecResult> {
    this.assertSerial(serial);
    const okSpec = spec === 'reset' || (/^\d{3}$/.test(spec) && Number(spec) >= 120 && Number(spec) <= 700);
    if (!okSpec) return { ok: false, error: `invalid density: ${spec}` };
    const res = await this.shell(serial, ['wm', 'density', ...(spec === 'reset' ? ['reset'] : [spec])], { timeoutMs: 10_000 });
    return { ok: res.ok, output: res.stdout.trim() || spec, error: res.ok ? undefined : res.stderr.trim() };
  }

  async setRestrictBackgroundData(serial: string, restrict: boolean): Promise<ExecResult> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['cmd', 'netpolicy', 'set', 'restrict-background', String(restrict)], { timeoutMs: 10_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    return { ok: res.ok, output: combined || `restrict-background ${restrict}`, error: res.ok ? undefined : combined };
  }

  async uninstallSystemUpdates(serial: string, pkg: string): Promise<ExecResult> {
    this.assertSerial(serial);
    this.assertPackage(pkg);
    const res = await this.shell(serial, ['pm', 'uninstall-system-updates', pkg], { timeoutMs: 30_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    const ok = res.ok && !/failure|exception/i.test(combined);
    return { ok, output: combined || 'updates removed', error: ok ? undefined : combined || 'failed' };
  }

  /** Ahead-of-time compile. Slow by nature: minutes for a large app. */  async compilePackage(serial: string, pkg: string): Promise<ExecResult> {
    this.assertSerial(serial);
    this.assertPackage(pkg);
    const res = await this.shell(serial, ['cmd', 'package', 'compile', '-m', 'speed', '-f', pkg], { timeoutMs: 300_000 });
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    const ok = res.ok && !/failure|error/i.test(combined);
    return { ok, output: combined || 'compiled', error: ok ? undefined : combined || 'compile failed' };
  }

  async runBgDexopt(serial: string): Promise<ExecResult> {
    this.assertSerial(serial);
    const res = await this.shell(serial, ['cmd', 'package', 'bg-dexopt-job'], { timeoutMs: 120_000 });
    return { ok: res.ok, output: res.stdout.trim() || 'dexopt job finished', error: res.ok ? undefined : res.stderr.trim() };
  }

  /**
   * The analyser's raw material: per-app uid, system flag, installer,
   * granted permissions, battery share and foreground time.
   *
   * `dumpsys package` is one large call rather than one per app — that is what
   * keeps this to seconds instead of minutes. Failures are reported per source
   * instead of producing zeros.
   */
  async analyse(serial: string): Promise<{
    apps: Array<{
      packageName: string;
      uid: number | null;
      system: boolean;
      installer: string | null;
      permissions: string[];
      batteryMah: number;
      usageMs: number;
    }>;
    wakeLocks: Array<{ name: string; ms: number }>;
    capacityMah: number | null;
    drainMah: number | null;
    readErrors: string[];
  }> {
    this.assertSerial(serial);
    const big = { timeoutMs: 60_000, maxBuffer: 96 * 1024 * 1024 };
    const [uidRes, sysRes, batRes, pkgRes, useRes] = await Promise.all([
      this.shell(serial, ['pm', 'list', 'packages', '-U'], { timeoutMs: 20_000 }),
      this.shell(serial, ['pm', 'list', 'packages', '-s'], { timeoutMs: 20_000 }),
      this.shell(serial, ['dumpsys', 'batterystats', '--charged'], { timeoutMs: 30_000, maxBuffer: 64 * 1024 * 1024 }),
      this.shell(serial, ['dumpsys', 'package'], big),
      this.shell(serial, ['dumpsys', 'usagestats'], { timeoutMs: 30_000, maxBuffer: 32 * 1024 * 1024 }),
    ]);

    const readErrors: string[] = [];
    if (!uidRes.ok) readErrors.push('package list');
    if (!sysRes.ok) readErrors.push('system package list');
    if (!batRes.ok) readErrors.push('battery stats');
    if (!pkgRes.ok) readErrors.push('package permissions');
    if (!useRes.ok) readErrors.push('usage stats');

    const uids = parseUidMap(uidRes.stdout);
    const system = parseSystemPackages(sysRes.stdout);
    const power = parseBatteryPower(batRes.stdout);
    const dump = parsePackageDump(pkgRes.stdout);
    const usage = parseUsageStats(useRes.stdout);

    const apps = [...uids.entries()].map(([packageName, uid]) => {
      const info = dump.get(packageName);
      return {
        packageName,
        uid,
        system: system.has(packageName),
        installer: info ? info.installer : null,
        permissions: info ? info.permissions : [],
        batteryMah: power.byUid.get(uid) ?? 0,
        usageMs: usage.get(packageName) ?? 0,
      };
    });

    return {
      apps,
      wakeLocks: parseWakeLocks(batRes.stdout),
      capacityMah: power.capacityMah,
      drainMah: power.drainMah,
      readErrors,
    };
  }

  /** Storage split and wake-lock holders, for the diagnose panel. */
  async diagnose(serial: string): Promise<{
    storage: Array<{ label: string; bytes: number }>;
    wakeLocks: Array<{ name: string; ms: number }>;
    renderer: { setting: string | null; prop: string | null };
  }> {
    this.assertSerial(serial);
    const [disk, battery, setting, prop] = await Promise.all([
      this.shell(serial, ['dumpsys', 'diskstats'], { timeoutMs: 15_000, maxBuffer: 4 * 1024 * 1024 }),
      this.shell(serial, ['dumpsys', 'batterystats', '--charged'], { timeoutMs: 25_000, maxBuffer: 32 * 1024 * 1024 }),
      this.shell(serial, ['settings', 'get', 'global', GRAPHICS_PROP], { timeoutMs: 8_000 }),
      this.getProp(serial, GRAPHICS_PROP),
    ]);
    const settingValue = setting.ok ? setting.stdout.trim() : '';
    return {
      storage: disk.ok ? parseDiskStats(disk.stdout) : [],
      wakeLocks: battery.ok ? parseWakeLocks(battery.stdout) : [],
      renderer: {
        setting: settingValue && settingValue !== 'null' ? settingValue : null,
        prop: prop && prop !== 'null' ? prop : null,
      },
    };
  }

  async setSetting(serial: string, scope: string, name: string, value: string): Promise<ExecResult> {    this.assertSerial(serial);
    if (!SETTING_SCOPE_RE.test(scope)) return { ok: false, error: `invalid settings scope: ${scope}` };
    if (!SETTING_NAME_RE.test(name)) return { ok: false, error: `invalid settings name: ${name}` };
    if (!SETTING_VALUE_RE.test(value)) return { ok: false, error: `invalid settings value: ${value}` };
    const res = await this.shell(serial, ['settings', 'put', scope, name, value], { timeoutMs: 15_000 });
    return { ok: res.ok, output: res.ok ? `set ${scope}/${name}=${value}` : undefined, error: res.ok ? undefined : res.stderr.trim() };
  }

  async getSetting(serial: string, scope: string, name: string): Promise<string> {
    this.assertSerial(serial);
    if (!SETTING_SCOPE_RE.test(scope)) throw new Error(`invalid settings scope: ${scope}`);
    if (!SETTING_NAME_RE.test(name)) throw new Error(`invalid settings name: ${name}`);
    const res = await this.shell(serial, ['settings', 'get', scope, name], { timeoutMs: 10_000 });
    const out = res.stdout.trim();
    return out === 'null' ? '' : out;
  }

  private assertSerial(serial: string): void {
    if (!isValidSerial(serial)) throw new Error(`invalid device serial: ${serial}`);
  }

  private assertPackage(pkg: string): void {
    if (!isValidPackageName(pkg)) throw new Error(`invalid package name: ${pkg}`);
  }
}

function interpretPmResult(res: AdbRawResult, successRe: RegExp): ExecResult {
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  // pm prints "Failure [REASON]" on error even with exit code 0.
  const failure = /Failure\s*\[([^\]]*)\]/i.exec(combined);
  if (failure) {
    return { ok: false, output: combined, error: failure[1] || 'pm failure' };
  }
  const ok = res.ok && successRe.test(combined);
  return { ok, output: combined, error: ok ? undefined : res.stderr.trim() || combined || 'unknown error' };
}
