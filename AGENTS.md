# Trycycle v2 — Agent Guide

Personal daily-routine optimizer, side-project finisher, and 5-stat cognitive-fatigue balancer centered on an interactive 24-hour concentric donut clock.

## Workspace Map

- `packages/shared`: Pure TypeScript domain models, CVD palettes, midnight-crossing time math, task prerequisite DAG, and 5-stat RPG fatigue simulation + ranker (`@trycycle/shared`).
- `apps/api`: Cloudflare Worker (`Hono` + `Cloudflare D1` + `better-auth/minimal`) serving auth and multi-tenant delta sync.
- `apps/web`: Offline-first Vue 3 + Vite + Tailwind CSS v4 + shadcn-vue + Pinia + Dexie PWA.
- `/home/pendragon/Projects/trycycle-alpha`: Legacy archive — strictly **read-only**.

## Architecture Invariants

1. **Zero-Dependency `packages/shared`**: Never import Node, Browser/DOM, IndexedDB, or Cloudflare Worker APIs in `packages/shared`. Inject clocks/dates (`now`, `todayDate`, `nowIso`) explicitly so all math is 100% deterministic.
2. **Multi-Tenant D1 Isolation**: Every domain table in D1 uses composite `PRIMARY KEY (user_id, id)` and upserts under `WHERE excluded.updated_at >= table.updated_at`. Always inject `user_id` from the server-verified session; never trust client-supplied user IDs.
3. **Auth Fail-Closed Guardrail**: `DEV_AUTH_BYPASS` is double-gated (`env.ENVIRONMENT === 'local' && env.DEV_AUTH_BYPASS === 'true'`) and defaults to `false`. Non-local or unauthenticated requests always fail closed with `401 Unauthorized`.
4. **Offline-First Tombstone Sync**: Deletions set `deletedAt` (ISO-8601 UTC) instead of hard-deleting so delta pulls propagate deletes across devices.

## Verification

- `just qa` — runs ESLint, TypeScript typecheck, and Vitest across all workspaces.
- `just build` — builds all workspaces.
- `just format` — formats files with Prettier.
