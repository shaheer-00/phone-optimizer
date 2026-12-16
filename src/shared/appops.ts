/**
 * The only app-ops the privacy guard may change, and the only modes it may set.
 * Everything here reaches `adb shell cmd appops ...` as argv, so both lists are
 * closed sets and anything outside them is refused before a process is spawned.
 */
export const APP_OPS = [
  'FINE_LOCATION',
  'COARSE_LOCATION',
  'CAMERA',
  'RECORD_AUDIO',
  'READ_CONTACTS',
  'READ_SMS',
  'READ_CALL_LOG',
  'POST_NOTIFICATION',
  'REQUEST_INSTALL_PACKAGES',
  'RUN_ANY_IN_BACKGROUND',
  'SYSTEM_ALERT_WINDOW',
  'BOOT_COMPLETED',
  'WAKE_LOCK',
  'START_FOREGROUND',
] as const;

export type AppOp = (typeof APP_OPS)[number];

export const APP_OP_MODES = ['allow', 'deny', 'ignore', 'default'] as const;
export type AppOpMode = (typeof APP_OP_MODES)[number];

/** Modes we are willing to set. `default` is readable but not written. */
export type SettableAppOpMode = Exclude<AppOpMode, 'default'>;

export function isValidAppOp(op: string): op is AppOp {
  return (APP_OPS as readonly string[]).includes(op);
}

export function isValidAppOpMode(mode: string): mode is AppOpMode {
  return (APP_OP_MODES as readonly string[]).includes(mode);
}

export function isSettableAppOpMode(mode: string): mode is SettableAppOpMode {
  return mode === 'allow' || mode === 'deny' || mode === 'ignore';
}

/**
 * Parse `cmd appops get <pkg> <OP>`.
 * Real output is `CAMERA: deny` possibly followed by `; time=...` details.
 * `ask`/`foreground` are modes this app cannot restore, so they read as
 * `unknown` and the restore path skips them instead of guessing.
 */
export function parseAppOpMode(stdout: string): AppOpMode | 'unknown' {
  const m = /^\s*[A-Z_]+:\s*(allow|deny|ignore|default)\b/im.exec(stdout);
  return m ? (m[1].toLowerCase() as AppOpMode) : 'unknown';
}
