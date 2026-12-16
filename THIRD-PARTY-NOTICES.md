# Third-party notices

Phone Optimizer's own source code is licensed under the MIT License — see [LICENSE](LICENSE).
Components bundled with or used by the application carry their own licenses:

| Component | Where it lives | License |
|---|---|---|
| **Android platform-tools** (`adb.exe`, DLLs) | bundled in the installer; `platform-tools/` in a dev checkout | © The Android Open Source Project — Apache License 2.0 |
| **Sora**, **Manrope**, **JetBrains Mono** typefaces | `src/renderer/ui/fonts/` | SIL Open Font License 1.1 — license texts: `src/renderer/ui/fonts/OFL-*.txt` |
| **UAD-ng package list** — used for rating cross-check | downloaded at runtime by the user (`node fetch-uad.mjs` / in-app import); **not redistributed** in this repository | [Universal Android Debloater Next Generation](https://github.com/Universal-Debloater-Alliance/universal-android-debloater-next-generation) — GPL-3.0 |
| **Electron**, **React** and other npm packages | `node_modules/` (installed by `npm install`) | see each package's license |
