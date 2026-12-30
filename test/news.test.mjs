/* Напоминания: что считается новинкой, кому и сколько раз пишем */
import assert from 'node:assert/strict';
import { start, sign, sent } from './mock.mjs';
import { facts, changes } from '../server/news.js';
const t = Date.parse('2026-12-30T08:00:00Z') / 1000;
assert.deepEqual(changes(null, { s: 3, e: 1 }, true), [], 'первая проверка молчит'); assert.deepEqual(changes({ s: 2, e: 8 }, { s: 3, e: 1 }, true), ['s3']); assert.deepEqual(changes({ s: 3, e: 1 }, { s: 3, e: 2 }, true), ['e3.2']); assert.deepEqual(changes({ s: 3, e: 2 }, { s: 3, e: 2 }, true), []);
assert.deepEqual(changes({ c: false, d: false }, { c: true, d: true }), ['d']);
assert.deepEqual(facts({ release_date: '2026-12-01', release_dates: { results: [{ release_dates: [{ type: 3, release_date: '2026-12-01T00' }, { type: 4, release_date: '2027-02-01T00' }] }] } }, false, t).info, { c: true, d: false });
const R = (...a) => ({ results: [{ release_dates: a.map(([type, d]) => ({ type, release_date: d + 'T00' })) }] });
assert.deepEqual(facts({ release_date: '2026-09-01', release_dates: R([1, '2026-09-01'], [3, '2027-01-15']) }, false, t).info, { c: false, d: false }, 'фестиваль ещё не прокат');
assert.deepEqual(facts({ release_date: '2026-12-01', release_dates: R([4, '2026-12-01']) }, false, t).info, { c: false, d: true }, 'сразу онлайн');
const S = start(8712, 'http://localhost:8712'), db = S.env.DB.raw; S.env.ANYTIME = 1;
const api = (id, p, b) => S.call('/api/' + p, { method: b ? 'POST' : 'GET', headers: { Authorization: 'tma ' + sign({ id, first_name: 'П' + id }) }, body: b && JSON.stringify(b) }).then(r => r.json());
for (const i of [1, 2, 3, 4]) await api(i, 'me');
const f = (id, status, x) => ({ id, status, t: 'Имя ' + id, y: 2026, ...x });
// сериал 7: в TMDB заглушке сезон 2, серия 4
await api(1, 'sync', { films: [f(-7, 'seen', { st: 'now', en: 11 }), f(50, 'want')] }); await api(2, 'sync', { films: [f(-7, 'seen', { st: 'now', en: 12, nx: [1, 2] })] }); await api(3, 'sync', { films: [f(-7, 'seen', { st: 'drop' })] }); await api(4, 'sync', { profile: { rem: { s: 0 } }, profileAt: 9, films: [f(-7, 'seen')] });
await S.cron(); assert.equal(db.prepare('SELECT COUNT(*) n FROM notices').get().n, 0); assert.equal(db.prepare('SELECT COUNT(*) n FROM rel').get().n, 2);
const set = i => db.prepare('UPDATE rel SET next=unixepoch()-60,info=? WHERE film=-7').run(JSON.stringify(i));
set({ s: 2, e: 3 }); await S.cron(); assert.deepEqual(db.prepare('SELECT user,k FROM notices').all().map(x => x.user + x.k), ['1e2.4'], 'серия только тому, кто догнал');
sent.length = 0; await S.cron(); await S.cron(); const M = sent.filter(m => m.method === 'sendMessage'); assert.equal(M.length, 1); assert.match(M[0].text, /вышла серия 4, сезон 2/); assert.match(M[0].reply_markup.inline_keyboard[0][0].web_app.url, /m=-7/);
set({ s: 1, e: 8 }); await S.cron(); assert.deepEqual(db.prepare("SELECT user FROM notices WHERE k='s2' ORDER BY user").all().map(x => x.user), [1, 2], 'бросил и выключил не получают');
sent.length = 0; await S.cron(); assert.deepEqual(sent.filter(m => m.method === 'sendMessage').map(m => m.chat_id), [2], 'не чаще раза в сутки');
assert.equal((await api(1, 'news')).news.length, 2);
// вторая серия подряд: человек ещё не отметил прошлую, о которой писали
db.exec("DELETE FROM notices"); set({ s: 2, e: 3 }); await S.cron(); set({ s: 2, e: 3 }); db.exec("UPDATE notices SET k='e2.3'"); await S.cron(); assert.deepEqual(db.prepare('SELECT k FROM notices WHERE user=1').all().map(x => x.k), ['e2.3']);
db.exec("DELETE FROM notices"); db.prepare('UPDATE rel SET next=?,info=? WHERE film=-7').run(Math.floor(Date.now() / 1000) - 60 * 86400, JSON.stringify({ s: 1, e: 8 })); await S.cron(); assert.equal(db.prepare('SELECT COUNT(*) n FROM notices').get().n, 0, 'давно не следили: старое не новость');
db.exec("INSERT INTO notices(user,film,k,t,at) VALUES(1,50,'c','Имя',unixepoch())"); await api(1, 'sync', { films: [f(50, 'seen')] }); sent.length = 0; await S.cron(); assert.equal(sent.filter(m => m.method === 'sendMessage').length, 0, 'уже посмотрел');
console.log('Новинки: всё проверено'); process.exit(0);
