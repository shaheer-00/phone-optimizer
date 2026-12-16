import fs from 'node:fs';
import path from 'node:path';

/** PC-side preferences. Never stored on the phone. */
export interface Prefs {
  /** Renderer to re-apply whenever a phone connects, or null for never. */
  reapplyRenderer: string | null;
}

const DEFAULTS: Prefs = { reapplyRenderer: null };

function file(dir: string): string {
  return path.join(dir, 'prefs.json');
}

export function readPrefs(dir: string): Prefs {
  try {
    const raw = JSON.parse(fs.readFileSync(file(dir), 'utf8')) as Partial<Prefs>;
    return {
      reapplyRenderer: typeof raw.reapplyRenderer === 'string' ? raw.reapplyRenderer : null,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writePrefs(dir: string, prefs: Prefs): void {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file(dir), JSON.stringify(prefs, null, 2), 'utf8');
  } catch {
    // preferences are a convenience; failing to save must not crash anything
  }
}
