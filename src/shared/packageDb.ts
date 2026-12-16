import type { PackageDb, PackageDbEntry, Risk } from '@shared/types';

const BRANDS = new Set(['samsung', 'xiaomi', 'oppo', 'vivo', 'google', 'motorola', 'any']);
const CATEGORIES = new Set(['oem', 'carrier', 'google', 'aosp']);
const RISKS = new Set<Risk>(['safe', 'caution', 'expert', 'locked']);

export interface ValidateResult {
  ok: boolean;
  db?: PackageDb;
  errors: string[];
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

/** Validate + normalise one entry. Unknown risk defaults to 'expert' (fail safe, never 'safe'). */
export function normalizeEntry(raw: unknown, index: number): { entry: PackageDbEntry | null; errors: string[] } {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { entry: null, errors: [`entry[${index}]: not an object`] };
  }
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!id || !/^[a-zA-Z0-9_.]+$/.test(id)) {
    errors.push(`entry[${index}]: invalid id ${JSON.stringify(r.id)}`);
    return { entry: null, errors };
  }
  const risk = (typeof r.risk === 'string' && RISKS.has(r.risk as Risk) ? r.risk : 'expert') as PackageDbEntry['risk'];
  if (typeof r.risk === 'string' && !RISKS.has(r.risk as Risk)) {
    errors.push(`entry[${index}] (${id}): unknown risk '${r.risk}', defaulted to expert`);
  }
  const brand = (typeof r.brand === 'string' && BRANDS.has(r.brand) ? r.brand : 'any') as PackageDbEntry['brand'];
  const category = (typeof r.category === 'string' && CATEGORIES.has(r.category) ? r.category : 'oem') as PackageDbEntry['category'];
  const action = r.action === 'uninstall' ? 'uninstall' : 'disable';
  const scopeRaw = (r.osScope && typeof r.osScope === 'object' ? r.osScope : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

  const entry: PackageDbEntry = {
    id,
    name: typeof r.name === 'string' && r.name ? r.name : id,
    brand,
    category,
    risk,
    description: typeof r.description === 'string' ? r.description : '',
    dependsOn: asStringArray(r.dependsOn),
    neededBy: asStringArray(r.neededBy),
    featureTags: asStringArray(r.featureTags),
    action,
    osScope: { minAndroid: num(scopeRaw.minAndroid), maxAndroid: num(scopeRaw.maxAndroid), oneui: num(scopeRaw.oneui) },
    alternatives: asStringArray(r.alternatives),
    source: typeof r.source === 'string' ? r.source : 'unknown',
    verified: r.verified === true,
    verifiedOn:
      r.verifiedOn && typeof r.verifiedOn === 'object'
        ? {
            device: String((r.verifiedOn as any).device ?? ''),
            osVersion: String((r.verifiedOn as any).osVersion ?? ''),
            date: String((r.verifiedOn as any).date ?? ''),
          }
        : undefined,
  };
  return { entry, errors };
}

/** Validate a whole DB document. Returns normalised DB even with minor errors (non-fatal). */
export function loadPackageDb(raw: unknown): ValidateResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['DB is not an object'] };
  const r = raw as Record<string, unknown>;
  const version = typeof r.version === 'number' ? r.version : 1;
  const updatedAt = typeof r.updatedAt === 'string' ? r.updatedAt : '';
  const rawEntries = Array.isArray(r.entries) ? r.entries : [];
  if (!Array.isArray(r.entries)) errors.push('entries is not an array');

  const entries: PackageDbEntry[] = [];
  const seen = new Set<string>();
  rawEntries.forEach((e, i) => {
    const { entry, errors: e2 } = normalizeEntry(e, i);
    errors.push(...e2);
    if (!entry) return;
    if (seen.has(entry.id)) {
      errors.push(`entry[${i}]: duplicate id ${entry.id} ignored`);
      return;
    }
    seen.add(entry.id);
    entries.push(entry);
  });

  const db: PackageDb = { version, updatedAt, entries };
  return { ok: entries.length > 0, db, errors };
}

/** Build a lookup map. Later entries do not overwrite earlier ones (first wins). */
export function indexDb(db: PackageDb): Map<string, PackageDbEntry> {
  const map = new Map<string, PackageDbEntry>();
  for (const e of db.entries) if (!map.has(e.id)) map.set(e.id, e);
  return map;
}

/**
 * Map an external list (e.g. UAD-ng uad_lists.json) into our schema at runtime.
 * UAD shape (per entry): { id, list: "Aosp"|"Oem"|"Carrier"|"Google"|"Misc"|..., description,
 *   dependencies, neededBy, labels, removal: "Recommended"|"Advanced"|"Expert"|"Unsafe"|"Unlisted"|... }
 * We only *read* the fields at runtime; no UAD data is stored in this repo.
 */
export function importExternalList(raw: unknown): PackageDbEntry[] {
  const out: PackageDbEntry[] = [];
  const arr = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as any).packages)
      ? (raw as any).packages
      : [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const it = item as Record<string, unknown>;
    const id = typeof it.id === 'string' ? it.id : '';
    if (!id || !/^[a-zA-Z0-9_.]+$/.test(id)) continue;
    const removal = String(it.removal ?? '').toLowerCase();
    const risk: PackageDbEntry['risk'] =
      removal === 'unsafe' ? 'locked' : removal === 'expert' ? 'expert' : removal === 'advanced' ? 'caution' : removal === 'recommended' ? 'safe' : 'caution';
    const list = String(it.list ?? '').toLowerCase();
    const category: PackageDbEntry['category'] =
      list === 'aosp' ? 'aosp' : list === 'carrier' ? 'carrier' : list === 'google' ? 'google' : 'oem';
    out.push({
      id,
      name: typeof it.name === 'string' ? it.name : id,
      brand: 'any',
      category,
      risk,
      description: typeof it.description === 'string' ? it.description : '',
      dependsOn: asStringArray(it.dependencies),
      neededBy: asStringArray(it.neededBy),
      featureTags: [],
      action: risk === 'safe' ? 'uninstall' : 'disable',
      osScope: {},
      alternatives: [],
      source: 'imported external list',
      verified: false,
    });
  }
  return out;
}

/** Merge an imported list into a base DB. Base entries win on id conflict. */
export function mergeDb(base: PackageDb, extra: PackageDbEntry[]): PackageDb {
  const have = new Set(base.entries.map((e) => e.id));
  const additions = extra.filter((e) => !have.has(e.id));
  return { ...base, entries: [...base.entries, ...additions] };
}
