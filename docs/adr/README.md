# Architecture Decision Records (ADRs)

Historical, immutable point-in-time records explaining **why** a significant decision was made in Trycycle v2.

## When to Write an ADR (All 3 Criteria Required)

Create `docs/adr/NNNN-short-kebab-title.md` only when a decision is:

1. **Hard to reverse** once built or deployed,
2. **Surprising without context** to a future contributor or agent, and
3. **The result of a real trade-off** where credible alternatives were weighed.

> **ADRs vs. Living Invariants:** ADRs are immutable history (_why_ we chose X at time _t_); supersede them with a newer ADR rather than rewriting history. Enforceable current rules (_what_ must hold true today) live in tests, linters, skills, or `AGENTS.md`.

## Index

- [ADR-0001: Better Auth Native D1 Binding over Arctic or Drizzle ORM](./0001-better-auth-native-d1.md)
- [ADR-0002: Composite `(user_id, id)` Primary Keys and Server-Assigned `synced_at` Cursor](./0002-composite-pk-and-server-sync-cursor.md)
- [ADR-0003: Canonical 5-Muscle Spectrum Order and CIEDE2000 + Customizable Color System](./0003-canonical-muscle-spectrum-and-color-system.md)
