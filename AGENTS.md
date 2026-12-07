# Trycycle v2 — Agent Guide

Personal daily-routine optimizer, side-project finisher, and 5-stat cognitive-fatigue balancer centered on an interactive 24-hour concentric donut clock.

## Workspace Map

- `packages/shared`: Zero-dependency TypeScript domain models, CVD palettes, midnight-crossing time math, task prerequisite DAG, and 5-stat RPG fatigue simulation + ranker (`@trycycle/shared`).
- `apps/api`: Cloudflare Worker (`Hono` + `Cloudflare D1` + `better-auth`) serving auth and multi-tenant delta sync.
- `apps/web`: Offline-first Vue 3 + Vite + Tailwind CSS v4 + shadcn-vue + Pinia + Dexie PWA.
- `../trycycle-alpha`: Legacy Quasar archive — strictly **read-only**.

## Architecture Invariants

1. **Zero-Dependency `packages/shared`**: Never import Node, Browser/DOM, IndexedDB, or Cloudflare Worker APIs in `packages/shared`. Inject clocks/dates (`now`, `todayDate`, `nowIso`) explicitly for 100% deterministic math.
2. **Multi-Tenant D1 Isolation & Server Sync Cursor**: Every D1 domain table uses composite `PRIMARY KEY (user_id, id)` with LWW upserts (`WHERE excluded.updated_at >= table.updated_at`) and delta pulls filtered by server-assigned `synced_at` (never client clocks). Always inject `user_id` from the server-verified session.
3. **Auth & Client Cache Fail-Closed Guardrails**: `BETTER_AUTH_SECRET` must be configured (`>= 32` chars, never the default fallback), and `DEV_AUTH_BYPASS` is double-gated (`ENVIRONMENT === 'local' && DEV_AUTH_BYPASS === 'true'`, default `false`). Wipe Dexie domain tables (`clearDomainData()`) on `signOut()` or account switch.
4. **Offline-First Tombstone Sync**: Deletions set `deletedAt` (ISO-8601 UTC) instead of hard-deleting so delta pulls propagate deletes across devices.
5. **Domain Vocabulary & Decisions**: Consult `GLOSSARY.md` for domain nouns and `docs/adr/` before re-litigating settled trade-offs.

## Verification & Tooling

- Run bare `just` for the Operational Compass and grouped recipe list (`Justfile` + `just/*.just`).
- `just qa` — parallel ESLint, Prettier check, TypeScript typecheck, Vitest, and governance invariants across all workspaces.
- `just build` — builds `shared`, verifies `api` Worker dry-run bundle, and builds `web` PWA.
- `just dev` — starts local Worker (`:8787`) and Vite PWA (`:5173`) with graceful `Ctrl+C` teardown.
