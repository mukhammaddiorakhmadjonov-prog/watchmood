import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { start, sign, sent, TOKEN } from './mock.mjs';
const S = start(8701, 'http://localhost:8701'), A = { id: 11, first_name: 'А' }, B = { id: 22, first_name: 'Б' };
const api = (u, p, m = 'GET', body, h = {}) => S.call('/api/' + p, { method: m, headers: { Authorization: 'tma ' + (typeof u === 'string' ? u : sign(u)), ...h }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) });
const j = async r => (await r).json();
const hook = createHmac('sha256', TOKEN).update('webhook').digest('hex');
const bot = (up, secret = hook) => S.call('/bot', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify(up) });
// вход
assert.equal((await S.call('/api/me')).status, 401);
assert.equal((await api(sign(A).replace('%22id%22%3A11', '%22id%22%3A22'), 'me')).status, 401, 'подмена пользователя');
assert.equal((await api(sign(A, 1e9), 'me')).status, 401, 'старая подпись');
assert.equal((await api(A, 'tmdb/account')).status, 404); assert.equal((await api(A, 'tmdb/collection/12')).status, 200); assert.equal((await api(A, 'tmdb/person/7')).status, 200); assert.equal((await api(A, 'tmdb/collection/12/images')).status, 404);
assert.equal((await bot({}, 'x')).status, 403);
// дневник и изоляция
const me = await j(api(A, 'me')); assert.equal(me.profile, null); assert.match(me.code, /^[a-z0-9]{8}$/);
await api(A, 'sync', 'POST', { profile: { v: 3 }, profileAt: 5, films: [{ id: 1, status: 'seen', t: 'X', rating: 9 }, { id: 2, status: 'want', t: 'Y' }] });
await api(A, 'sync', 'POST', { profile: { v: 0 }, profileAt: 4, films: [{ id: 2 }] });
const m2 = await j(api(A, 'me')); assert.equal(m2.profile.v, 3, 'старый профиль не затирает новый'); assert.deepEqual(m2.films.map(f => f.id), [1]);
assert.equal((await j(api(B, 'me'))).films.length, 0);
// приглашения
await bot({ message: { chat: { id: 33, type: 'private' }, from: { id: 33, first_name: 'В' }, text: '/start ' + me.code } });
assert.equal((await j(api(A, 'me'))).invited, 1);
// «Как фильм?»
await api(A, 'ask', 'POST', { film: 7, title: 'A <b>', day: '2026-12-29', due: 1, payload: { x: [1], phi: [1], mood: { goal: 'none' }, card: { t: 'A <b>', g: [18] } } });
await S.cron(); assert.ok(!sent.some(m => /Как тебе/.test(m.text)), 'рано не спрашивает');
S.env.DB.raw.exec('UPDATE asks SET due=unixepoch()-60'); await S.cron(); await S.cron();
assert.equal(sent.filter(m => /Как тебе «A &lt;b&gt;»/.test(m.text)).length, 1, 'спрашивает один раз');
const cb = (d, id = 11) => bot({ callback_query: { id: 'c', from: { id }, data: d, message: { message_id: 1, chat: { id } } } });
await cb('a:hit:7', 22); await cb('a:hit:7'); await cb('r:9:7');
const m3 = await j(api(A, 'me')), f7 = m3.films.find(f => f.id === 7); assert.equal(f7.rating, 9); assert.equal(f7.date, '2026-12-29'); assert.equal(m3.answers[0].kind, 'hit');
assert.equal((await j(api(B, 'me'))).films.length, 0, 'чужая кнопка ничего не меняет');
await api(A, 'sync', 'POST', { answered: [7] }); assert.equal((await j(api(A, 'me'))).answers.length, 0);
await cb('r:8:7'); assert.equal((await j(api(A, 'me'))).films.find(f => f.id === 7).rating, 8, 'оценка работает и после синхронизации');
// экспорт только себе
await api(A, 'export/text', 'POST', { parts: ['hi'], chat_id: 22 }); assert.equal(sent.at(-1).chat_id, 11);
assert.equal((await api(A, 'export/file', 'POST', 'x', { 'Content-Type': 'text/html' })).status, 400);
assert.match(await (await S.call('/setup')).text(), /ГОТОВО {2}Кнопка приложения/);
await api(A, 'me', 'DELETE'); assert.equal((await j(api(A, 'me'))).films.length, 0);
console.log('Сервер: все проверки пройдены'); process.exit(0);
