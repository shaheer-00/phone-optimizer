import type { PackageDbEntry, PackageInfo, DeviceInfo, Risk, CrossCheck } from './types';

export interface ClassifyContext {
  device?: Pick<DeviceInfo, 'androidVersion' | 'oneui' | 'brand'> | null;
  index: Map<string, PackageDbEntry>;
  /** How the rating compares to the independent list, keyed by package id. */
  crossCheck?: Map<string, CrossCheck>;
}

export type FeatureTag = 'bixby' | 'gemini' | 'dex' | 'foldable' | 'samsung-pay';

export const KNOWN_FEATURES: { tag: FeatureTag; label: string }[] = [
  { tag: 'bixby', label: 'Bixby' },
  { tag: 'gemini', label: 'Gemini' },
  { tag: 'dex', label: 'Samsung DeX' },
  { tag: 'foldable', label: 'Foldable screen' },
  { tag: 'samsung-pay', label: 'Samsung Pay' },
];

function parseAndroidMajor(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : undefined;
}

/** OneUI prop is like "60100" for 6.1 -> 6.1 ; also accept "6.1". */
export function parseOneUi(v: string | undefined): number | undefined {
  if (!v) return undefined;
  if (v.includes('.')) {
    const f = parseFloat(v);
    return Number.isFinite(f) ? f : undefined;
  }
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return undefined;
  // One UI props are 5-6 digit codes like 60100 (6.1) or 80000 (8.0):
  // major = n/10000, minor = (n%10000)/100.
  if (n >= 1000) {
    const major = Math.floor(n / 10000);
    const minor = Math.floor((n % 10000) / 100);
    return major + minor / 10;
  }
  return n;
}

/** Is the entry's osScope compatible with this device? Unknown device -> assume compatible. */
export function inOsScope(entry: PackageDbEntry, ctx: ClassifyContext): boolean {
  const android = parseAndroidMajor(ctx.device?.androidVersion);
  const oneui = parseOneUi(ctx.device?.oneui);
  const s = entry.osScope;
  if (s.minAndroid != null && android != null && android < s.minAndroid) return false;
  if (s.maxAndroid != null && android != null && android > s.maxAndroid) return false;
  if (s.oneui != null && oneui != null && oneui < s.oneui) return false;
  return true;
}

/**
 * Classify a package against the DB.
 * - unknown package -> 'unlisted' (leave alone)
 * - locked is ALWAYS locked (never downgraded, regardless of scope/features)
 * - out of osScope -> downgrade to 'expert' (not auto-safe)
 */
export function classifyPackage(pkg: string, ctx: ClassifyContext): { risk: Risk; entry?: PackageDbEntry } {
  const entry = ctx.index.get(pkg);
  if (!entry) return { risk: 'unlisted' };
  if (entry.risk === 'locked') return { risk: 'locked', entry };
  if (!inOsScope(entry, ctx)) return { risk: 'expert', entry };
  return { risk: entry.risk, entry };
}

/** Build a full PackageInfo from a raw row + classification. */
export function enrichPackage(
  base: Pick<PackageInfo, 'packageName' | 'system' | 'user' | 'disabled' | 'id'>,
  ctx: ClassifyContext,
): PackageInfo {
  const { risk, entry } = classifyPackage(base.packageName, ctx);
  return {
    ...base,
    name: entry?.name ?? humanize(base.packageName),
    risk,
    action: entry?.action ?? 'disable',
    description: entry?.description ?? '',
    dependsOn: entry?.dependsOn ?? [],
    neededBy: entry?.neededBy ?? [],
    featureTags: entry?.featureTags ?? [],
    selected: false,
    ...(entry ? { source: entry.source, crossCheck: ctx.crossCheck?.get(entry.id) ?? 'none' } : {}),
  };
}

function humanize(pkg: string): string {
  const seg = pkg.split('.').filter(Boolean);
  const last = seg.length ? seg[seg.length - 1] : pkg;
  return last
    .replace(/[_-]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Features-I-use picker: returns the set of package ids that must be kept
 * because the user uses a feature they map to.
 */
export function packagesForFeatures(index: Map<string, PackageDbEntry>, features: FeatureTag[]): Set<string> {
  const keep = new Set<string>();
  if (features.length === 0) return keep;
  const wanted = new Set(features);
  for (const entry of index.values()) {
    if (entry.featureTags.some((t) => wanted.has(t as FeatureTag))) keep.add(entry.id);
  }
  return keep;
}

/**
 * Apply the feature picker to a package list: any package whose feature is in
 * use is forcibly deselected (and can never be re-selected while the feature is on).
 */
export function applyFeatureGuard(packages: PackageInfo[], keep: Set<string>): PackageInfo[] {
  return packages.map((p) => (keep.has(p.packageName) ? { ...p, selected: false } : p));
}

/** Whether a package may be selected at all (locked + feature-guarded are not). */
export function isSelectable(p: PackageInfo, keep: Set<string> = new Set()): boolean {
  if (p.risk === 'locked') return false;
  if (keep.has(p.packageName)) return false;
  return true;
}

/**
 * Dependency warning: for a set of selected packages, find selected packages
 * that some OTHER package depends on (i.e. appear in another's `dependsOn`),
 * or packages whose `neededBy` intersects installed/selected apps.
 */
export function dependencyWarnings(selected: PackageInfo[], all: PackageInfo[]): { packageName: string; neededBy: string[] }[] {
  const selectedNames = new Set(selected.map((p) => p.packageName));
  const warnings: { packageName: string; neededBy: string[] }[] = [];
  // Map dependency -> dependents from dependsOn relationships in the full list.
  const dependents = new Map<string, string[]>();
  for (const p of all) {
    for (const dep of p.dependsOn) {
      const arr = dependents.get(dep) ?? [];
      arr.push(p.packageName);
      dependents.set(dep, arr);
    }
  }
  for (const p of selected) {
    const byDepends = dependents.get(p.packageName) ?? [];
    const needed = [...new Set([...(p.neededBy ?? []), ...byDepends])];
    // only warn if the dependent is also installed (in all) and not itself selected for removal
    const relevant = needed.filter((n) => all.some((a) => a.packageName === n) && !selectedNames.has(n));
    if (relevant.length) warnings.push({ packageName: p.packageName, neededBy: relevant });
  }
  return warnings;
}
