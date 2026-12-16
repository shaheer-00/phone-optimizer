import type { PackageDbEntry, Risk } from './types';

/** What one app looks like to the analyser. */
export interface AppFact {
  packageName: string;
  uid: number | null;
  system: boolean;
  /** Installer package, when the dump reported one. null = not reported. */
  installer: string | null;
  /** Granted runtime/install permissions, as reported. */
  permissions: string[];
  /** Estimated battery use in mAh for the current stats window. */
  batteryMah: number;
  /** Foreground time in ms, when usage stats could be read. */
  usageMs: number;
}

export interface AnalyseReport {
  apps: AppFact[];
  wakeLocks: Array<{ name: string; ms: number }>;
  capacityMah: number | null;
  drainMah: number | null;
  readErrors: string[];
}

export type RiskLevel = 'high' | 'medium' | 'low';

export interface RiskFinding {
  packageName: string;
  level: RiskLevel;
  score: number;
  /** Plain-language reasons, most serious first. */
  reasons: string[];
}

/** Stores whose installs are treated as normal. Anything else reads as sideloaded. */
export const KNOWN_STORE_INSTALLERS = new Set([
  'com.android.vending',
  'com.sec.android.app.samsungapps',
  'com.huawei.appmarket',
  'com.amazon.venezia',
  'com.miui.packageinstaller',
  'com.xiaomi.mipicks',
  'com.oppo.market',
  'com.heytap.market',
  'com.vivo.appstore',
]);

const SMS_PERMS = ['android.permission.READ_SMS', 'android.permission.RECEIVE_SMS', 'android.permission.SEND_SMS'];
const ADMIN_PERMS = ['android.permission.BIND_DEVICE_ADMIN'];
const OVERLAY_PERMS = ['android.permission.SYSTEM_ALERT_WINDOW'];
const NOTIF_PERMS = ['android.permission.BIND_NOTIFICATION_LISTENER_SERVICE'];
const ACCESSIBILITY_PERMS = ['android.permission.BIND_ACCESSIBILITY_SERVICE'];
const LOCATION_PERMS = ['android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION'];
const CONTACT_PERMS = ['android.permission.READ_CONTACTS'];
const MIC_PERMS = ['android.permission.RECORD_AUDIO'];
const CAMERA_PERMS = ['android.permission.CAMERA'];

function has(perms: Set<string>, list: string[]): boolean {
  return list.some((p) => perms.has(p));
}

/**
 * Behavioural risk score. This is NOT malware detection — it counts the
 * patterns that dangerous apps share, so a person can look at the ones worth
 * looking at. A high score means "check this", never "this is malware".
 */
export function assessRisks(report: AnalyseReport, index: Map<string, PackageDbEntry>): RiskFinding[] {
  const totalMah = report.apps.reduce((n, a) => n + a.batteryMah, 0) || report.drainMah || 0;
  const findings: RiskFinding[] = [];

  for (const app of report.apps) {
    const perms = new Set(app.permissions);
    const reasons: string[] = [];
    let score = 0;

    const entry = index.get(app.packageName);
    const rated: Risk = entry?.risk ?? 'unlisted';

    if (has(perms, ACCESSIBILITY_PERMS)) {
      score += 3;
      reasons.push('Can read everything on screen through accessibility');
    }
    if (has(perms, ADMIN_PERMS)) {
      score += 3;
      reasons.push('Has device administrator rights');
    }
    if (has(perms, SMS_PERMS)) {
      score += 2;
      reasons.push('Can read or send text messages');
    }
    if (has(perms, OVERLAY_PERMS)) {
      score += 2;
      reasons.push('Can draw over other apps');
    }
    if (has(perms, NOTIF_PERMS)) {
      score += 2;
      reasons.push('Can read all notifications');
    }

    const sideloaded = app.installer === null || (app.installer !== '' && !KNOWN_STORE_INSTALLERS.has(app.installer));
    if (sideloaded && !app.system) {
      score += 2;
      reasons.push(app.installer ? `Installed by ${app.installer}, not an app store` : 'No installer recorded');
    }

    if (rated === 'unlisted') {
      score += 1;
      reasons.push('Not in the package database');
    }

    // Several sensitive groups at once is the profile that matters.
    const groups = [LOCATION_PERMS, CONTACT_PERMS, MIC_PERMS, CAMERA_PERMS].filter((g) => has(perms, g)).length;
    if (groups >= 3) {
      score += 1;
      reasons.push(`Holds ${groups} sensitive permission groups`);
    }

    if (totalMah > 0 && app.batteryMah / totalMah > 0.05 && !app.system) {
      score += 1;
      reasons.push(`Uses ${Math.round((app.batteryMah / totalMah) * 100)}% of today's battery`);
    }

    if (score === 0) continue;
    findings.push({
      packageName: app.packageName,
      score,
      level: score >= 5 ? 'high' : score >= 3 ? 'medium' : 'low',
      reasons: reasons.slice(0, 4),
    });
  }

  return findings.sort((a, b) => b.score - a.score);
}

/** Apps that used the most battery, biggest first. */
export function topBattery(report: AnalyseReport, limit = 8): AppFact[] {
  return [...report.apps]
    .filter((a) => a.batteryMah > 0)
    .sort((a, b) => b.batteryMah - a.batteryMah)
    .slice(0, limit);
}

/** Apps with the most foreground time, biggest first. */
export function topUsage(report: AnalyseReport, limit = 8): AppFact[] {
  return [...report.apps]
    .filter((a) => a.usageMs > 0)
    .sort((a, b) => b.usageMs - a.usageMs)
    .slice(0, limit);
}

/** Permission groups held, counted across apps (system apps included). */
export interface PermissionGroup {
  group: string;
  label: string;
  count: number;
  systemCount: number;
  apps: string[];
}

const GROUPS: Array<{ label: string; perms: string[] }> = [
  { label: 'Accessibility', perms: ACCESSIBILITY_PERMS },
  { label: 'Device admin', perms: ADMIN_PERMS },
  { label: 'Text messages', perms: SMS_PERMS },
  { label: 'Location', perms: LOCATION_PERMS },
  { label: 'Camera', perms: CAMERA_PERMS },
  { label: 'Microphone', perms: MIC_PERMS },
  { label: 'Contacts', perms: CONTACT_PERMS },
  { label: 'Draw over apps', perms: OVERLAY_PERMS },
  { label: 'Notifications access', perms: NOTIF_PERMS },
];

export function permissionGroups(report: AnalyseReport): PermissionGroup[] {
  return GROUPS.map(({ label, perms }) => {
    const holders = report.apps.filter((a) => perms.some((p) => a.permissions.includes(p)));
    return {
      group: label.toLowerCase().replace(/\s+/g, '-'),
      label,
      count: holders.length,
      systemCount: holders.filter((a) => a.system).length,
      apps: holders.slice(0, 12).map((a) => a.packageName),
    };
  })
    .filter((g) => g.count > 0)
    .sort((a, b) => b.count - a.count);
}
