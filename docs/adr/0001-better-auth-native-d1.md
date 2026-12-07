# ADR-0001: Better Auth Native D1 Binding over Arctic or Drizzle ORM

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Trycycle v2 runs on Cloudflare Workers + Cloudflare D1 and is designed multi-user-ready from day 1 so it can be shared publicly without a schema or auth rewrite. We needed self-contained OAuth (Google / GitHub) + HTTP-only session cookies with zero third-party auth SaaS lock-in and a safe local offline development bypass.

## Decision

Use **Better Auth** (`better-auth`) initialized per-request with Cloudflare's native D1 binding (`database: env.DB`), `cf-connecting-ip` IP extraction, `executionCtx.waitUntil` background task plumbing, and plain parameterized D1 SQL for domain sync—wrapped behind a thin `requireSessionUser` Hono middleware with a double-gated local bypass (`ENVIRONMENT === 'local' && DEV_AUTH_BYPASS === 'true'`) and a fail-closed `BETTER_AUTH_SECRET` length/default check (`>= 32` chars).

## Alternatives Considered

- **`pilcrowonpaper/arctic` + custom D1 sessions:** Officially deprecated and archived by its author in 2026; adopting it would mean building on an unmaintained package and hand-rolling session lifecycle, account linking, and CSRF protections.
- **DIY Web Crypto OAuth + custom D1 sessions:** Lowest bundle footprint, but shifts OAuth PKCE state cookies, verified-email account linking, session rotation, and future passkey/magic-link expansion onto hand-maintained security code.
- **Better Auth + Drizzle ORM adapter:** Adds ORM runtime and migration tooling overhead unnecessary for Trycycle's 5 straightforward sync tables.

## Consequences

- Complete OAuth + session lifecycle out of the box, with easy future opt-in for passkeys or magic links.
- Social OAuth avoids heavy password hashing (scrypt/argon2) CPU spikes on the Workers Free tier.
- Worker code must always instantiate `createAuth(env, waitUntil)` inside request scope (never at module top-level) and never fall back to a default secret.
