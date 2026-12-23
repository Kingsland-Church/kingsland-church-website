import test from 'node:test';
import assert from 'node:assert/strict';
import { handleContact, readForm } from './contact.js';

const good = { topic: 'room', name: 'Sam', reply: 'sam@example.com', message: 'Is Daniel free?' };
const post = (body, origin = 'https://site.test') => new Request('https://site.test/api/contact', { method: 'POST', headers: { Origin: origin }, body: JSON.stringify(body) });
const inbox = () => { const sent = []; return { sent, env: { EMAIL: { send: async m => { sent.push(m); return { messageId: '1' }; } } } }; };

test('sends to the church with the topic in the subject', async () => {
  const { sent, env } = inbox();
  assert.equal((await handleContact(post(good), env)).status, 200);
  assert.equal(sent[0].to, 'connect@kingsland.org.uk');
  assert.equal(sent[0].replyTo, 'sam@example.com');
  assert.equal(sent[0].subject, 'Website: Hiring a room (Sam)');
  assert.match(sent[0].text, /Is Daniel free\?/);
});
test('a phone number is never used as a reply address', async () => {
  const { sent, env } = inbox();
  await handleContact(post({ ...good, reply: '01206 508948' }), env);
  assert.equal('replyTo' in sent[0], false);
});
test('keeps line breaks out of the subject and headers', async () => {
  const { sent, env } = inbox();
  await handleContact(post({ ...good, name: 'Sam\r\nBcc: x@example.com' }), env);
  assert.doesNotMatch(sent[0].subject, /[\r\n]/);
  assert.equal(readForm({ ...good, reply: 'a@example.com\nBcc:b@example.com' }), null);
  assert.equal(readForm({ ...good, reply: 'a@example.com,b@example.com' }), null);
});
test('refuses bad requests, robots and floods without sending', async t => {
  t.mock.method(console, 'error', () => {});
  const { sent, env } = inbox();
  const status = async (req, e = env) => (await handleContact(req, e)).status;
  assert.equal(await status(post(good, 'https://elsewhere.test')), 403);
  assert.equal(await status(new Request('https://site.test/api/contact')), 405);
  for (const bad of [{ topic: 'x' }, { name: '' }, { reply: '12' }, { message: ' ' }, { message: 'a'.repeat(5001) }, { message: 5 }]) assert.equal(await status(post({ ...good, ...bad })), 400);
  assert.equal(await status(post(null)), 400);
  assert.equal(await status(post({ ...good, website: 'spam' })), 200);
  assert.equal(await status(post(good), { ...env, CONTACT_LIMIT: { limit: async () => ({ success: false }) } }), 429);
  assert.equal(sent.length, 0);
});
test('says "off" until sending is set up, so the page offers an email instead', async t => {
  t.mock.method(console, 'error', () => {});
  const fail = code => ({ EMAIL: { send: async () => { throw Object.assign(new Error('no'), { code }); } } });
  assert.equal((await handleContact(post(good), {})).status, 503);
  assert.equal((await handleContact(post(good), fail('E_SENDER_DOMAIN_NOT_AVAILABLE'))).status, 503);
  assert.equal((await handleContact(post(good), fail('E_DELIVERY_FAILED'))).status, 502);
});
