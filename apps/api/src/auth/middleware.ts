import type { Context, MiddlewareHandler } from 'hono';
import {
  AuthConfigurationError,
  createAuth,
  isDevAuthBypassEnabled,
  type WaitUntilFn,
} from './betterAuth';
import type { AppVariables, Env, SessionResolver, SessionUser } from '../types';

export { isDevAuthBypassEnabled };

export const DEV_LOCAL_USER: SessionUser = {
  id: 'dev-local-user',
  email: 'dev@trycycle.local',
  name: 'Local Developer',
};

export function getWaitUntil(c: Context): WaitUntilFn | undefined {
  try {
    const executionCtx = c.executionCtx;
    return executionCtx.waitUntil.bind(executionCtx);
  } catch {
    return undefined;
  }
}

async function ensureDevLocalUser(db: Env['DB']): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO "user" ("id", "name", "email", "emailVerified", "image", "createdAt", "updatedAt")
       VALUES (?1, ?2, ?3, 1, NULL, ?4, ?5)`,
    )
    .bind(DEV_LOCAL_USER.id, DEV_LOCAL_USER.name, DEV_LOCAL_USER.email, now, now)
    .run();
}

export function requireSessionUser(
  sessionResolver?: SessionResolver,
): MiddlewareHandler<{ Bindings: Env; Variables: AppVariables }> {
  return async (c, next) => {
    if (isDevAuthBypassEnabled(c.env)) {
      await ensureDevLocalUser(c.env.DB);
      c.set('sessionUser', DEV_LOCAL_USER);
      c.set('authMode', 'dev-bypass');
      await next();
      return;
    }

    let user: SessionUser | null = null;

    if (sessionResolver) {
      user = await sessionResolver(c.req.raw, c.env);
    } else {
      let auth;
      try {
        auth = createAuth(c.env, getWaitUntil(c));
      } catch (err) {
        if (err instanceof AuthConfigurationError) {
          return c.json({ error: 'Authentication service misconfigured' }, 500);
        }
        throw err;
      }

      try {
        const session = await auth.api.getSession({
          headers: c.req.raw.headers,
        });
        if (session?.user) {
          user = {
            id: session.user.id,
            email: session.user.email,
            name: session.user.name,
          };
        }
      } catch {
        // Fail closed on invalid/unreadable session state
        user = null;
      }
    }

    if (!user || !user.id) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    c.set('sessionUser', user);
    c.set('authMode', 'session');
    await next();
  };
}
