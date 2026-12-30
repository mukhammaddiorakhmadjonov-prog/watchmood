/* Киногид: разбор просьбы, пределы, показывает только настоящее и ещё не виденное */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { start, sign, sent, asked, TOKEN } from './mock.mjs';
import { rules, tidy } from '../server/guide.js';
let r = rules('что-то как «Интерстеллар», но легче'); assert.equal(r.like, 'Интерстеллар'); assert.deepEqual(r.mood, { light: 1, complex: -1 });
r = rules('корейский триллер 90-х'); assert.equal(r.country, 'KR'); assert.deepEqual([r.from, r.to, r.genres], [1990, 1999, ['thriller']]);
for (const [q, a, b] of [['триллер после 2015 года', 2015, null], ['драма до 2000 года', null, 1999], ['комедия с 2010', 2010, null], ['комедия 2015 года', 2015, 2015], ['2015 yildan keyin komediya', 2015, null], ['movies before 1990', null, 1989]]) { const x = rules(q); assert.deepEqual([x.from, x.to], [a, b], q); }
assert.equal(rules('leave it behind, a drama').country, '');
assert.equal(rules('привет').ok, false); assert.equal(rules('посоветуй сериал').type, 'tv'); assert.equal(rules('что-то как Матрица').like, 'Матрица');
assert.deepEqual(tidy({ genres: ['comedy', 'DROP'], mood: { light: 5, evil: 1 }, from: 'x', country: 'korea', max: 9999 }), { ok: true, type: 'any', like: '', person: '', genres: ['comedy'], without: [], mood: { light: 1 }, from: null, to: null, country: '', max: null });
const S = start(8713, 'http://localhost:8713'), U = { id: 1, first_name: 'А' }, hook = createHmac('sha256', TOKEN).update('webhook').digest('hex');
const bot = up => S.call('/bot', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': hook }, body: JSON.stringify(up) }), msg = (text, o = {}) => bot({ message: { chat: { id: 1, type: 'private' }, from: U, text, ...o } });
const last = () => sent.filter(m => m.method === 'sendMessage').at(-1), ids = m => m.reply_markup.inline_keyboard.filter(b => b[0].web_app && /m=/.test(b[0].web_app.url)).map(b => +/m=(-?\d+)/.exec(b[0].web_app.url)[1]);
S.env.AI.say = 'Вот: {"ok":true,"type":"film","like":"Интерстеллар","genres":[],"mood":{"light":1}}';
await msg('что-то как Интерстеллар, но легче'); const a = ids(last()); assert.equal(a.length, 5); assert.match(last().text, /Похоже на/); assert.ok(asked.some(u => /recommendations/.test(u)));
await bot({ callback_query: { id: 'c', from: U, data: 'g:more', message: { message_id: 1, chat: { id: 1 } } } }); const b = ids(last()); assert.ok(b.length && !b.some(x => a.includes(x)), 'ещё варианты новые');
await S.call('/api/sync', { method: 'POST', headers: { Authorization: 'tma ' + sign(U) }, body: JSON.stringify({ films: [{ id: a[0], status: 'seen', t: 'x' }] }) });
await msg('ещё раз'); assert.ok(!ids(last()).includes(a[0]), 'виденное не предлагает');
S.env.AI.fail = true; await msg('комедия 2010 года'); assert.ok(ids(last()).length || /ничего не нашёл/.test(last().text), 'работает без нейросети'); await msg('привет'); assert.match(last().text, /обычными словами/); await msg(undefined, { photo: [] }); assert.match(last().text, /обычными словами/);
S.env.AI.fail = false; S.env.AI.say = 'чушь'; await msg('ужасы'); assert.ok(last());
for (let i = 0; i < 20; i++) await msg('комедия'); assert.match(last().text, /На сегодня/); const n = S.env.AI.n; await msg('комедия'); assert.equal(S.env.AI.n, n, 'после предела нейросеть не тратим');
await msg('/start'); assert.match(last().text, /Привет/);
console.log('Киногид: всё проверено'); process.exit(0);
