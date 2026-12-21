# Trycycle

Personal daily-routine optimizer, side-project finisher, and 5-stat cognitive-fatigue balancer centered on an interactive 24-hour concentric donut clock.

> **Turnkey Hosted Edition:** Don't want to self-host? A managed version with zero-knowledge end-to-end encryption and isolated multi-device sync is planned for [trycycle.today](https://trycycle.today) as a one-time $1 lifetime unlock. This repository contains the open-source MIT self-hostable core.

## Highlights

- **24-Hour Concentric Donut Clock:** Interactive daily timeline supporting midnight-crossing intervals, fixed vs. flexible anchors, and solar daylight context.
- **5-Stat Cognitive-Fatigue Engine:** Tracks `analytical`, `creative`, `executive`, `physical`, and `social` energy across the day with context-switching tax and context-saving bonuses.
- **Stepping-Stone Task DAG:** Acyclic prerequisite graph with S/M/L sizing, "where I left off" breadcrumbs, and per-occurrence recurring completions.
- **Offline-First PWA:** Local-first IndexedDB storage via Dexie with portable JSON backup/restore and optional Cloudflare D1 delta sync.
- **CVD-Safe Themes & Auto Solar Mode:** Curated color-vision-deficiency-safe palettes plus custom muscle-color presets and sunrise-sunset theme switching.

## Workspace Layout

- `packages/shared` — Zero-dependency TypeScript domain models, palettes, midnight-crossing time math, task DAG, and 5-stat fatigue simulation (`@trycycle/shared`).
- `apps/web` — Offline-first Vue 3 + Vite + Tailwind CSS v4 + Pinia + Dexie PWA.
- `apps/api` — Cloudflare Worker (`Hono` + `Cloudflare D1` + `better-auth`) for local or self-hosted multi-tenant delta sync.
- `docs/adr` — Architecture Decision Records documenting core trade-offs.

## Local & Self-Hosted Quickstart

Prerequisites: Node.js `>= 22`, npm, and [`just`](https://github.com/casey/just) (`>= 1.40`).

```bash
# 1. Inspect available recipes
just

# 2. Verify toolchain and install dependencies
just preflight
just setup

# 3. Initialize local Worker env and apply local D1 migrations
just dev-env-init
just db-migrate-local

# 4. Run Worker (:8787) and Vite PWA (:5173) together
just dev
```

## Quality Gates & Builds

```bash
# Parallel ESLint, Prettier check, TypeScript typecheck, Vitest, and governance checks
just qa

# Build @trycycle/shared, dry-run bundle apps/api, and build apps/web PWA
just build
```

## License

MIT — see [LICENSE](./LICENSE).
