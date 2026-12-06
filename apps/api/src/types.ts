import type { D1Database } from '@cloudflare/workers-types';

export interface Env {
  DB: D1Database;
  ENVIRONMENT: string;
  DEV_AUTH_BYPASS?: string;
  BETTER_AUTH_SECRET?: string;
  APP_BASE_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

export type AuthMode = 'session' | 'dev-bypass';

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export interface AppVariables {
  sessionUser: SessionUser;
  authMode: AuthMode;
}

export type SessionResolver = (request: Request, env: Env) => Promise<SessionUser | null>;

export interface CreateAppOptions {
  /**
   * Optional session resolver seam used in hermetic tests to supply authenticated users
   * without mocking Better Auth internals or hitting external OAuth providers.
   */
  sessionResolver?: SessionResolver;
  /**
   * Deterministic clock injection for serverTime responses.
   */
  now?: () => Date;
}
