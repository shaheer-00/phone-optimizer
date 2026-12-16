import fs from 'node:fs';
import path from 'node:path';
import { loadPackageDb, indexDb } from '@shared/packageDb';
import { parseUad, validateUad, stricter, riskRank, uadToDbEntry, type UadEntry, type UadDiff } from '@shared/uad';
import type { PackageDb, PackageDbEntry, Risk, CrossCheck } from '@shared/types';

export const UAD_URL =
  'https://raw.githubusercontent.com/Universal-Debloater-Alliance/universal-android-debloater-next-generation/main/resources/assets/uad_lists.json';
export const UAD_LICENSE = 'GPL-3.0';
export const UAD_SOURCE = 'Universal Android Debloater NG';

export interface UadMeta {
  version: string;
  date: string;
  source: string;
  license: string;
}

export interface DbState {
  localDb: PackageDb;
  uad: Map<string, UadEntry>;
  uadMeta: UadMeta | null;
  /** Precedence-merged view: local locked wins, UAD can only raise risk. */
  index: Map<string, PackageDbEntry>;
  /** Per local entry: does the independent list agree, disagree, or say nothing. */
  crossCheck: Map<string, CrossCheck>;
  errors: string[];
  source: string;
}

/** Merge local DB + UAD entries into one index.
 *  - local `locked` always wins (never lowered)
 *  - otherwise the stricter of the two risks
 *  - local entry's name/description preferred; UAD fills gaps
 */
export function mergeIndex(local: PackageDb, uad: Map<string, UadEntry>): Map<string, PackageDbEntry> {
  const out = new Map<string, PackageDbEntry>();
  const localIndex = indexDb(local);
  for (const [id, entry] of localIndex) out.set(id, entry);
  for (const [id, u] of uad) {
    if (u.risk === 'unlisted') continue; // no rating: leave alone, same as unknown
    const dbE = uadToDbEntry(u);
    const existing = out.get(id);
    if (!existing) {
      out.set(id, dbE);
    } else {
      const mergedRisk: PackageDbEntry['risk'] =
        existing.risk === 'locked' ? 'locked' : (stricter(existing.risk, u.risk) as PackageDbEntry['risk']);
      // Only when the independent list makes it *riskier* do we stop promising
      // an uninstall. An author's own action choice for an agreed rating stands.
      const raised = riskRank(mergedRisk) > riskRank(existing.risk);
      out.set(id, {
        ...existing,
        risk: mergedRisk,
        action: raised ? 'disable' : existing.action,
        description: existing.description || dbE.description,
        neededBy: [...new Set([...existing.neededBy, ...dbE.neededBy])],
        dependsOn: [...new Set([...existing.dependsOn, ...dbE.dependsOn])],
        source: existing.source === 'unknown' ? dbE.source : existing.source,
      });
    }
  }
  return out;
}

/**
 * Per local entry, how the independent (UAD-ng) list compares.
 * Computed at load time so a list update can never leave a stale verdict behind.
 */
export function crossCheckIndex(local: PackageDb, uad: Map<string, UadEntry>): Map<string, CrossCheck> {
  const out = new Map<string, CrossCheck>();
  for (const e of local.entries) {
    const u = uad.get(e.id);
    if (!u || u.risk === 'unlisted') {
      out.set(e.id, 'none');
      continue;
    }
    out.set(e.id, u.risk === e.risk ? 'agree' : 'stricter');
  }
  return out;
}

export function readJson(file: string): unknown | null {  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export interface LoadDbOptions {
  appPath: string;
  resourcesPath?: string;
  isPackaged?: boolean;
  userDataDir: string;
}

/** UAD file locations: userData cache (last good) > bundled resources > appPath. */
function uadCandidates(opts: LoadDbOptions): string[] {
  return [
    path.join(opts.userDataDir, 'uad', 'uad_lists.json'),
    ...(opts.isPackaged && opts.resourcesPath ? [path.join(opts.resourcesPath, 'uad', 'uad_lists.json')] : []),
    path.join(opts.appPath, 'resources', 'uad', 'uad_lists.json'),
    path.join(opts.appPath, 'uad_lists.json'),
  ];
}

export function loadUad(opts: LoadDbOptions): { uad: Map<string, UadEntry>; meta: UadMeta | null; file: string | null; errors: string[] } {
  const errors: string[] = [];
  for (const file of uadCandidates(opts)) {
    const raw = readJson(file);
    if (!raw) continue;
    const parsed = parseUad(raw);
    if (parsed.entries.length === 0) {
      errors.push(`${file}: ${parsed.errors.join('; ')}`);
      continue;
    }
    const stat = fs.statSync(file);
    return {
      uad: new Map(parsed.entries.map((e) => [e.id, e])),
      meta: {
        version: String((raw as any)?.__version ?? 'snapshot'),
        date: stat.mtime.toISOString().slice(0, 10),
        source: UAD_SOURCE,
        license: UAD_LICENSE,
      },
      file,
      errors,
    };
  }
  return { uad: new Map(), meta: null, file: null, errors: errors.length ? errors : ['no UAD list found'] };
}

export function loadDbState(opts: LoadDbOptions): DbState {
  const errors: string[] = [];
  // local DB
  const localCandidates = [
    ...(opts.isPackaged && opts.resourcesPath ? [path.join(opts.resourcesPath, 'data', 'packages.samsung.json')] : []),
    path.join(opts.appPath, 'data', 'packages.samsung.json'),
  ];
  let localDb: PackageDb = { version: 1, updatedAt: '', entries: [] };
  let source = 'none';
  for (const file of localCandidates) {
    const raw = readJson(file);
    if (!raw) continue;
    const res = loadPackageDb(raw);
    errors.push(...res.errors);
    if (res.db) { localDb = res.db; source = file; break; }
  }
  const u = loadUad(opts);
  errors.push(...u.errors);
  return {
    localDb,
    uad: u.uad,
    uadMeta: u.meta,
    index: mergeIndex(localDb, u.uad),
    crossCheck: crossCheckIndex(localDb, u.uad),
    errors,
    source,
  };
}

/** Compute the diff shown to the user when a new UAD file arrives. */
export function diffAgainst(state: DbState, next: Map<string, UadEntry>): UadDiff {
  const prev = state.uad;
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

export function writeUadCache(userDataDir: string, text: string): string {
  const dir = path.join(userDataDir, 'uad');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'uad_lists.json');
  // keep one previous good copy for rollback
  if (fs.existsSync(file)) {
    try { fs.copyFileSync(file, path.join(dir, 'uad_lists.prev.json')); } catch { /* ignore */ }
  }
  fs.writeFileSync(file, text, 'utf8');
  return file;
}

export function rollbackUad(userDataDir: string): boolean {
  const dir = path.join(userDataDir, 'uad');
  const cur = path.join(dir, 'uad_lists.json');
  const prev = path.join(dir, 'uad_lists.prev.json');
  if (!fs.existsSync(prev)) return false;
  fs.copyFileSync(prev, cur);
  return true;
}

export { validateUad };
