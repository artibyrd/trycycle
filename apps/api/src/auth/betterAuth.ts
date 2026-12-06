import { betterAuth, type BetterAuthOptions } from 'better-auth';
import type { Env } from '../types';

export type WaitUntilFn = (promise: Promise<unknown>) => void;

export const MIN_AUTH_SECRET_LENGTH = 32;
const BETTER_AUTH_DEFAULT_SECRET = 'better-auth-secret-12345678901234567890';

export class AuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigurationError';
  }
}

export function isDevAuthBypassEnabled(env: Env): boolean {
  return env.ENVIRONMENT === 'local' && env.DEV_AUTH_BYPASS === 'true';
}

export function requireBetterAuthSecret(env: Env): string {
  const secret = env.BETTER_AUTH_SECRET;
  if (typeof secret !== 'string' || secret.trim().length < MIN_AUTH_SECRET_LENGTH) {
    throw new AuthConfigurationError(
      `BETTER_AUTH_SECRET must be configured with at least ${MIN_AUTH_SECRET_LENGTH} characters`,
    );
  }
  if (secret === BETTER_AUTH_DEFAULT_SECRET) {
    throw new AuthConfigurationError('BETTER_AUTH_SECRET must not use the default fallback secret');
  }
  return secret;
}

export function createAuth(env: Env, waitUntil?: WaitUntilFn) {
  const secret = requireBetterAuthSecret(env);
  const socialProviders: NonNullable<BetterAuthOptions['socialProviders']> = {};

  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    socialProviders.google = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    };
  }

  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
    socialProviders.github = {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
    };
  }

  const options: BetterAuthOptions = {
    database: env.DB as unknown as BetterAuthOptions['database'],
    secret,
    ...(env.APP_BASE_URL ? { baseURL: env.APP_BASE_URL } : {}),
    ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),
    advanced: {
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip'],
      },
      ...(waitUntil
        ? {
            backgroundTasks: {
              handler: (promise: Promise<unknown>) => {
                waitUntil(
                  promise.catch((err: unknown) => {
                    console.warn('[auth] Background task failed:', err);
                  }),
                );
              },
            },
          }
        : {}),
    },
  };

  return betterAuth(options);
}
