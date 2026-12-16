import type { Device, DeviceState, PackageInfo } from './types';

/** Parse `adb devices -l`.
 *
 *  Example:
 *    List of devices attached
 *    R58M123ABC             device product:beyond1lte model:SM_G973F device:beyond1 transport:usb
 *    emulator-5554          offline
 *    192.168.1.5:5555       unauthorized
 */
export function parseDevices(stdout: string): Device[] {
  const devices: Device[] = [];
  const lines = stdout.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^List of devices attached/i.test(line)) continue;
    if (line.startsWith('*')) continue; // daemon noise ("* daemon started successfully")
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const serial = parts[0];
    const rawState = parts[1];
    const state = mapState(rawState);
    if (state === null) continue; // 'no permissions' etc: skip
    const meta: Record<string, string> = {};
    for (const token of parts.slice(2)) {
      const idx = token.indexOf(':');
      if (idx > 0) meta[token.slice(0, idx)] = token.slice(idx + 1);
    }
    devices.push({
      serial,
      state,
      model: meta.model?.replace(/_/g, ' '),
      product: meta.product,
      transport: meta.transport,
    });
  }
  return devices;
}

function mapState(raw: string): DeviceState | null {
  switch (raw) {
    case 'device':
      return 'connected';
    case 'unauthorized':
      return 'unauthorized';
    case 'offline':
      return 'offline';
    case 'bootloader':
      return 'bootloader';
    case 'recovery':
      return 'recovery';
    case 'sideload':
      return 'sideload';
    default:
      // "no permissions (...)" and other unknown states are not actionable.
      return null;
  }
}

/** Parse `adb shell getprop` style output into a map.
 *  Accepts either full `[key]: [value]` dumps or plain values. */
export function parseGetprop(stdout: string): Record<string, string> {
  const props: Record<string, string> = {};
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^\[([^\]]+)\]:\s*\[(.*)\]$/.exec(line.trim());
    if (m) props[m[1]] = m[2];
  }
  return props;
}

/** Parse `pm list packages -f`.
 *
 *  Example lines:
 *    package:/system/app/Settings/Settings.apk=com.android.settings
 *    package:/data/app/~~abc==/com.foo.bar-xyz==/base.apk=com.foo.bar
 */
export function parsePackageList(stdout: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('package:')) continue;
    // package:<path>=<pkgname>
    const eq = trimmed.lastIndexOf('=');
    const pkg = eq >= 0 ? trimmed.slice(eq + 1).trim() : trimmed.slice('package:'.length).trim();
    if (!pkg || seen.has(pkg)) continue;
    seen.add(pkg);
    out.push(pkg);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

/** Humanise a package id into a display name fallback.
 *  com.samsung.android.app.spay -> "Spay" (title-cased last segment). */
export function packageDisplayName(pkg: string): string {
  const seg = pkg.split('.').filter(Boolean);
  const last = seg.length ? seg[seg.length - 1] : pkg;
  const cleaned = last.replace(/[_-]+/g, ' ');
  return cleaned
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** Interpret `pm list packages -d` style: returns set of disabled package names. */
export function parseDisabled(stdout: string): Set<string> {
  return new Set(parsePackageList(stdout));
}

export interface RawPackageRow {
  packageName: string;
  system: boolean;
  disabled: boolean;
}

/** Combine the system/user/disabled listings into unified rows. */
export function mergePackageRows(opts: {
  all: string[];
  system: Set<string>;
  user: Set<string>;
  disabled: Set<string>;
}): RawPackageRow[] {
  return opts.all.map((packageName) => ({
    packageName,
    system: opts.system.has(packageName),
    disabled: opts.disabled.has(packageName),
  }));
}

export function toPackageInfo(
  row: RawPackageRow,
  base: Pick<PackageInfo, 'name' | 'risk' | 'action' | 'description' | 'dependsOn' | 'neededBy' | 'featureTags'>,
  index: number,
): PackageInfo {
  return {
    id: String(index + 1),
    packageName: row.packageName,
    system: row.system,
    user: !row.system,
    disabled: row.disabled,
    selected: false,
    ...base,
  };
}

/** Parse /proc/meminfo -> RAM usage. MemTotal/MemAvailable are in kB. */
export function parseMeminfo(stdout: string): { usedPct: number; usedGb: number; totalGb: number } | null {
  const get = (k: string): number | null => {
    const m = new RegExp('^' + k + ':\\s+(\\d+)\\s+kB', 'm').exec(stdout);
    return m ? parseInt(m[1], 10) : null;
  };
  const total = get('MemTotal');
  const avail = get('MemAvailable');
  if (total == null || avail == null || total <= 0) return null;
  const used = total - avail;
  const round1 = (n: number) => Math.round(n * 10) / 10;
  return { totalGb: round1(total / 1048576), usedGb: round1(used / 1048576), usedPct: Math.round((used / total) * 100) };
}

/** Parse `df -k /data` -> storage usage. Columns: fs 1K-blocks Used Available Use% Mounted. */
export function parseDf(stdout: string): { usedPct: number; usedGb: number; totalGb: number } | null {
  const lines = stdout.trim().split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const parts = lines[i].trim().split(/\s+/);
    if (parts.length < 6) continue;
    const total = parseInt(parts[1], 10);
    const used = parseInt(parts[2], 10);
    if (!isFinite(total) || !isFinite(used) || total <= 0) continue;
    const round1 = (n: number) => Math.round(n * 10) / 10;
    return { totalGb: round1(total / 1048576), usedGb: round1(used / 1048576), usedPct: Math.round((used / total) * 100) };
  }
  return null;
}

/** Parse `dumpsys battery` -> level, temperature (C), charging. */
export function parseBattery(stdout: string): { levelPct: number; temperatureC: number | null; charging: boolean } | null {
  const num = (k: string): number | null => {
    const m = new RegExp('^\\s*' + k + ':\\s*(-?\\d+)', 'm').exec(stdout);
    return m ? parseInt(m[1], 10) : null;
  };
  const level = num('level');
  if (level == null) return null;
  const temp = num('temperature');
  const status = num('status');
  const charging = status === 2 || status === 5;
  return { levelPct: level, temperatureC: temp == null ? null : Math.round(temp) / 10, charging };
}

/** Package part of `pkg/.Component`. */
function componentPackage(component: string): string {
  return component.split('/')[0].trim();
}

/** `cmd role get-role-holders <role>` -> package, or null when nobody holds it.
 *  Older phones answer with an error string; both read as null. */
export function parseRoleHolder(stdout: string): string | null {
  for (const line of stdout.split(/\r?\n/)) {
    const candidate = line.trim();
    if (!candidate) continue;
    if (/^[a-zA-Z0-9_.]+$/.test(candidate) && candidate.includes('.')) return candidate;
  }
  return null;
}

/** `settings get secure default_input_method` -> package, null for `null`. */
export function parseImeComponent(stdout: string): string | null {
  const v = stdout.trim();
  if (!v || v === 'null') return null;
  const pkg = componentPackage(v);
  return pkg && pkg !== 'null' ? pkg : null;
}

/** `settings get secure enabled_accessibility_services` -> package list. */
export function parseAccessibilityPackages(stdout: string): string[] {
  const v = stdout.trim();
  if (!v || v === 'null') return [];
  const out = new Set<string>();
  for (const part of v.split(':')) {
    const pkg = componentPackage(part);
    if (pkg && pkg !== 'null') out.add(pkg);
  }
  return [...out];
}

/** `wm size` -> {"Physical size: 1080x2400", "Override size: 720x1600"}. */
export function parseWmSize(stdout: string): { physical: string | null; override: string | null } {
  const grab = (label: string): string | null => {
    const m = new RegExp(`${label}:\\s*(\\d+x\\d+)`, 'i').exec(stdout);
    return m ? m[1] : null;
  };
  return { physical: grab('Physical size'), override: grab('Override size') };
}

/** `dumpsys diskstats` -> labelled byte totals, biggest first. */
export function parseDiskStats(stdout: string): Array<{ label: string; bytes: number }> {
  const out: Array<{ label: string; bytes: number }> = [];
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z][A-Za-z /&-]{2,30}):\s*([\d,]{4,})\s*$/.exec(line);
    if (!m) continue;
    const bytes = Number(m[2].replace(/,/g, ''));
    if (!Number.isFinite(bytes) || bytes <= 0) continue;
    out.push({ label: m[1].trim(), bytes });
  }
  return out.sort((a, b) => b.bytes - a.bytes).slice(0, 8);
}

/** "1h 2m 3s 456ms" -> milliseconds. */
export function parseDuration(text: string): number {
  let ms = 0;
  for (const m of text.matchAll(/(\d+)(h|m|s|ms)\b/g)) {
    const n = Number(m[1]);
    const unit = m[2];
    ms += unit === 'h' ? n * 3_600_000 : unit === 'm' ? n * 60_000 : unit === 's' ? n * 1_000 : n;
  }
  return ms;
}

/**
 * `dumpsys batterystats` -> the biggest partial wake-lock holders.
 * Best effort: the format differs between Android versions, so an
 * unreadable dump yields an empty list rather than a guess.
 */
export function parseWakeLocks(stdout: string): Array<{ name: string; ms: number }> {  const found: Array<{ name: string; ms: number }> = [];
  for (const line of stdout.split(/\r?\n/)) {
    if (!/wake lock/i.test(line)) continue;
    const dur = /(\d+h\s*)?(\d+m\s*)?(\d+s\s*)?(\d+ms)/.exec(line);
    if (!dur) continue;
    const ms = parseDuration(dur[0]);
    if (ms <= 0) continue;
    // Name is the part before the first colon, minus the "Wake lock" prefix.
    const name = line.split(':')[0].replace(/.*wake lock\s*/i, '').trim();
    if (!name) continue;
    found.push({ name, ms });
  }
  const merged = new Map<string, number>();
  for (const f of found) merged.set(f.name, Math.max(merged.get(f.name) ?? 0, f.ms));
  return [...merged]
    .map(([name, ms]) => ({ name, ms }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 8);
}

/** `pm list packages -U` -> uid per package. */
export function parseUidMap(stdout: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^package:([a-zA-Z0-9_.]+)\s+uid:(\d+)/.exec(line.trim());
    if (m) out.set(m[1], Number(m[2]));
  }
  return out;
}

/** `pm list packages -s` -> system package names. */
export function parseSystemPackages(stdout: string): Set<string> {
  const out = new Set<string>();
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^package:([a-zA-Z0-9_.]+)/.exec(line.trim());
    if (m) out.add(m[1]);
  }
  return out;
}

/**
 * `dumpsys batterystats --charged` -> capacity, total drain and mAh per uid.
 * Handles both "Uid 10123:" and the user-qualified "Uid u0a123:" form.
 */
export function parseBatteryPower(stdout: string): {
  capacityMah: number | null;
  drainMah: number | null;
  byUid: Map<number, number>;
} {
  const byUid = new Map<number, number>();
  const cap = /Capacity:\s*(\d+)/.exec(stdout);
  const drain = /Computed drain:\s*([\d.]+)/.exec(stdout);
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^\s*Uid\s+(?:u0a(\d+)|(\d+)):\s*([\d.]+)/.exec(line);
    if (!m) continue;
    const uid = m[1] ? 10000 + Number(m[1]) : Number(m[2]);
    const mah = Number(m[3]);
    if (Number.isFinite(uid) && Number.isFinite(mah) && mah > 0) byUid.set(uid, mah);
  }
  return {
    capacityMah: cap ? Number(cap[1]) : null,
    drainMah: drain ? Number(drain[1]) : null,
    byUid,
  };
}

export interface PackageDumpInfo {
  installer: string | null;
  permissions: string[];
}

/**
 * One `dumpsys package` dump -> installer and granted permissions per package.
 * Only `granted=true` entries are kept; anything else is not a permission held.
 */
export function parsePackageDump(stdout: string): Map<string, PackageDumpInfo> {
  const out = new Map<string, PackageDumpInfo>();
  let current: string | null = null;
  let installer: string | null = null;
  let perms: string[] = [];

  const flush = () => {
    if (current) out.set(current, { installer, permissions: [...new Set(perms)] });
  };

  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    const pkg = /^Package \[([a-zA-Z0-9_.]+)\]/.exec(line);
    if (pkg) {
      flush();
      current = pkg[1];
      installer = null;
      perms = [];
      continue;
    }
    if (!current) continue;

    const ins = /^installerPackageName=(\S+)/.exec(line);
    if (ins) { installer = ins[1] === 'null' ? null : ins[1]; continue; }

    // Permissions are reported as "<name>: granted=true" in runtime/install blocks.
    const granted = /^(android\.permission\.[A-Z0-9_]+):\s*granted=true/i.exec(line);
    if (granted) perms.push(granted[1]);
  }
  flush();
  return out;
}

/**
 * `dumpsys usagestats` -> foreground time per package.
 * Tolerant by design: several section formats exist, so both
 * "package=com.x ... totalTimeUsed=123" records and "com.x: 123" summary
 * lines are read, and nothing is returned if neither appears.
 */
export function parseUsageStats(stdout: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (pkg: string, ms: number) => {
    if (!Number.isFinite(ms) || ms <= 0) return;
    out.set(pkg, Math.max(out.get(pkg) ?? 0, ms));
  };

  const recordRe = /package=([a-zA-Z0-9_.]+)[\s\S]{0,400}?totalTimeUsed=(\d+)/g;
  for (const m of stdout.matchAll(recordRe)) add(m[1], Number(m[2]));

  const summaryRe = /^\s*([a-zA-Z0-9_.]+):\s*(\d+)(?:ms)?\s*$/gm;
  for (const m of stdout.matchAll(summaryRe)) {
    if (!m[1].includes('.')) continue; // skip labels such as "Total"
    add(m[1], Number(m[2]));
  }
  return out;
}
