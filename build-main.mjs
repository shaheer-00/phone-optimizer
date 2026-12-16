import esbuild from 'esbuild';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = __dirname;

const shared = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  alias: {
    '@shared': path.join(root, 'src/shared'),
    '@main': path.join(root, 'src/main'),
    '@preload': path.join(root, 'src/preload'),
    '@renderer': path.join(root, 'src/renderer'),
    '@': path.join(root, 'src'),
  },
  logLevel: 'info',
};

await esbuild.build({
  ...shared,
  entryPoints: [path.join(root, 'src/main/index.ts')],
  outfile: path.join(root, 'dist-electron/main.js'),
});

// preload is already a .cjs source; copy it as-is into dist-electron
await esbuild.build({
  ...shared,
  entryPoints: [path.join(root, 'src/preload/preload.cjs')],
  outfile: path.join(root, 'dist-electron/preload.cjs'),
});

console.log('main + preload built');
