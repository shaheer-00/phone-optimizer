import type { BackupRecord } from './types';

/** The shape a snapshot needs to be summarised. `BackupRecord` satisfies it,
 *  and so does the renderer's looser copy of the same structure. */
export interface SnapshotLike {
  packages: Array<{ enabled: boolean }>;
  grandma?: { essentials?: unknown; appOps: unknown[]; settings: unknown[]; wm?: unknown };
  changes?: { essentials?: unknown; appOps: unknown[]; settings: unknown[]; wm?: unknown };
}

export interface BackupSummary {
  /** Which run wrote it. */
  kind: 'grandma' | 'slow' | 'plain';
  packages: number;
  enabled: number;
  appOps: number;
  settings: number;
  /** True when the snapshot also holds display overrides. */
  display: boolean;
  /** One line a person can read without knowing the schema. */
  line: string;
}

const STYLE: Record<BackupSummary['kind'], string> = {
  grandma: 'Grandma Mode',
  slow: 'Slow Phone',
  plain: 'Manual snapshot',
};

/**
 * Describe a snapshot in the same words the UI uses. A backup whose contents
 * cannot be read still reports its package count rather than claiming more.
 */
export function summarizeBackup(record: SnapshotLike & Partial<Pick<BackupRecord, 'id'>>): BackupSummary {
  const snapshot = record.grandma ?? record.changes ?? null;
  const kind: BackupSummary['kind'] = record.grandma ? 'grandma' : record.changes ? 'slow' : 'plain';
  const packages = record.packages.length;
  const enabled = record.packages.filter((p) => p.enabled).length;
  const appOps = snapshot?.appOps.length ?? 0;
  const settings = snapshot?.settings.length ?? 0;
  const display = Boolean(snapshot?.wm);

  const parts: string[] = [`${enabled} of ${packages} apps enabled`];
  if (appOps) parts.push(`${appOps} app-op${appOps === 1 ? '' : 's'}`);
  if (settings) parts.push(`${settings} setting${settings === 1 ? '' : 's'}`);
  if (display) parts.push('display size');
  if (!snapshot) parts.push('packages only');

  return {
    kind,
    packages,
    enabled,
    appOps,
    settings,
    display,
    line: `${STYLE[kind]} · ${parts.join(' · ')}`,
  };
}
