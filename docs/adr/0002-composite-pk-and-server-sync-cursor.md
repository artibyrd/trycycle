# ADR-0002: Composite `(user_id, id)` Primary Keys and Server-Assigned `synced_at` Cursor

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Trycycle v2 is offline-first: clients generate UUID primary keys locally in Dexie IndexedDB and periodically push/pull delta updates against Cloudflare D1 (`/api/sync`). Because D1 holds multiple tenants in shared tables and client device clocks can drift across desktop and mobile browsers, naive `id TEXT PRIMARY KEY` schemas and client-clock `?since=updated_at` cursors introduce both cross-tenant overwrite risks and silent missed deltas.

## Decision

1. Every domain table in D1 (`projects`, `tasks`, `day_templates`, `daily_logs`, `time_blocks`) uses a **composite primary key `PRIMARY KEY (user_id, id)`** and upserts strictly under `ON CONFLICT(user_id, id) DO UPDATE ... WHERE excluded.updated_at >= table.updated_at`, with `user_id` always injected from the server-verified session.
2. Every domain table carries a **server-assigned `synced_at` timestamp** indexed on `(user_id, synced_at)`. Incremental delta pulls (`GET /api/sync?since=...`) filter on `synced_at >= ?`, while conflict resolution continues to compare record-level `updated_at` (LWW) and propagates deletions via `deleted_at` tombstones.
3. On the client, `apps/web` clears all Dexie domain tables and sync cursors (`clearDomainData()`) on `signOut()` or whenever `/api/me` resolves a different `user.id`.

## Alternatives Considered

- **Single-column `id TEXT PRIMARY KEY` with application-level ownership checks:** Vulnerable to accidental omission in future queries and allows a malicious or colliding UUID from User B to block or hijack User A's row.
- **Filtering `GET /api/sync?since=...` by client `updated_at`:** If Device B's clock lags behind the server's `lastSyncedAt`, records pushed by Device B can land with `updated_at < Device A's lastSyncedAt` and be permanently missed on Device A's next pull.

## Consequences

- Cross-tenant UUID collision or overwrite is mathematically prevented at the SQLite constraint layer.
- Delta pulls remain immune to client clock skew across devices (`synced_at` is monotonic per server receipt), at the small cost of one extra column and index per domain table.
- Because primary key changes in SQLite/D1 require table rebuilds, this schema decision is effectively one-way once applied to a production Cloudflare D1 database.
