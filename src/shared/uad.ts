import type { PackageDbEntry, Risk } from './types';

/** A parsed UAD-ng entry before merging into the local DB. */
export interface UadEntry {
  id: string;
  list: string;
  description: string;
  dependencies: string[];
  neededBy: string[];
  removal: string;
  risk: Risk;
}

export interface UadParseResult {
  entries: UadEntry[];
  errors: string[];
  skipped: number;
}

const RISK_RANK: Record<Risk, number> = { unlisted: 0, safe: 1, caution: 2, expert: 3, locked: 4 };

/** Map a UAD-ng `removal` level to our risk. Unknown/missing -> unlisted (leave alone). */
export function mapRemoval(removal: string | undefined): Risk {
  switch ((removal ?? '').toLowerCase()) {
    case 'recommended':
      return 'safe';
    case 'advanced':
      return 'caution';
    case 'expert':
      return 'expert';
    case 'unsafe':
      return 'locked';
    default:
      return 'unlisted';
  }
}

/** The mapping shown to the user in Settings. */
export const REMOVAL_MAPPING: Array<{ uad: string; risk: Risk; note: string }> = [
  { uad: 'Recommended', risk: 'safe', note: 'safe to remove' },
  { uad: 'Advanced', risk: 'caution', note: 'may affect something' },
  { uad: 'Expert', risk: 'expert', note: 'only if you know why' },
  { uad: 'Unsafe', risk: 'locked', note: 'can break the phone' },
  { uad: '(anything else)', risk: 'unlisted', note: 'leave alone' },
];

export function riskRank(r: Risk): number {
  return RISK_RANK[r] ?? 0;
}

/** Combine two ratings: the stricter one wins. Locked can never be lowered. */
export function stricter(a: Risk, b: Risk): Risk {
  return riskRank(a) >= riskRank(b) ? a : b;
}

const PKG_RE = /^[a-zA-Z0-9_.]+$/;

/**
 * Parse the real UAD-ng file: an object keyed by package name.
 * We accept only what we understand; unknown shapes are skipped, never trusted.
 */
export function parseUad(raw: unknown): UadParseResult {
  const errors: string[] = [];
  let skipped = 0;
  const entries: UadEntry[] = [];

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { entries: [], errors: ['UAD file is not a JSON object'], skipped: 0 };
  }

  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!PKG_RE.test(id) || id.includes('..')) {
      skipped++;
      continue;
    }
    if (!val || typeof val !== 'object' || Array.isArray(val)) {
      skipped++;
      continue;
    }
    const v = val as Record<string, unknown>;
    const removal = typeof v.removal === 'string' ? v.removal : '';
    entries.push({
      id,
      list: typeof v.list === 'string' ? v.list : '',
      description: typeof v.description === 'string' ? v.description : '',
      dependencies: Array.isArray(v.dependencies) ? v.dependencies.filter((x): x is string => typeof x === 'string') : [],
      neededBy: Array.isArray(v.neededBy) ? v.neededBy.filter((x): x is string => typeof x === 'string') : [],
      removal,
      risk: mapRemoval(removal),
    });
  }

  if (entries.length === 0) errors.push('no valid entries parsed');
  return { entries, errors, skipped };
}

/** Validate a freshly downloaded file against the last good one. */
export interface ValidateOptions {
  /** Max raw bytes accepted. */
  maxBytes?: number;
  /** Min raw bytes accepted (guards against a truncated download). */
  minBytes?: number;
  /** Reject if it keeps less than this share of the previous entry count. */
  minKeepRatio?: number;
  previousCount?: number;
}

export interface ValidateOutcome {
  ok: boolean;
  reason?: string;
  entryCount: number;
}

export function validateUad(text: string, opts: ValidateOptions = {}): ValidateOutcome {
  const maxBytes = opts.maxBytes ?? 20 * 1024 * 1024;
  const minBytes = opts.minBytes ?? 1000;
  const byteLen = Buffer.byteLength(text, 'utf8');
  if (byteLen > maxBytes) return { ok: false, reason: `file too large (${byteLen} bytes)`, entryCount: 0 };
  if (byteLen < minBytes) return { ok: false, reason: 'file suspiciously small', entryCount: 0 };

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not valid JSON', entryCount: 0 };
  }
  const parsed = parseUad(raw);
  if (parsed.entries.length === 0) return { ok: false, reason: 'no valid entries', entryCount: 0 };

  if (opts.previousCount && opts.previousCount > 0) {
    const ratio = parsed.entries.length / opts.previousCount;
    const min = opts.minKeepRatio ?? 0.8;
    if (ratio < min) {
      return { ok: false, reason: `lost too many entries (${parsed.entries.length}/${opts.previousCount})`, entryCount: parsed.entries.length };
    }
  }
  return { ok: true, entryCount: parsed.entries.length };
}

/** Differences between two UAD snapshots. */
export interface UadDiff {
  added: string[];
  removed: string[];
  changed: Array<{ id: string; from: Risk; to: Risk }>;
}

export function diffUad(prev: Map<string, UadEntry>, next: Map<string, UadEntry>): UadDiff {
  const added: string[] = [];
  const removed: string[] = [];
  const changed: UadDiff['changed'] = [];
  for (const [id, e] of next) {
    const p = prev.get(id);
    if (!p) added.push(id);
    else if (p.risk !== e.risk) changed.push({ id, from: p.risk, to: e.risk });
  }
  for (const id of prev.keys()) if (!next.has(id)) removed.push(id);
  return { added, removed, changed };
}

/** Convert a UAD entry into our DB entry shape. 'unlisted' has no DB analogue
 *  (unknown packages are already treated as unlisted), so it maps to expert
 *  here and callers skip it before merging. */
export function uadToDbEntry(e: UadEntry): PackageDbEntry {
  const risk4 = (e.risk === 'unlisted' ? 'expert' : e.risk) as PackageDbEntry['risk'];
  const action: PackageDbEntry['action'] = risk4 === 'safe' ? 'uninstall' : 'disable';
  const category: PackageDbEntry['category'] =
    e.list.toLowerCase() === 'aosp' ? 'aosp'
      : e.list.toLowerCase() === 'carrier' ? 'carrier'
        : e.list.toLowerCase() === 'google' ? 'google' : 'oem';
  return {
    id: e.id,
    name: e.id.split('.').pop() ?? e.id,
    brand: 'any',
    category,
    risk: risk4,
    description: e.description,
    dependsOn: e.dependencies,
    neededBy: e.neededBy,
    featureTags: [],
    action,
    osScope: {},
    alternatives: [],
    source: 'Universal Android Debloater NG',
    verified: false,
  };
}
