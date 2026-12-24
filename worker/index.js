// Cloudflare Worker entry. The site itself is static files; only the paths
// listed in "run_worker_first" (wrangler.jsonc) come through here.
import { calendarFile } from './church-calendar-ics.js';
import { handleContact } from './contact.js';
import { handleDevotional } from './devotional.js';
import { handleGroups, handleGroupsCheck } from './groups.js';
import { handleJourney } from './journey.js';
import { handleLive } from './live.js';
import { handleRoomFinder } from './room-finder.js';
import { handleRulesCheck } from './room-rules.js';
import { handleRooms } from './rooms.js';
import { handleSermons } from './sermons.js';

const ROUTES = [
  ['/calendar/', calendarFile],
  ['/api/contact', handleContact],
  ['/api/devotional.json', handleDevotional],
  ['/api/groups-check', handleGroupsCheck],
  ['/api/groups.json', handleGroups],
  ['/api/journey.json', handleJourney],
  ['/api/live.json', handleLive],
  ['/api/room-finder', handleRoomFinder],
  ['/api/room-rules-check', handleRulesCheck],
  ['/api/rooms.json', handleRooms],
  ['/api/sermons.json', handleSermons]
];

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const route = ROUTES.find(([prefix]) => pathname.startsWith(prefix));
    return (route && await route[1](request, env, ctx)) || env.ASSETS.fetch(request);
  }
};
