import type { RoleHolders } from '@shared/types';

export type { RoleHolders };

/** Facts about the phone that decide what must never be touched. */
export interface DeviceFacts {
  roles: RoleHolders;
  ime: string | null;
  accessibility: string[];
  installed: string[];
}

/**
 * Packages that must survive every level, every switch and every untick.
 * Independent of risk: the independent rating list calls the dialer "Expert"
 * and the messaging app "Advanced", so a rating-based preset would remove them.
 */
export const FIXED_DENY: readonly string[] = [
  // telephony / emergency
  'com.android.dialer',
  'com.samsung.android.dialer',
  'com.google.android.dialer',
  'com.android.server.telecom',
  'com.android.incallui',
  'com.samsung.android.incallui',
  'com.android.mms',
  'com.samsung.android.messaging',
  'com.google.android.apps.messaging',
  'com.android.contacts',
  'com.samsung.android.app.contacts',
  'com.android.providers.contacts',
  'com.android.phone',
  'com.android.providers.telephony',
  'com.android.emergency',
  'com.android.stk',
  // system surface
  'com.android.settings',
  'com.android.systemui',
  'com.android.packageinstaller',
  'com.google.android.packageinstaller',
  'com.android.permissioncontroller',
  'com.google.android.permissioncontroller',
  'com.android.shell',
  'com.android.bluetooth',
  // input
  'com.android.inputmethod.latin',
  'com.google.android.inputmethod.latin',
  'com.samsung.android.honeyboard',
  // the owner's everyday apps
  'com.sec.android.app.camera',
  'com.google.android.GoogleCamera',
  'com.android.deskclock',
  'com.sec.android.app.clockpackage',
  'com.google.android.deskclock',
  'com.samsung.android.app.clock',
  'com.android.gallery3d',
  'com.sec.android.gallery3d',
  'com.samsung.android.gallery',
  'com.google.android.apps.photos',
  // accessibility, protected even before it is switched on
  'com.google.android.marvin.talkback',
  'com.samsung.android.accessibility.talkback',
  // security
  'com.samsung.android.kgclient',
];

/** Prefix/substring families that vary by OEM or Android version. */
export const PROTECT_PATTERNS: readonly string[] = [
  '.wifi',
  'com.android.camera',
  'com.samsung.android.camera',
  'com.android.cellbroadcast',
  'com.sec.enterprise.knox',
];

export function matchesProtectPattern(pkg: string): boolean {
  return PROTECT_PATTERNS.some((p) => pkg.includes(p));
}

/** Package part of an adb component name (`pkg/.Svc` -> `pkg`). */
export function componentPackage(component: string): string {
  return component.split('/')[0].trim();
}

/**
 * Protect set = fixed list ∩ installed, plus role holders, the keyboard, and
 * any enabled accessibility service. Anything not installed is dropped: the UI
 * lists these as "kept", and claiming to keep an absent app would be noise.
 */
export function resolveProtectSet(facts: DeviceFacts): Set<string> {
  const installed = new Set(facts.installed);
  const out = new Set<string>();

  const consider = (pkg: string | undefined | null) => {
    const name = pkg ? componentPackage(pkg) : '';
    if (name && installed.has(name)) out.add(name);
  };

  for (const id of FIXED_DENY) consider(id);
  for (const pkg of installed) if (matchesProtectPattern(pkg)) out.add(pkg);
  consider(facts.roles.dialer);
  consider(facts.roles.sms);
  consider(facts.roles.home);
  consider(facts.roles.browser);
  consider(facts.ime);
  for (const svc of facts.accessibility) consider(svc);

  return out;
}

export function isProtected(pkg: string, protect: Set<string>): boolean {
  return protect.has(pkg);
}
