/* Kingsland Church — contact.js
   The contact form on /contact/. Topics live in contact-topics.js. */
import { TOPICS } from './contact-topics.js';

const OFFICE = 'connect@kingsland.org.uk';
const form = document.getElementById('contact-form');
const status = document.getElementById('contact-status');
const topics = document.getElementById('contact-topics');
const hint = document.getElementById('contact-hint');
const send = form.querySelector('[type=submit]');

TOPICS.forEach(t => {
  const label = document.createElement('label');
  const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'topic', value: t.id, required: true });
  const text = document.createElement('span');
  text.textContent = t.name;
  label.append(input, text);
  topics.append(label);
});

const chosen = () => TOPICS.find(t => t.id === new FormData(form).get('topic'));
function choose() {
  const t = chosen();
  hint.textContent = t ? t.hint : TOPICS.at(-1).hint;
}
const asked = new URLSearchParams(location.search).get('about');
const start = TOPICS.find(t => t.id === asked);
if (start) form.querySelector(`input[value="${start.id}"]`).checked = true;
choose();
// What someone entered in the room finder, so they don't have to type it again
if (start?.id === 'room') {
  try {
    form.elements.message.value ||= sessionStorage.getItem('room-enquiry') || '';
    sessionStorage.removeItem('room-enquiry');
  } catch (err) { /* storage is switched off: start with an empty message */ }
}
topics.addEventListener('change', choose);
form.hidden = false;

/* Say what's missing in words, next to the field */
const CHECKS = {
  topic: () => (chosen() ? '' : 'Please choose what it\'s about.'),
  name: v => (v ? '' : 'Please tell us your name.'),
  reply: v => (/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(v) || (/^[+()\d\s-]+$/.test(v) && v.replace(/\D/g, '').length >= 10) ? '' : 'Please give an email address or a full phone number, so we can reply.'),
  message: v => (v ? '' : 'Please write a short message.')
};
function problem(name) {
  const text = CHECKS[name](String(new FormData(form).get(name) || '').trim());
  const note = document.getElementById(name + '-problem');
  note.textContent = text;
  note.hidden = !text;
  if (name !== 'topic') form.elements[name].setAttribute('aria-invalid', String(!!text));
  return !!text;
}
/* Clears while typing, so nothing moves just as someone presses Send */
form.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid') === 'true') problem(e.target.name); });
topics.addEventListener('change', () => problem('topic'));

function say(kind, text, link) {
  status.className = 'contact-status ' + kind;
  status.replaceChildren(text);
  if (link) status.append(' ', Object.assign(document.createElement('a'), link));
  status.hidden = false;
  status.focus();
}
/* The same message, ready to send from the visitor's own email */
function asEmail(data) {
  const body = `${data.message}\n\n${data.name}\n${data.reply}`;
  return `mailto:${OFFICE}?subject=${encodeURIComponent('Website: ' + chosen().name)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const wrong = Object.keys(CHECKS).filter(problem);
  if (wrong.length) {
    (wrong[0] === 'topic' ? topics.querySelector('input') : form.elements[wrong[0]]).focus();
    return;
  }
  const data = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
  send.disabled = true;
  send.textContent = 'Sending…';
  try {
    const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(20000) });
    if (r.ok) {
      form.hidden = true;
      say('good', 'Thank you, ' + data.name + '. Your message has gone to our church office. We\'ll reply to ' + data.reply + '.');
      return;
    }
    if (r.status === 429) say('bad', 'That\'s a few messages in a short time. Please wait a minute and try again, or call 01206 508948.');
    else say('bad', 'We couldn\'t send that from here. Your message is still below.', { href: asEmail(data), textContent: 'Send it from your own email instead', className: 'btn btn-primary' });
  } catch (err) {
    say('bad', 'We couldn\'t send that. Please check your connection and try again. Your message is still below.', { href: asEmail(data), textContent: 'Or send it from your own email', className: 'btn btn-primary' });
  }
  send.disabled = false;
  send.textContent = 'Send message';
});
