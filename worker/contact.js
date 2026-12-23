// Sends the contact form (/contact/) to the church by email, through
// Cloudflare Email Service (the EMAIL binding in wrangler.jsonc).
// Nothing is stored or logged. If sending isn't set up yet, this answers "off"
// and the page offers a ready-written email instead.
import { TOPICS } from '../assets/js/contact-topics.js';
import { tooMany } from './limit.js';

const OFFICE = 'connect@kingsland.org.uk';
const FROM = { email: 'website@kingsland.org.uk', name: 'Kingsland website' };
// Who gets each topic. Anyone added here must also be a verified address in
// Cloudflare > Email Service, or sending to them is refused.
const SEND_TO = {}; // e.g. { room: 'bookings@kingsland.org.uk' }

const NOT_READY = /^E_(SENDER|EMAIL_SENDING|RECIPIENT)/; // setting up isn't finished
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const LIMITS = { name: 100, reply: 150, message: 5000 };

const answer = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
});
const line = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim() : '');

export function readForm(data) {
  const topic = TOPICS.find(t => t.id === data?.topic);
  const form = { name: line(data?.name), reply: line(data?.reply), message: typeof data?.message === 'string' ? data.message.trim() : '' };
  const phone = /^[+()\d\s-]+$/.test(form.reply) && form.reply.replace(/\D/g, '').length >= 10;
  const fits = Object.entries(LIMITS).every(([k, max]) => form[k] && form[k].length <= max);
  return topic && fits && (phone || EMAIL.test(form.reply)) ? { ...form, topic, phone } : null;
}

export async function handleContact(request, env) {
  if (request.method !== 'POST') return answer({ error: 'method' }, 405, { Allow: 'POST' });
  if (request.headers.get('Origin') !== new URL(request.url).origin) return answer({ error: 'origin' }, 403);
  if (await tooMany(env.CONTACT_LIMIT, request)) return answer({ error: 'busy' }, 429, { 'Retry-After': '60' });

  const data = await request.json().catch(() => null);
  if (data?.website) return answer({ sent: true }); // a hidden box only spam robots fill in
  const form = readForm(data);
  if (!form) return answer({ error: 'request' }, 400);
  if (!env.EMAIL) return answer({ error: 'off' }, 503);

  try {
    await env.EMAIL.send({
      to: SEND_TO[form.topic.id] || OFFICE, from: FROM,
      ...(!form.phone && { replyTo: form.reply }),
      subject: `Website: ${form.topic.name} (${form.name.slice(0, 60)})`,
      text: `${form.message}\n\n---\nFrom: ${form.name}\n${form.phone ? 'Phone' : 'Email'}: ${form.reply}\nAbout: ${form.topic.name}\nSent from the contact form on the website.${form.phone ? ' They left a phone number, so please call rather than reply.' : ''}`
    });
    return answer({ sent: true });
  } catch (err) {
    console.error('Contact form could not send:', err.code || err.name); // never the message itself
    return NOT_READY.test(err.code || '') ? answer({ error: 'off' }, 503) : answer({ error: 'unavailable' }, 502);
  }
}
