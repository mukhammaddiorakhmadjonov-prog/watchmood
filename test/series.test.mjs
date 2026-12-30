/* Сериалы: номера не путаются с фильмами, бот спрашивает «Затянуло?», отбор по длине и размеру */
import assert from 'node:assert/strict'; import { createHmac } from 'node:crypto'; import { readFileSync } from 'node:fs'; import vm from 'node:vm'; import { start, sign, sent, TOKEN } from './mock.mjs';
const S = start(8798, 'http://localhost:8798'), H = { Authorization: 'tma ' + sign({ id: 5 }) }, secret = createHmac('sha256', TOKEN).update('webhook').digest('hex');
const api = (p, body) => S.call('/api/' + p, { method: body ? 'POST' : 'GET', headers: H, body: body && JSON.stringify(body) }).then(r => r.json());
const press = data => S.call('/bot', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify({ callback_query: { id: '1', from: { id: 5 }, data, message: { message_id: 1, chat: { id: 5 } } } }) });
await api('me'); await api('sync', { lang: 'ru', films: [{ id: 7, status: 'seen', t: 'Фильм' }, { id: -7, status: 'want', t: 'Сериал' }] });
assert.equal((await api('me')).films.length, 2);
const ask = f => api('ask', { film: f, title: 'Сериал', day: '2026-12-29', due: 1, payload: { x: [1], phi: [1], card: { t: 'Сериал', st: undefined } } }), due = async () => { S.env.DB.raw.exec('UPDATE asks SET due=unixepoch()-60'); await S.cron(); return sent.at(-1); };
await ask(-7); let q = await due(); assert.match(q.text, /Затянуло/); assert.deepEqual(q.reply_markup.inline_keyboard.flat().map(b => b.callback_data), ['a:go:-7', 'a:drop:-7', 'a:skip:-7']);
await press('a:hit:-7'); assert.equal((await api('me')).films.find(f => f.id === -7).status, 'want', 'кнопка от фильма не подходит');
await press('a:go:-7'); let m = await api('me'), f = m.films.find(f => f.id === -7); assert.equal(f.status, 'seen'); assert.equal(f.st, 'now'); assert.equal(f.date, undefined); assert.equal(m.answers[0].kind, 'hit'); assert.equal(m.films.find(f => f.id === 7).t, 'Фильм');
await ask(-7); await due(); await press('a:drop:-7'); m = await api('me'); assert.equal(m.films.find(f => f.id === -7).st, 'drop'); assert.equal(m.answers[0].kind, 'no');
// досмотренный сериал ответ «Смотрю дальше» обратно не открывает, а после отметок серий бот уже не спрашивает
await api('sync', { films: [{ id: -7, status: 'seen', t: 'Сериал' }] }); await ask(-7); await due(); await press('a:go:-7'); assert.equal((await api('me')).films.find(f => f.id === -7).st, undefined);
await ask(-7); await api('sync', { films: [{ id: -7, status: 'seen', t: 'Сериал', st: 'now', lw: 5, wn: 2 }] }); assert.equal(S.env.DB.raw.prepare("SELECT COUNT(*) n FROM asks WHERE film=-7 AND state='wait'").get().n, 0);
const A = S.env.AI; await api('about/9'); await api('about/tv/9'); assert.equal(A.n, 2, 'описание фильма и сериала с одним номером разные'); await api('about/tv/9'); assert.equal(A.n, 2);
for (const p of ['tmdb/discover/tv', 'tmdb/tv/5', 'tmdb/search/tv', 'tmdb/trending/tv/week']) assert.equal((await S.call('/api/' + p, { headers: H })).status, 200, p); assert.equal((await S.call('/api/tmdb/tv/5/account', { headers: H })).status, 404);
const w = { window: {} }; w.globalThis = w; vm.runInNewContext(readFileSync(new URL('../docs/series.js', import.meta.url), 'utf8'), w); const T = w.WMSeries;
const n = T.norm({ id: 3, name: 'a', first_air_date: '2010-01-01', genres: [{ id: 10765 }], number_of_seasons: 1, number_of_episodes: 8, episode_run_time: [], last_episode_to_air: { runtime: 50 }, status: 'Ended' }), i = T.info(n);
assert.equal(n.id, -3); assert.deepEqual([...n.genre_ids], [878, 14]); assert.equal(i.min, 50); assert.ok(T.fit(i, { ep: 'hour', size: 'few', done: true })); assert.ok(!T.fit(i, { ep: 'short' })); assert.ok(!T.fit(i, { size: 'long' })); assert.ok(!T.fit({ ...i, end: false }, { done: true }));
const P = T.plan([{ bucket: 'точные', path: '/discover/movie', pages: 1, q: { with_genres: '28|27|14', sort_by: 'x', 'vote_count.gte': 1000 } }, { path: '/trending/movie/day', q: {}, pages: 1 }], { ep: 'hour', size: 'few', done: true, veto: ['anim'] });
assert.equal(P[0].q.with_genres, '10759|9648|10765'); assert.equal(P[0].q.with_status, 3); assert.equal(P[0].q['with_runtime.gte'], 36); assert.match(P[0].q.without_genres, /16/); assert.equal(P[1].path, '/trending/tv/day'); assert.equal(P[2].q.with_type, 2);
console.log('Сериалы: всё проверено'); process.exit(0);
