import { Hono } from 'hono';
import { AuthConfigurationError, createAuth } from './auth/betterAuth';
import { getWaitUntil, requireSessionUser } from './auth/middleware';
import { createSyncRoutes } from './routes/sync';
import type { AppVariables, CreateAppOptions, Env } from './types';

export function createApp(options: CreateAppOptions = {}) {
  const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      service: 'trycycle-api',
      environment: c.env.ENVIRONMENT ?? 'unknown',
    });
  });

  app.all('/api/auth/*', (c) => {
    try {
      const auth = createAuth(c.env, getWaitUntil(c));
      return auth.handler(c.req.raw);
    } catch (err) {
      if (err instanceof AuthConfigurationError) {
        return c.json({ error: 'Authentication service misconfigured' }, 500);
      }
      throw err;
    }
  });

  const authMiddleware = requireSessionUser(options.sessionResolver);

  app.get('/api/me', authMiddleware, (c) => {
    return c.json({
      user: c.get('sessionUser'),
      authMode: c.get('authMode'),
    });
  });

  app.use('/api/sync', authMiddleware);
  app.use('/api/sync/*', authMiddleware);
  app.route('/api/sync', createSyncRoutes(options.now));

  return app;
}
