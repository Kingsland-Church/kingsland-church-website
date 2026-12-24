// The menu for every page, kept in one place. Change it here, then run:
//   node tools/menu/menu.mjs
// tests/menu.test.mjs fails if a page's menu doesn't match this file.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url).pathname;
export const pages = readdirSync(root, { recursive: true })
  .filter(f => f.endsWith('.html') && !/^(tools|node_modules|\.)/.test(f)).sort();

const BOOKINGS = 'https://v2.hallmaster.co.uk/Account/Login';

// Links with a list under them open a drop-down. Each entry: address, name, short description, icon, icon colour
const MENU = [
  { href: '/events/', name: "What's on" },
  { href: '/church/', name: 'Church', id: 'church', list: [
    ['/church/', 'Church overview', "What we're about", '✝', '#EEF0FF'],
    ['/church/leadership/', 'Leadership &amp; Hubs', 'Our team and 9 hubs', '👥', '#EEF0FF'],
    ['/church/our-story/', 'Our story', '140 years in Colchester', '📖', '#FFF6ED'],
    ['/church/alpha/', 'Alpha', "Explore life's big questions", '?', '#EEF0FF'],
    ['/church/discipleship-groups/', 'Discipleship groups', 'Midweek small groups', '♥', '#EDFFF6'],
    ['/church/services/', 'Watch &amp; Listen', 'Sermons &amp; live services', '▶', '#F5EDFF'],
    ['/church/devotionals/', 'Weekly devotionals', 'Daily readings from Sunday', '☀', '#FFF6ED'],
    ['/church/life-events/', 'Life events', 'Weddings, funerals, baptisms', '❀', '#FFF0FD'],
  ] },
  { href: '/church/children-and-youth/', name: 'Children &amp; youth' },
  { href: '/community-centre/', name: 'Community Centre', id: 'centre', list: [
    ['/community-centre/', 'Community Centre', 'Everything we offer', '🏠', '#F5EDFF'],
    ['/community-centre/groups/', 'Community groups', 'Groups that meet at Kingsland', '✦', '#FFF0FD'],
    ['/community-centre/cafe/', 'The Café', 'Open Mon – Sat', '☕', '#FFF6ED'],
  ] },
  { href: '/room-hire/', name: 'Room hire', id: 'rooms', list: [
    ['/room-hire/', 'Rooms and prices', 'Our 14 rooms and live dates', '🏠', '#F5EDFF'],
    ['/room-hire/parties/', 'Parties', 'Birthdays and family events', '✦', '#FFF0FD'],
    ['/room-hire/meetings-and-training/', 'Meetings &amp; training', 'Space for your team', '👥', '#EEF0FF'],
    [BOOKINGS, 'Manage bookings', 'Sign in if you hire a room', '📋', '#EDFFF6'],
  ] },
  { href: '/helpful-services/', name: 'Get help' },
  { href: '/contact/', name: 'Contact' },
];

const arrow = '<svg viewBox="0 0 10 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 1l4 4 4-4"/></svg>';
const rel = href => href.startsWith('http') ? ' rel="noopener"' : '';

// The menu item a page belongs to: the longest address that starts the page's own
function section(url) {
  const fits = [...MENU, { href: '/giving/' }].filter(m => url.startsWith(m.href));
  return fits.sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

const here = (href, url) => href === url ? ' aria-current="page"' : '';

export function wideMenu(url) {
  const at = section(url);
  return MENU.map(m => {
    const on = m.href === at ? ' active' : '';
    if (!m.list) return `<a href="${m.href}"${on && ' class="active"'}${here(m.href, url)}>${m.name}</a>`;
    return `<div class="has-drop">
          <a href="${m.href}" class="drop-trigger${on}" aria-expanded="false">${m.name} ${arrow}</a>
          <div class="dropdown">
${m.list.map(([href, name, small, icon, colour]) => `            <a href="${href}"${rel(href)}${here(href, url)}>
              <span class="drop-icon" style="background:${colour};" aria-hidden="true">${icon}</span>
              <span class="drop-label">${name}<small>${small}</small></span>
            </a>`).join('\n')}
          </div>
        </div>`;
  }).map(s => '        ' + s).join('\n');
}

export function phoneMenu(url) {
  const items = [...MENU.slice(0, -1), { href: '/giving/', name: 'Give' }, MENU.at(-1)];
  return `<dialog class="menu" id="mnav" aria-label="Menu">
    <div class="menu-top">
      <a class="logo" href="/" aria-label="Kingsland Church — home"><img src="/assets/img/kingsland-logo.png" alt="Kingsland Church" width="90" height="60"></a>
      <button class="menu-close" type="button" id="menu-close">Close <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12"/></svg></button>
    </div>
    <div class="menu-visit">
      <p class="menu-times">Sundays 9:15am, 11am, 6:30pm</p>
      <p>Wednesdays at 1pm</p>
      <a class="btn btn-primary" href="/im-new/">Plan your visit</a>
    </div>
    <nav aria-label="Phone menu">
${items.map(m => m.list ? `      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu-${m.id}">${m.name} ${arrow}</button>
      <div class="menu-sub" id="menu-${m.id}" hidden>
${m.list.map(([href, name]) => `        <a href="${href}"${rel(href)}${here(href, url)}>${name}</a>`).join('\n')}
      </div>` : `      <a href="${m.href}"${here(m.href, url)}>${m.name}</a>`).join('\n')}
    </nav>
    <div class="menu-quick">
      <a class="btn btn-outline" href="tel:01206508948">Call us</a>
      <a class="btn btn-outline" href="/contact/#find-us">Directions</a>
    </div>
  </dialog>`;
}

export function apply(html, file) {
  const url = '/' + file.replace(/index\.html$/, '');
  const swap = (re, text) => {
    if (html.match(new RegExp(re, 'g'))?.length !== 1) throw new Error(`${file}: expected one match for ${re}`);
    html = html.replace(re, () => text);
  };
  swap(/<nav class="main"[^>]*>[\s\S]*?<\/nav>/, `<nav class="main" aria-label="Primary navigation">\n${wideMenu(url)}\n      </nav>`);
  swap(/<a class="give[^>]*>[^<]*<\/a>/, `<a class="give${url === '/giving/' ? ' active' : ''}" href="/giving/"${here('/giving/', url)}>Give</a>`);
  swap(/<nav class="mobile-nav"[\s\S]*?<\/nav>|<dialog class="menu"[\s\S]*?<\/dialog>/, phoneMenu(url));
  return html;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  for (const page of pages) writeFileSync(root + page, apply(readFileSync(root + page, 'utf8'), page));
  console.log(`Menu written to ${pages.length} pages`);
}
