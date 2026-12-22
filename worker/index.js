// Small server-side helper for the website. Static pages are served directly;
// only the paths listed here (and in wrangler.jsonc "run_worker_first") run code.
import { handleRooms } from './rooms.js';

const ROUTES = {
  '/api/rooms.json': handleRooms,
};

export default {
  async fetch(request, env, ctx) {
    const handler = ROUTES[new URL(request.url).pathname];
    if (handler) return handler(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
};
