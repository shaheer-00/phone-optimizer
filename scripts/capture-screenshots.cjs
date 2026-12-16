// Capture README screenshots from the real Electron app running on the mock
// executor (no phone needed). Output: docs/screenshots/*.png
//
// Usage: npm run shots
// Playwright is resolved from the project, then from the npx cache.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

function loadPlaywright() {
  try {
    return require('playwright');
  } catch (e) { /* fall through to the npx cache */ }

  const cache = path.join(process.env.LOCALAPPDATA || process.env.HOME || '', 'npm-cache', '_npx');
  if (fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache)) {
      const candidate = path.join(cache, dir, 'node_modules', 'playwright');
      if (fs.existsSync(candidate)) return require(candidate);
    }
  }
  throw new Error('playwright not found — run `npx playwright --version` once, or `npm i -D playwright`');
}

const { _electron: electron } = loadPlaywright();

const APP_DIR = path.resolve(__dirname, '..');
const OUT = path.join(APP_DIR, 'docs', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name) {
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, name + '.png') });
  console.log('shot', name);
}

(async () => {
  // Throwaway userData dir: the app reads/writes backups + logs there, and the
  // real profile holds this machine's phone serial. Screenshots must not leak it.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'po-shots-'));
  // Seed a fake snapshot so Rewind shows content instead of the empty state.
  const demoPkgs = [
    'com.samsung.android.app.spage', 'com.samsung.android.bixby.agent',
    'com.samsung.android.dex', 'com.samsung.android.app.spay',
  ];
  const backupsDir = path.join(profile, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  fs.writeFileSync(
    path.join(backupsDir, 'demo-0001.json'),
    JSON.stringify({
      id: 'demo-0001',
      deviceSerial: 'R5CT1234ABC',
      timestamp: new Date(Date.now() - 3600e3).toISOString(),
      packages: demoPkgs.map((packageName) => ({ packageName, enabled: false, risk: 'safe' })),
    }, null, 2),
  );
  const app = await electron.launch({
    executablePath: path.join(APP_DIR, 'node_modules', 'electron', 'dist', 'electron.exe'),
    args: ['.', `--user-data-dir=${profile}`],
    cwd: APP_DIR,
    env: { ...process.env, PHONE_OPTIMIZER_MOCK: '1' },
    timeout: 90000,
  });

  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');

  const setTheme = (t) =>
    page.evaluate((v) => { try { localStorage.setItem('po-theme', v); } catch (e) { /* ignore */ } }, t);

  await setTheme('dark');
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await sleep(3000);

  const nav = (label) => page.locator('nav[aria-label="Main"] button', { hasText: label }).first();

  await shot(page, '01-connect');
  await nav('Pulse').click(); await sleep(1500); await shot(page, '02-pulse');
  await nav('Map').click(); await sleep(1800); await shot(page, '03-map');
  await nav('Analyse').click(); await sleep(3500); await shot(page, '04-analyse');

  // Grandma Mode: advance to the Apps step so the screenshot shows real content.
  await nav('Grandma Mode').click(); await sleep(1500);
  await page.locator('button', { hasText: 'Next' }).first().click().catch(() => {});
  await sleep(1500);
  await shot(page, '05-grandma');

  // Slow Phone: run the diagnosis, then move to the Background step.
  await nav('Slow Phone').click(); await sleep(1200);
  await page.locator('button', { hasText: 'Run diagnosis' }).first().click().catch(() => {});
  await sleep(2000);
  await shot(page, '06-slow-diagnose');
  await page.locator('button', { hasText: 'Next' }).first().click().catch(() => {});
  await sleep(1500);
  await shot(page, '06-slow');

  await nav('Tune').click(); await sleep(1500); await shot(page, '07-tune');
  await nav('Rewind').click(); await sleep(1200); await shot(page, '08-rewind');

  await nav('About').click(); await sleep(1000); await shot(page, '09-about');
  await page.keyboard.press('Escape'); await sleep(400);

  await setTheme('light');
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await sleep(3000);
  await nav('Map').click(); await sleep(1800); await shot(page, '10-map-light');

  await app.close();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ }
})().catch((err) => { console.error(err); process.exit(1); });
