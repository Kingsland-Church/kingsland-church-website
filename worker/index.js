// Cloudflare Worker entry. The site itself is static files; only the paths
// listed in "run_worker_first" (wrangler.jsonc) come through here.
import { calendarFile } from './church-calendar-ics.js';
import { handleJourney } from './journey.js';
import { handleLive } from './live.js';
import { handleRooms } from './rooms.js';

const ROUTES = [
  ['/calendar/', calendarFile],
  ['/api/journey.json', handleJourney],
  ['/api/live.json', handleLive],
  ['/api/rooms.json', handleRooms]
];

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const route = ROUTES.find(([prefix]) => pathname.startsWith(prefix));
    return (route && await route[1](request, env, ctx)) || env.ASSETS.fetch(request);
  }
};
