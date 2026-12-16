import fs from 'node:fs';
import path from 'node:path';
import { UAD_URL, validateUad, writeUadCache, rollbackUad, diffAgainst, loadDbState, type DbState, type LoadDbOptions } from './loadDb';
import { parseUad } from '@shared/uad';

export interface UpdateCheckResult {
  ok: boolean;
  reason?: string;
  entryCount?: number;
  diff?: { added: string[]; removed: string[]; changed: Array<{ id: string; from: string; to: string }> };
  onPhone?: Array<{ id: string; change: string }>;
}

interface CheckState { lastCheck: string | null }

function stateFile(userDataDir: string): string {
  return path.join(userDataDir, 'uad', 'check-state.json');
}
function readState(userDataDir: string): CheckState {
  try {
    const f = stateFile(userDataDir);
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch { /* ignore */ }
  return { lastCheck: null };
}
function writeState(userDataDir: string, s: CheckState): void {
  const f = stateFile(userDataDir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(s), 'utf8');
}

/** True if we have not checked within the last 24h. */
export function shouldCheck(userDataDir: string, now = Date.now()): boolean {
  const { lastCheck } = readState(userDataDir);
  if (!lastCheck) return true;
  return now - Date.parse(lastCheck) > 24 * 60 * 60 * 1000;
}

/** Download the UAD file over HTTPS and validate it. No device data is sent. */
export async function fetchUad(url = UAD_URL, timeoutMs = 20_000): Promise<{ ok: boolean; text?: string; reason?: string }> {
  if (!url.startsWith('https://')) return { ok: false, reason: 'refusing non-HTTPS URL' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // A plain GET with no body: nothing about the device leaves this machine.
    const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'PhoneOptimizer' } });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const text = await res.text();
    return { ok: true, text };
  } catch (e) {
    return { ok: false, reason: String(e) };
  } finally {
    clearTimeout(timer);
  }
}

/** Check, validate, diff, and (only if valid) write the cache. */
export async function checkForUpdate(opts: LoadDbOptions & { state: DbState; installedPackages?: string[] }): Promise<UpdateCheckResult> {
  const fetched = await fetchUad();
  writeState(opts.userDataDir, { lastCheck: new Date().toISOString() });
  if (!fetched.ok || !fetched.text) return { ok: false, reason: fetched.reason ?? 'download failed' };

  const prevCount = opts.state.uad.size;
  const validation = validateUad(fetched.text, { previousCount: prevCount });
  if (!validation.ok) return { ok: false, reason: validation.reason, entryCount: validation.entryCount };

  const parsed = parseUad(JSON.parse(fetched.text));
  const next = new Map(parsed.entries.map((e) => [e.id, e]));
  const diff = diffAgainst(opts.state, next);

  // Only persist after validation passes.
  writeUadCache(opts.userDataDir, fetched.text);

  const onPhoneSet = new Set(opts.installedPackages ?? []);
  const onPhone: Array<{ id: string; change: string }> = [];
  for (const id of diff.added) if (onPhoneSet.has(id)) onPhone.push({ id, change: 'added' });
  for (const id of diff.removed) if (onPhoneSet.has(id)) onPhone.push({ id, change: 'removed' });
  for (const c of diff.changed) if (onPhoneSet.has(c.id)) onPhone.push({ id: c.id, change: `${c.from} → ${c.to}` });

  return { ok: true, entryCount: validation.entryCount, diff, onPhone };
}

/** One-click rollback to the previous cached copy. */
export function rollback(userDataDir: string): boolean {
  return rollbackUad(userDataDir);
}

/** Reload state from disk after an update/rollback. */
export function reload(opts: LoadDbOptions): DbState {
  return loadDbState(opts);
}
