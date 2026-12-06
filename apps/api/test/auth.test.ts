import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/types';
import { createMigratedTestDb, type SqliteD1Database } from './d1Adapter';

const BETTER_AUTH_DEFAULT_SECRET = 'better-auth-secret-12345678901234567890';
const TEST_AUTH_SECRET = 'test-secret-at-least-32-characters-long-1234';

async function signBetterAuthSessionCookie(token: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(token));
  const base64Signature = btoa(String.fromCharCode(...new Uint8Array(signature)));
  return `better-auth.session_token=${encodeURIComponent(`${token}.${base64Signature}`)}`;
}

async function seedD1UserAndSession(
  db: Env['DB'],
  opts: {
    userId: string;
    email: string;
    name: string;
    sessionId: string;
    token: string;
    expiresAt: string;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "image", "createdAt", "updatedAt")
       VALUES (?1, ?2, ?3, 1, NULL, ?4, ?5)`,
    )
    .bind(opts.userId, opts.name, opts.email, now, now)
    .run();

  await db
    .prepare(
      `INSERT INTO "session" ("id", "expiresAt", "token", "createdAt", "updatedAt", "ipAddress", "userAgent", "userId")
       VALUES (?1, ?2, ?3, ?4, ?5, '127.0.0.1', 'vitest', ?6)`,
    )
    .bind(opts.sessionId, opts.expiresAt, opts.token, now, now, opts.userId)
    .run();
}

describe('apps/api auth & fail-closed guardrails', () => {
  const openDbs: SqliteD1Database[] = [];

  function makeEnv(overrides: Partial<Env> = {}): Env {
    const db = createMigratedTestDb();
    openDbs.push(db);
    return {
      DB: db,
      ENVIRONMENT: 'local',
      DEV_AUTH_BYPASS: 'false',
      BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
      APP_BASE_URL: 'http://localhost:8787',
      ...overrides,
    };
  }

  afterEach(() => {
    while (openDbs.length > 0) {
      openDbs.pop()?.sqlite.close();
    }
  });

  it('serves GET /api/health without authentication', async () => {
    const env = makeEnv({ ENVIRONMENT: 'production' });
    const app = createApp();

    const res = await app.fetch(new Request('http://localhost/api/health'), env);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      ok: true,
      service: 'trycycle-api',
      environment: 'production',
    });
  });

  it('fails closed with 401 on /api/me and /api/sync when unauthenticated', async () => {
    const env = makeEnv({ ENVIRONMENT: 'local', DEV_AUTH_BYPASS: 'false' });
    const app = createApp();

    const meRes = await app.fetch(new Request('http://localhost/api/me'), env);
    expect(meRes.status).toBe(401);

    const pullRes = await app.fetch(new Request('http://localhost/api/sync'), env);
    expect(pullRes.status).toBe(401);

    const pushRes = await app.fetch(
      new Request('http://localhost/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projects: [] }),
      }),
      env,
    );
    expect(pushRes.status).toBe(401);
  });

  it('rejects DEV_AUTH_BYPASS=true when ENVIRONMENT is not local', async () => {
    for (const environment of ['production', 'preview', 'staging', '']) {
      const env = makeEnv({
        ENVIRONMENT: environment,
        DEV_AUTH_BYPASS: 'true',
      });
      const app = createApp();

      const meRes = await app.fetch(new Request('http://localhost/api/me'), env);
      expect(meRes.status).toBe(401);

      const syncRes = await app.fetch(new Request('http://localhost/api/sync'), env);
      expect(syncRes.status).toBe(401);
    }
  });

  it('allows double-gated DEV_AUTH_BYPASS only when ENVIRONMENT === local and seeds dev-local-user', async () => {
    const env = makeEnv({
      ENVIRONMENT: 'local',
      DEV_AUTH_BYPASS: 'true',
    });
    const app = createApp();

    const meRes = await app.fetch(new Request('http://localhost/api/me'), env);
    expect(meRes.status).toBe(200);
    await expect(meRes.json()).resolves.toEqual({
      user: {
        id: 'dev-local-user',
        email: 'dev@trycycle.local',
        name: 'Local Developer',
      },
      authMode: 'dev-bypass',
    });

    const seededRow = await env.DB.prepare(
      'SELECT "id", "email", "name" FROM "user" WHERE "id" = ?1',
    )
      .bind('dev-local-user')
      .first<{ id: string; email: string; name: string }>();

    expect(seededRow).toEqual({
      id: 'dev-local-user',
      email: 'dev@trycycle.local',
      name: 'Local Developer',
    });
  });

  it('fails closed when BETTER_AUTH_SECRET is missing or short and rejects DEFAULT_SECRET-signed cookies', async () => {
    const defaultSignedCookie = await signBetterAuthSessionCookie(
      'forged-default-secret-token',
      BETTER_AUTH_DEFAULT_SECRET,
    );

    for (const badSecret of [undefined, '', 'too-short', BETTER_AUTH_DEFAULT_SECRET]) {
      const env = makeEnv({
        ENVIRONMENT: 'production',
        DEV_AUTH_BYPASS: 'false',
        BETTER_AUTH_SECRET: badSecret,
      });
      await seedD1UserAndSession(env.DB, {
        userId: 'user-prod',
        email: 'prod@example.com',
        name: 'Prod User',
        sessionId: 'sess-prod',
        token: 'forged-default-secret-token',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });
      const app = createApp();

      const meRes = await app.fetch(
        new Request('http://localhost/api/me', {
          headers: { cookie: defaultSignedCookie },
        }),
        env,
      );
      expect(meRes.status).toBe(500);

      const authRes = await app.fetch(
        new Request('http://localhost/api/auth/get-session', {
          headers: { cookie: defaultSignedCookie },
        }),
        env,
      );
      expect(authRes.status).toBe(500);
    }

    // With a valid non-default secret, cookies signed with DEFAULT_SECRET are still rejected with 401
    const prodEnv = makeEnv({
      ENVIRONMENT: 'production',
      DEV_AUTH_BYPASS: 'false',
      BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
    });
    await seedD1UserAndSession(prodEnv.DB, {
      userId: 'user-prod',
      email: 'prod@example.com',
      name: 'Prod User',
      sessionId: 'sess-prod',
      token: 'forged-default-secret-token',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const app = createApp();
    const rejectedRes = await app.fetch(
      new Request('http://localhost/api/me', {
        headers: { cookie: defaultSignedCookie },
      }),
      prodEnv,
    );
    expect(rejectedRes.status).toBe(401);
  });

  it('authenticates active Better Auth D1 sessions via requireSessionUser and rejects expired sessions', async () => {
    const env = makeEnv({
      ENVIRONMENT: 'production',
      DEV_AUTH_BYPASS: 'false',
      BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
    });
    const app = createApp();

    const activeToken = 'active-session-token-12345';
    await seedD1UserAndSession(env.DB, {
      userId: 'user-real-1',
      email: 'real@example.com',
      name: 'Real User',
      sessionId: 'sess-active-1',
      token: activeToken,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    const activeCookie = await signBetterAuthSessionCookie(activeToken, TEST_AUTH_SECRET);

    const okRes = await app.fetch(
      new Request('http://localhost/api/me', {
        headers: { cookie: activeCookie },
      }),
      env,
    );
    expect(okRes.status).toBe(200);
    await expect(okRes.json()).resolves.toEqual({
      user: {
        id: 'user-real-1',
        email: 'real@example.com',
        name: 'Real User',
      },
      authMode: 'session',
    });

    // Expired session row in D1 must fail closed with 401 even with a valid signature
    const expiredToken = 'expired-session-token-12345';
    await env.DB.prepare(
      `INSERT INTO "session" ("id", "expiresAt", "token", "createdAt", "updatedAt", "ipAddress", "userAgent", "userId")
       VALUES (?1, ?2, ?3, ?4, ?5, '127.0.0.1', 'vitest', ?6)`,
    )
      .bind(
        'sess-expired-1',
        new Date(Date.now() - 60_000).toISOString(),
        expiredToken,
        new Date().toISOString(),
        new Date().toISOString(),
        'user-real-1',
      )
      .run();
    const expiredCookie = await signBetterAuthSessionCookie(expiredToken, TEST_AUTH_SECRET);

    const expiredRes = await app.fetch(
      new Request('http://localhost/api/me', {
        headers: { cookie: expiredCookie },
      }),
      env,
    );
    expect(expiredRes.status).toBe(401);
  });

  it('resolves session user via injected sessionResolver with authMode=session', async () => {
    const env = makeEnv({ ENVIRONMENT: 'production', DEV_AUTH_BYPASS: 'false' });
    const app = createApp({
      sessionResolver: async (request) => {
        if (request.headers.get('x-test-user') === 'alice') {
          return { id: 'user-alice', email: 'alice@example.com', name: 'Alice' };
        }
        return null;
      },
    });

    const unauthRes = await app.fetch(new Request('http://localhost/api/me'), env);
    expect(unauthRes.status).toBe(401);

    const authRes = await app.fetch(
      new Request('http://localhost/api/me', {
        headers: { 'x-test-user': 'alice' },
      }),
      env,
    );
    expect(authRes.status).toBe(200);
    await expect(authRes.json()).resolves.toEqual({
      user: { id: 'user-alice', email: 'alice@example.com', name: 'Alice' },
      authMode: 'session',
    });
  });

  it('delegates /api/auth/* to Better Auth with the D1 database binding', async () => {
    const env = makeEnv({ ENVIRONMENT: 'local', DEV_AUTH_BYPASS: 'false' });
    const app = createApp();

    const res = await app.fetch(new Request('http://localhost/api/auth/get-session'), env);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toBeNull();

    // Forged/invalid session cookie hits Better Auth getSession against D1 and fails closed with 401
    const forgedRes = await app.fetch(
      new Request('http://localhost/api/me', {
        headers: { cookie: 'better-auth.session_token=forged-invalid-token' },
      }),
      env,
    );
    expect(forgedRes.status).toBe(401);
  });
});
