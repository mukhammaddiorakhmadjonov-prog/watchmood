/* Счётчики: видит только владелец, числа верные, имён нет */
import assert from 'node:assert/strict'; import { createHmac } from 'node:crypto'; import { start, sign, sent, TOKEN } from './mock.mjs';
const S = start(8797, 'http://localhost:8797'), db = S.env.DB.raw, secret = createHmac('sha256', TOKEN).update('webhook').digest('hex'), t = Math.floor(Date.now() / 1000);
/* старая база: без новых колонок и таблиц */
db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, created INTEGER, code TEXT UNIQUE, ref TEXT, profile TEXT, profile_at INTEGER DEFAULT 0)');
const asked = n => JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => ['q' + i, 1])));
db.prepare('INSERT INTO users(id,name,created,code,profile) VALUES(5,?,?,?,?)').run('Хозяин', t - 9e5, 'a', `{"asked":${asked(25)},"loved":[1]}`);
db.prepare('INSERT INTO users(id,name,created,code,profile,ref) VALUES(6,?,?,?,?,?)').run('Тайный', t - 60, 'b', `{"asked":${asked(12)}}`, 'a');
db.prepare('INSERT INTO users(id,name,created,code) VALUES(7,?,?,?)').run('Третий', t - 60, 'c');
const say = async (id, text) => { await S.call('/bot', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify({ message: { chat: { id, type: 'private' }, from: { id, language_code: 'ru' }, text } }) }); return sent.at(-1).text; };
const ev = (id, k) => S.call('/api/event', { method: 'POST', headers: { Authorization: 'tma ' + sign({ id }) }, body: JSON.stringify({ k }) }).then(r => r.status);
await S.call('/api/me', { headers: { Authorization: 'tma ' + sign({ id: 6 }) } });
assert.equal(await ev(6, 'eve_start'), 200); await ev(6, 'eve_start'); await ev(6, 'eve_done'); assert.equal(await ev(6, 'xxx'), 400);
const r = await say(5, '/stats'); for (const x of [/Всего: 3/, /Новых сегодня: 2|Новых сегодня: [01]/, /за 7 дней: 2/, /Заходили сегодня: 1/, /Закончили: 1 \(33%\)/, /Не начали: 1/, /9–16: 1/, /Начали: 2, за 7 дней 2/, /Увидели фильмы: 1 \(50%\)/, /по ссылке друга: 1/]) assert.match(r, x);
assert.doesNotMatch(r, /Тайный|Хозяин/); assert.doesNotMatch(await say(6, '/stats'), /📊/);
console.log('Счётчики: всё проверено'); process.exit(0);
