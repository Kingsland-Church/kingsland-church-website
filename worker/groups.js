// "Next meeting" dates for /community-centre/groups/, from public Hallmaster bookings.
// A booking counts only if it is confirmed, its hirer has made it public, and its
// name matches one of the groups below. Visitors get the group's next date and
// room, never the booking's own words, so nothing else in Hallmaster can show.
//
// Staff correct the matching in the Groups tab of the rules sheet (RULES_SHEET in
// wrangler.jsonc). /api/groups-check lists what matched and what didn't.
import { ROOMS, loadFeed, londonMinutes, readEvents, roomIds } from './rooms.js';
import { tab, table, yes } from './room-rules.js';

const TAB = 5; // the Groups tab's number (gid) in the sheet
const KEEP_MS = 5 * 60000;
const DAY = 1440;

// data-group on the page -> the name on the page, then other names to look for
export const GROUPS = {
  'the-african-well-woman-project': ['The African Well Woman Project', 'African Well Woman', 'AWWP'],
  'babyballet-colchester-tendring': ['babyballet Colchester & Tendring', 'babyballet', 'baby ballet'],
  'the-big-sing': ['The BIG Sing', 'Big Sing'],
  'boudicca-babes': ['Boudicca Babes'],
  'buskerteers-choir-colchester': ['Buskerteers Choir Colchester', 'Buskerteers'],
  'the-change-project': ['The Change Project', 'Change Project'],
  'colchester-compassionate-friends': ['Colchester Compassionate Friends', 'Compassionate Friends'],
  'colchester-craft-natter': ['Colchester Craft & Natter', 'Craft and Natter'],
  'colchester-hearing-support-group': ['Colchester Hearing Support Group', 'Hearing Support', 'Friendly Ear'],
  'colchester-society-for-the-blind': ['Colchester Society for the Blind', 'Society for the Blind'],
  'colne-probus-group': ['Colne PROBUS Group', 'Probus'],
  'depend-enable': ['Depend-Enable', 'DependEnable'],
  'fitness-with-petra': ['Fitness with Petra', 'Zumba with Petra', 'Pilates with Petra', 'Petra Zumba', 'Petra Pilates'],
  'friday-afternoon-bridge-club': ['Friday Afternoon Bridge Club', 'Bridge Club', 'Friday Bridge'],
  'friday-pilates-kingsland': ['Friday Pilates @ Kingsland', 'Friday Pilates'],
  'gamblers-anonymous-colchester': ['Gamblers Anonymous Colchester', 'Gamblers Anonymous'],
  'the-happy-foot': ['The Happy Foot', 'Happy Foot'],
  'kumon-colchester-stanway': ['Kumon Colchester Stanway', 'Kumon'],
  'line-dance-class': ['Line Dance Class', 'Line Dance', 'Line Dancing'],
  'mark-penfold-counselling': ['Mark Penfold Counselling', 'Mark Penfold'],
  'mini-first-aid-north-essex-havering': ['Mini First Aid North Essex & Havering', 'Mini First Aid'],
  'nct-antenatal-classes': ['NCT Antenatal Classes', 'NCT'],
  'perform': ['Perform'],
  'purplelips': ['PurpleLips', 'Purple Lips'],
  'rising-stars-community': ['Rising Stars Community', 'Rising Stars'],
  'spanish-to-connect-belingual': ['Spanish to Connect (BeLingual)', 'Spanish to Connect', 'BeLingual'],
  'taylors-dance-company': ["Taylor's Dance Company", "Taylor's Dance"],
  'tranquility-artisan-workshops': ['Tranquility Artisan Workshops', 'Tranquility Artisan'],
  'utility-warehouse': ['Utility Warehouse'],
};

/* ---------- Matching ---------- */
// "Taylor’s Dance & Co." -> "taylors dance and co"
const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’‘]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

// A name of one word ("Perform") has to start the booking's name, so an ordinary
// sentence that uses the word doesn't count. Longer names can be anywhere in it.
function fits(title, name) {
  if (!name) return false;
  return name.includes(' ') ? ` ${title} `.includes(` ${name} `) : `${title} `.startsWith(`${name} `);
}

// The group whose name fits best (the longest one), or null. A tie is nobody's.
export function groupFor(title, names) {
  const t = plain(title);
  let best = null, length = 0;
  for (const [id, list] of Object.entries(names)) {
    for (const name of list.map(plain)) {
      if (!fits(t, name) || name.length < length) continue;
      if (name.length === length && best !== id) best = null;
      else { best = id; length = name.length; }
    }
  }
  return best;
}

/* ---------- Reading Hallmaster ---------- */
// Public, confirmed bookings as [start, end, room ids, name], soonest first
export function parsePublic(text) {
  return readEvents(text, (event, s, e) => {
    const name = /\nSUMMARY[^:\r\n]*:(.*)/.exec(event.replace(/\r?\n[ \t]/g, ''))?.[1].replace(/\\n/gi, ' ').replace(/\\(.)/g, '$1').trim();
    // Hallmaster calls the ones we mustn't show "Private Event" and "Provisional Booking"
    if (!name || !/\nSTATUS:CONFIRMED/.test(event) || /^(private event|provisional booking)\b/i.test(name)) return null;
    return [s, e, roomIds(event), name];
  }).filter(Boolean).sort((a, b) => a[0] - b[0]);
}

const ROOM_NAMES = Object.fromEntries(Object.entries(ROOMS).map(([name, id]) => [id, name]));
function where(ids) {
  const names = [...new Set(ids)].map((id) => ROOM_NAMES[id]);
  if (!names.length) return '';
  return `${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`} ${names.length === 1 ? 'Room' : 'Rooms'}`;
}

function when(start, now) {
  const days = Math.floor(start / DAY) - Math.floor(now / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  const d = new Date(start * 60000);
  const part = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(d);
  const year = d.getUTCFullYear() === new Date(now * 60000).getUTCFullYear() ? '' : ` ${d.getUTCFullYear()}`;
  return `${part({ weekday: 'long' })} ${part({ day: 'numeric', month: 'long' })}${year}`;
}

// { group id: { date, room } } for each group with a public booking still to come.
// The booked hours are left out: they include setting up, and the page already
// gives each group's own times.
export function nextMeetings(bookings, names, now) {
  const next = {};
  for (const [s, e, ids, name] of bookings) {
    if (e <= now) continue;
    const id = groupFor(name, names);
    if (!id) continue;
    const day = Math.max(Math.floor(s / DAY), Math.floor(now / DAY));
    if (!next[id]) next[id] = { day, start: s, rooms: [] };
    if (next[id].day === day) next[id].rooms.push(...ids); // two rooms booked separately
  }
  return Object.fromEntries(Object.entries(next).map(([id, n]) => [id, { date: when(n.start, now), room: where(n.rooms) }]));
}

/* ---------- The Groups tab ---------- */
// Filling in "Names to look for" replaces the built-in names, so a wrong match can be undone.
export function readGroups(text) {
  const names = { ...GROUPS };
  const problems = [];
  const seen = new Set();
  for (const r of table(text, { name: 'group', look: 'names', hide: 'hide' })) {
    if (!r.name) continue;
    const id = Object.keys(GROUPS).find((g) => plain(GROUPS[g][0]) === plain(r.name));
    if (!id) { problems.push(`"${r.name}" isn't the name of a group on the page, so the row is ignored.`); continue; }
    if (seen.has(id)) { problems.push(`"${r.name}" is listed twice. Only the first row is used.`); continue; }
    seen.add(id);
    const look = r.look.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (yes(r.hide)) delete names[id];
    else if (look.length) names[id] = look;
    if (r.hide && !yes(r.hide) && !/^(n|no|false)$/i.test(r.hide)) {
      delete names[id];
      problems.push(`"${r.name}": "${r.hide}" under Hide isn't Yes or blank, so the group is hidden to be safe.`);
    }
  }
  return { names, problems };
}

let kept = null;
async function getNames(env, fresh = false) {
  if (!env.RULES_SHEET) return { names: GROUPS, problems: [] };
  if (!fresh && kept && Date.now() - kept.at < KEEP_MS) return kept.groups;
  // If the tab can't be read this throws and no dates show, because a group
  // staff have hidden must not reappear.
  kept = { at: Date.now(), groups: readGroups(await tab(env.RULES_SHEET, TAB)) };
  return kept.groups;
}

/* ---------- Answers ---------- */
export async function handleGroups(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  try {
    const [bookings, { names }] = await Promise.all([loadFeed(parsePublic), getNames(env)]);
    return Response.json(nextMeetings(bookings, names, londonMinutes(new Date())), {
      headers: { 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (err) {
    console.error('Group dates unavailable:', err.message);
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

export function report(bookings, { names, problems }, now) {
  const coming = bookings.filter(([, e]) => e > now);
  const matched = new Map(), others = new Set();
  for (const [, , , name] of coming) {
    const id = groupFor(name, names);
    if (id) matched.set(name, GROUPS[id][0]);
    else others.add(name);
  }
  const next = nextMeetings(bookings, names, now);
  const list = (title, lines) => (lines.length ? `${title}\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\n` : '');
  return (coming.length ? '' : 'Hallmaster has no public, confirmed bookings coming up, so the page shows no dates yet.\n\n')
    + list('Please check these in the Groups tab:', problems)
    + list('Showing on the page now:', Object.entries(next).map(([id, n]) => `${GROUPS[id][0]}: ${[n.date, n.room].filter(Boolean).join(', ')}`))
    + list('Public bookings matched to a group:', [...matched].map(([name, group]) => `"${name}" is ${group}`))
    + list("Public bookings not matched to a group (add the name to the Groups tab if one should be; church events can be left):", [...others].map((n) => `"${n}"`))
    + 'The website can take ten minutes to show a change.\n';
}

// For staff: opens in a browser and says in words what matched
export async function handleGroupsCheck(request, env) {
  let text;
  try {
    const [bookings, groups] = await Promise.all([loadFeed(parsePublic), getNames(env, true)]);
    text = report(bookings, groups, londonMinutes(new Date()));
  } catch (err) {
    text = `No dates are showing, because something can't be read: ${err.message}\n`;
  }
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}
