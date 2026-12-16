import fs from 'node:fs';
import path from 'node:path';

export interface LocateOptions {
  /** app.getAppPath() in Electron; repo root in dev/tests. */
  appPath: string;
  /** process.resourcesPath in a packaged Electron build. */
  resourcesPath?: string;
  isPackaged?: boolean;
  platform?: NodeJS.Platform;
}

export function adbBinaryName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'adb.exe' : 'adb';
}

/**
 * Resolve the bundled adb binary. Order:
 *  1. packaged: <resources>/platform-tools/adb(.exe)
 *  2. dev:     <appPath>/platform-tools/adb(.exe)
 * Returns null when not found (caller falls back to mock mode).
 */
export function locateBundledAdb(opts: LocateOptions): string | null {
  const platform = opts.platform ?? process.platform;
  const bin = adbBinaryName(platform);
  const candidates: string[] = [];

  if (opts.isPackaged && opts.resourcesPath) {
    candidates.push(path.join(opts.resourcesPath, 'platform-tools', bin));
  }
  candidates.push(path.join(opts.appPath, 'platform-tools', bin));
  // When running from dist-electron/main.js, appPath may be the repo root already.
  candidates.push(path.resolve(opts.appPath, '..', 'platform-tools', bin));

  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch {
      // ignore
    }
  }
  return null;
}
