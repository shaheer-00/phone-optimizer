# Changelog

All notable changes to Phone Optimizer are recorded here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
the project follows [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2026-12-16

First public release.

### Added
- **Connect** — USB detection with guided setup, multi-device picker by serial, wireless debugging (pair + connect), and a full setup guide.
- **Pulse** — live device model, Android / One UI version, RAM, storage, battery level and battery temperature, read from the phone. Unreadable values shown as unavailable.
- **Map** — every installed package with risk badges, search, filters, orbit/list views, detail pane with rating source and cross-check, "Features I use" shields, and suggested removals.
- **Plan (Review)** — preview of every change, protected / locked packages, and dependency warnings. Nothing runs without confirmation.
- **Grandma Mode** — five-step simplification wizard with a device-derived never-touch set and post-run verification of essentials.
- **Slow Phone** — six-step wizard (diagnose, background, screen, graphics renderer, network, storage) with the trade-off of each option shown inline.
- **Analyse** — read-only report: battery drain per app, screen time, permission census, wake locks, and "Worth checking" findings.
- **Tune** — animation-scale tweaks, RAM clean, Private DNS, cache trim and force-stop, with honest expectations.
- **Rewind** — JSON snapshots written before every change, one-click restore, and an action log.
- **Safety gate** — locked packages rejected in the main process, unlisted packages left alone, strict package-name validation, `execFile` arg arrays (no shell strings), and UAD-ng cross-check that can only make a rating stricter.
- **Package database** — versioned `data/packages.samsung.json`, with optional runtime import of an external UAD-ng list.
- **Installer** — NSIS setup for Windows with bundled Android platform-tools (no separate ADB install).
- 309 Vitest tests across 38 files, TypeScript strict typecheck.

[1.0.0]: https://github.com/shaheer-00/phone-optimizer/releases/tag/v1.0.0
