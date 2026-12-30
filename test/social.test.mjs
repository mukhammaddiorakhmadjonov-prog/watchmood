/* Общий вечер и друзья: приглашения, согласие двоих, чужие отзывы не уходят */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { start, sign, sent, TOKEN } from './mock.mjs';
const S = start(8711, 'http://localhost:8711'), A = { id: 1, first_name: 'Аня <b>' }, B = { id: 2, first_name: 'Боря' }, C = { id: 3, first_name: 'Вера' };
const api = async (u, p, m = 'GET', body) => { const r = await S.call('/api/' + p, { method: m, headers: { Authorization: 'tma ' + sign(u) }, body: body && JSON.stringify(body) }), j = await r.json(); return { s: r.status, ...j }; };
const hook = createHmac('sha256', TOKEN).update('webhook').digest('hex');
const bot = up => S.call('/bot', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': hook }, body: JSON.stringify(up) });
for (const u of [A, B, C]) await api(u, 'me');
const f = (id, status, x = {}) => ({ id, status, t: 'Ф' + id, y: 2000, p: '/' + id + '.jpg', g: [18, 35], ...x });
await api(A, 'sync', 'POST', { films: [f(1, 'seen', { rating: 9, review: 'ТАЙНА' }), f(2, 'seen', { rating: 3 }), f(3, 'want'), f(4, 'seen', { rating: 5 })] });
await api(B, 'sync', 'POST', { films: [f(1, 'seen', { rating: 9 }), f(2, 'seen', { rating: 9 }), f(3, 'want'), f(5, 'seen', { rating: 10, review: 'СЕКРЕТ', note: 'СЕКРЕТ' }), f(6, 'seen', { rating: 5 })] });
// друзья
const { code } = await api(A, 'friends/invite', 'POST'); assert.equal((await api(A, 'friends/invite', 'POST')).code, code);
assert.equal((await api(A, `invite/${code}/accept`, 'POST')).s, 400, 'сам с собой'); assert.equal((await api(B, 'invite/' + code)).name, A.first_name); assert.equal((await api(B, 'friends')).friends.length, 0, 'без согласия дружбы нет');
await bot({ message: { chat: { id: 2, type: 'private' }, from: B, text: '/start f-' + code } }); let m = sent.at(-1); assert.match(m.text, /&lt;b&gt;/); assert.match(m.reply_markup.inline_keyboard[0][0].web_app.url, new RegExp('f=' + code));
const ab = await api(B, `invite/${code}/accept`, 'POST'); assert.ok(ab.code); assert.equal(sent.at(-1).chat_id, 1);
const x = await api(B, 'friends/' + ab.code); assert.equal(x.both.length, 2); assert.equal(x.want.length, 1); assert.equal(x.rec.length, 0);
const ba = (await api(A, 'friends')).friends[0].code, y = await api(A, 'friends/' + ba); assert.deepEqual(y.rec.map(r => r.id), [5]); assert.ok(!/СЕКРЕТ/.test(JSON.stringify(y)), 'отзыв друга не виден'); assert.ok(!/ТАЙНА/.test(JSON.stringify(x)));
assert.equal((await api(C, 'friends/' + ba)).s, 404, 'чужая дружба закрыта');
await api(A, `friends/${ba}/send`, 'POST', { card: f(9, 'x') }); assert.equal(sent.at(-1).chat_id, 2); assert.match(sent.at(-1).text, /Ф9/);
// общий вечер
const r = await api(A, 'room', 'POST', { kind: 'film', friends: [ba] }); assert.equal(r.sent, 1); assert.equal(sent.at(-1).chat_id, 2);
assert.equal((await api(B, 'room/' + r.id)).s, 403); await api(B, `room/${r.id}/join`, 'POST'); assert.equal((await api(A, 'room/' + r.id)).members.length, 2);
await api(A, `room/${r.id}/answer`, 'POST', { mood: { v: 1 } }); assert.equal((await api(A, `room/${r.id}/data`)).s, 409, 'одного мало');
await api(B, `room/${r.id}/answer`, 'POST', { mood: { v: 0 } }); assert.match(sent.at(-1).text, /вас 2/);
const d = await api(A, `room/${r.id}/data`); assert.equal(d.members.length, 2); assert.deepEqual(d.wants.map(w => w.id), [3]);
const list = [1, 5, 10, 11, 12, 13, 14, 15].map(id => ({ c: f(id), who: [['Аня', 90], ['Боря', 80]] }));
let g = await api(A, `room/${r.id}/pick`, 'POST', { list }); assert.deepEqual(g.res.map(q => q.c.id), [10, 11, 12, 13, 14], 'виденное кем-то убрано');
g = await api(B, `room/${r.id}/vote`, 'POST', { film: 11 }); assert.deepEqual(g.members[1].vote, [11]);
g = await api(B, `room/${r.id}/choose`, 'POST', { film: 11, due: 0, day: '2026-12-30' }); assert.equal(g.pick, 11);
const asks = S.env.DB.raw.prepare('SELECT user,payload FROM asks ORDER BY user').all(); assert.equal(asks.length, 2); assert.equal(JSON.parse(asks[0].payload).card.with, 'Боря');
assert.equal((await api(C, `room/${r.id}/data`)).s, 403);
assert.equal((await api(A, 'rooms')).rooms.length, 1);
await S.cron();
// удаление
{ const { code: c0 } = await api(A, 'friends/invite', 'POST'), k = await api(C, `invite/${c0}/accept`, 'POST'), mine = (await api(A, 'friends')).friends.find(x => x.name === C.first_name).code; assert.ok(k.code);
  S.env.DB.raw.exec('UPDATE invites SET at=at-4*86400'); await api(A, 'friends/invite', 'POST'); assert.ok(S.env.DB.raw.prepare('SELECT at FROM invites WHERE code=?').get(c0).at > Date.now() / 1000 - 60, 'неделя считается заново');
  await api(A, 'friends/' + mine, 'DELETE'); assert.equal((await api(C, `invite/${c0}/accept`, 'POST')).s, 404, 'после удаления старая ссылка не работает'); }
await api(B, 'me', 'DELETE'); assert.equal((await api(A, 'friends')).friends.length, 0); assert.equal((await api(A, 'room/' + r.id)).members.length, 1);
console.log('Общий вечер и друзья: всё проверено'); process.exit(0);
