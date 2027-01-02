/* Тестовая среда: настоящий сервер, база SQLite в памяти, поддельные TMDB и Telegram */
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import worker from '../server/worker.js';
export const TOKEN = '123456:TESTTESTTESTTESTTESTTESTTESTTEST';
function d1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, args = []) => ({ bind: (...a) => st(sql, a), run: async () => { db.prepare(sql).run(...args); return {}; }, first: async () => db.prepare(sql).get(...args) ?? null, all: async () => ({ results: db.prepare(sql).all(...args) }) });
  return { raw: db, prepare: s => st(s), batch: async L => { db.exec('BEGIN'); try { const r = []; for (const s of L) r.push(await s.all()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
export const sign = (user, t = Math.floor(Date.now() / 1000)) => {
  const p = { auth_date: String(t), query_id: 'q', user: JSON.stringify(user) }, s = Object.keys(p).sort().map(k => k + '=' + p[k]).join('\n');
  const k = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  return new URLSearchParams({ ...p, hash: createHmac('sha256', k).update(s).digest('hex') }).toString();
};
/* Картинка-заглушка: цветной прямоугольник или фигура на прозрачном фоне */
export function png(n, cut, w = 200, h = 300) {
  const raw = Buffer.alloc((w * 4 + 1) * h), hue = n * 47 % 256; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 4 + 1) + 1 + x * 4, sh = cut && n % 2 ? 165 : 100, on = (x - sh) ** 2 + (y - 70) ** 2 < 1600 || y > 110 && Math.abs(x - sh) < 30 + (y - 110) / 5 || cut && x < 45 && y < 60; raw[i] = on ? hue : 60; raw[i + 1] = on ? 255 - hue : 70 + y / 4; raw[i + 2] = on ? 120 : 90 + hue / 3; raw[i + 3] = cut && !on ? 0 : 255; }
  const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); }, hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
export const sent = [];
const GEN = [28, 12, 16, 35, 80, 18, 10751, 14, 27, 9648, 10749, 878, 53];
const movie = id => ({ id, title: 'Фильм «' + id + '»', original_title: 'Movie <b>' + id + '</b>', backdrop_path: '/back' + id + '.jpg', release_date: `${1975 + id % 50}-05-01`, genre_ids: [GEN[id % 13], GEN[(id * 7) % 13]], poster_path: '/' + id + '.jpg', vote_average: 5 + id % 40 / 10, vote_count: 500 + id * 13 % 9000, original_language: 'en', adult: false });
const TVG = [10759, 16, 35, 80, 18, 10751, 9648, 10765, 10768, 10766, 10764];
const show = id => ({ id, name: 'Сериал «' + id + '»', original_name: 'Show ' + id, first_air_date: `${1995 + id % 30}-05-01`, genre_ids: [TVG[id % 11], TVG[(id * 7) % 10]], poster_path: '/' + id + '.jpg', vote_average: 5 + id % 40 / 10, vote_count: 200 + id * 13 % 4000, original_language: 'en', adult: false });
export const asked = [];
function fakeTmdb(u) {
  if (/\/images$/.test(u.pathname)) { const n = /(\d+)\/images/.exec(u.pathname)[1]; return { posters: [{ file_path: `/poster${n}.jpg`, iso_639_1: null }], backdrops: [] }; }
  asked.push(u.pathname + u.search);
  if (/\/(discover|trending|search)?\/?tv\b/.test(u.pathname)) {
    const d = /tv\/(\d+)(\/rec)?/.exec(u.pathname), pg = +(u.searchParams.get('page') || 1);
    if (d && !d[2] && !/season/.test(u.pathname)) { const x = show(+d[1]), n = 1 + x.id % 6; return { ...x, genres: x.genre_ids.map(id => ({ id })), genre_ids: undefined, number_of_seasons: n, number_of_episodes: n * 8, episode_run_time: x.id % 4 ? [] : [25], last_episode_to_air: { runtime: 25 + x.id % 2 * 25, season_number: n, episode_number: x.id % 3 === 1 ? 4 : 8 }, next_episode_to_air: x.id % 3 === 1 ? { air_date: '2099-01-05', season_number: n, episode_number: 5 } : null, seasons: [{ season_number: 0, episode_count: 3 }, ...Array.from({ length: n }, (_, i) => ({ season_number: i + 1, episode_count: 8, name: 'Сезон ' + (i + 1), air_date: `${1996 + x.id % 30 + i}-01-01` }))], status: ['Ended', 'Returning Series', 'Canceled'][x.id % 3], overview: u.searchParams.get('language') === 'uz-UZ' ? '' : 'Описание фильма', created_by: [{ id: 103, name: 'Режиссёр' }], credits: { cast: [{ id: 101, name: 'Актёр Один' }], crew: [] }, keywords: { results: [{ name: 'friendship' }] }, content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-14' }] } }; }
    const sn = /season\/(\d+)/.exec(u.pathname); if (sn) return { episodes: Array.from({ length: 8 }, (_, i) => ({ episode_number: i + 1, name: 'Серия ' + (i + 1), runtime: 25, air_date: d[1] % 3 === 1 && +sn[1] === 1 + d[1] % 6 && i > 3 ? '2099-01-05' : '2001-01-0' + (i + 1) })) };
    return { results: Array.from({ length: 20 }, (_, i) => show(1 + (d ? +d[1] : u.pathname.includes('trending') ? 900 : (u.searchParams.get('sort_by') || '').length * 100 + (+(u.searchParams.get('first_air_date.gte') || '0').slice(0, 4)) * 7) + pg * 20 + i)) };
  }
  const path = u.pathname.replace('/3/', ''), pg = +(u.searchParams.get('page') || 1), m = /^movie\/(\d+)(\/rec.*)?$/.exec(path);
  if (path === 'configuration') return {};
  if (m && !m[2]) { const x = movie(+m[1]); return { ...x, genres: x.genre_ids.map(id => ({ id })), genre_ids: undefined, belongs_to_collection: x.id % 10 < 3 ? { id: Math.floor(x.id / 10), name: 'История' } : null, runtime: 80 + x.id % 80, overview: u.searchParams.get('language') === 'uz-UZ' ? '' : 'Описание фильма', production_companies: [{ name: 'Walt Disney Pictures' }], credits: { cast: [{ id: 101, name: 'Актёр Один' }, { id: 102, name: 'Актриса Два' }], crew: [{ id: 103, job: 'Director', name: 'Режиссёр' }] }, keywords: { keywords: [{ name: 'friendship' }] }, release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG' }] }] } }; }
  const col = /^collection\/(\d+)$/.exec(path); if (col) return { id: +col[1], name: `История ${col[1]} (Коллекция)`, parts: [0, 1, 2].map(i => ({ ...movie(col[1] * 10 + i), release_date: `200${i}-01-01` })) };
  if (/^person\/\d+$/.test(path)) return { id: 1, name: 'Кристофер Нолан', known_for_department: 'Directing', combined_credits: { cast: [], crew: [{ ...movie(40), media_type: 'movie', job: 'Director' }] } };
  if (path === 'search/person') return { results: [{ id: 1, popularity: 20, known_for_department: 'Directing', name: 'Кристофер Нолан', known_for: [{ title: 'Начало' }] }] };
  const seed = m ? +m[1] * 3 : path.includes('trending') ? 900 : (u.searchParams.get('sort_by') || '').length * 100 + (+(u.searchParams.get('primary_release_date.gte') || '0').slice(0, 4)) * 7;
  return { results: Array.from({ length: 20 }, (_, i) => movie(seed + pg * 20 + i)) };
}
export function start(port, appOrigin) {
  const env = { DB: d1(), BOT_TOKEN: TOKEN, TMDB_TOKEN: 'eyJa.b.c', BOT_NAME: 'watchmood_app_bot', APP_URL: appOrigin + '/', IMAGES: { n: 0, input() { const me = this; return { transform() { return this; }, async output() { me.n++; return { response: () => new Response(png(me.n * 3, true)) }; } }; } }, AI: { n: 0, async run(m, o) { this.n++; if (this.fail) throw Error('лимит'); return { response: this.say ?? 'O\'zbekcha tavsif' }; } } }, real = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const u = new URL(url);
    if (u.host === 'image.tmdb.org') return new Response(png(+(/(\d+)\.jpg/.exec(u.pathname) || [])[1] || 1, false), { headers: { 'Content-Type': 'image/png' } });
    if (u.host === 'api.themoviedb.org') return Response.json(fakeTmdb(u));
    if (u.host === 'api.telegram.org') {
      const method = u.pathname.split('/').pop();
      if (o.body instanceof FormData) { const f = o.body.get('document') || o.body.get('photo'); sent.push({ method, name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); } else sent.push({ method, ...JSON.parse(o.body) });
      return Response.json({ ok: true, result: { username: 'watchmood_app_bot' } });
    }
    return real(url, o);
  };
  const call = (path, o = {}) => worker.fetch(new Request('http://localhost:' + port + path, { duplex: 'half', ...o }), env);
  const T = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
  const srv = createServer(async (q, s) => {
    const p = q.url.split('?')[0];
    if (/^\/(api|setup|bot|img|share)/.test(p)) { const b = []; for await (const c of q) b.push(c); const r = await call(q.url, { method: q.method, headers: q.headers, body: b.length ? Buffer.concat(b) : undefined }); s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(Buffer.from(await r.arrayBuffer())); }
    try { const f = p === '/' ? '/index.html' : p, d = readFileSync(new URL('../docs' + f, import.meta.url)); s.writeHead(200, { 'Content-Type': T[f.split('.').pop()] || '' }); s.end(d); } catch { s.writeHead(404); s.end(); }
  }).listen(port);
  return { env, call, srv, cron: () => new Promise(r => worker.scheduled({}, env, { waitUntil: p => p.then(r) })) };
}
