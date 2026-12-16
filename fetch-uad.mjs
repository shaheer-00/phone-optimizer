// Fetches the UAD-ng package list at build time into resources/uad/.
// The list is GPL-3.0 and is NOT committed to this repo (see .gitignore).
// Usage: node fetch-uad.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const URL_UAD =
  'https://raw.githubusercontent.com/Universal-Debloater-Alliance/universal-android-debloater-next-generation/main/resources/assets/uad_lists.json';
const outDir = path.join(__dirname, 'resources', 'uad');
const outFile = path.join(outDir, 'uad_lists.json');

const res = await fetch(URL_UAD);
if (!res.ok) {
  console.error(`fetch failed: HTTP ${res.status}`);
  process.exit(1);
}
const text = await res.text();
const json = JSON.parse(text);
const count = Object.keys(json).length;
if (count < 1000) {
  console.error(`refusing: only ${count} entries`);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, text, 'utf8');
fs.writeFileSync(
  path.join(outDir, 'NOTICE.txt'),
  'Universal Android Debloater NG package list.\nSource: https://github.com/Universal-Debloater-Alliance/universal-android-debloater-next-generation\nLicense: GPL-3.0\n',
);
console.log(`wrote ${outFile} (${count} entries)`);
