import type { ExportedHandler, Response as WorkerResponse } from '@cloudflare/workers-types';
import { createApp } from './app';
import type { Env } from './types';

export { createApp };
export type { AuthMode, CreateAppOptions, Env, SessionResolver, SessionUser } from './types';

const app = createApp();

const worker: ExportedHandler<Env> = {
  fetch(request, env, ctx) {
    return app.fetch(request as unknown as Request, env, ctx) as unknown as
      WorkerResponse | Promise<WorkerResponse>;
  },
};

export default worker;
