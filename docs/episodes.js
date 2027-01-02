/* Трекер серий: чистые подсчёты без экрана и сети.
   В дневнике у сериала: ep = { номер сезона: '1-5,7' или '*' (весь сезон) }, nx = [сезон, серия] что дальше, wn посмотрено, en вышло, air дата следующей серии, lw когда отмечал */
(function (root) {
'use strict';
const unpack = s => { const r = new Set(); for (const p of String(s || '').split(',')) { const [a, b = a] = p.split('-').map(Number); if (a > 0) for (let i = a; i <= b && i - a < 3000; i++) r.add(i); } return r; };
function pack(set) { const a = [...set].sort((x, y) => x - y), o = []; for (let i = 0; i < a.length; i++) { let j = i; while (a[j + 1] === a[j] + 1) j++; o.push(j > i ? a[i] + '-' + a[j] : String(a[i])); i = j; } return o.join(','); }
/* Вышедшие сезоны: n номер, c вышло серий, from первый номер (у некоторых аниме счёт серий сквозной), last идёт ли сезон последним */
const known = new WeakMap();   // уточнённый по серверу состав сезонов остаётся вместе с карточкой
function seasons(D) {
  if (known.has(D)) return known.get(D);
  const L = D.last_episode_to_air, A = (D.seasons || []).filter(s => s.season_number > 0 && s.episode_count > 0).sort((a, b) => a.season_number - b.season_number);
  const R = A.filter(s => !L || s.season_number <= L.season_number).map(s => {
    const last = !!L && s.season_number === L.season_number, e = last ? L.episode_number : 0, c = !last ? s.episode_count : Math.min(e, s.episode_count);
    return { n: s.season_number, c, all: s.episode_count, from: last && e > s.episode_count ? e - s.episode_count + 1 : 1, last, day: s.air_date || '' };
  });
  known.set(D, R); return R;
}
const nums = s => s.list || Array.from({ length: s.c }, (_, i) => s.from + i);
/* Отметки из дневника. Старые записи без галочек: «досмотрел» значит всё, что вышло до отметки, «смотрю, сезон 3» значит два сезона целиком */
function marks(f, D) {
  const S = seasons(D), M = {};
  if (f.ep) { for (const s of S) { const v = f.ep[s.n]; M[s.n] = v === '*' ? '*' : unpack(v); } return M; }
  const day = f.added ? new Date(Math.max(f.added, f.date ? +new Date(f.date) : 0)).toISOString().slice(0, 10) : '9';
  for (const s of S) M[s.n] = f.status === 'seen' && (f.st ? s.n < (f.sn || 1) : !s.day || s.day <= day) ? full(s) : new Set();
  return M;
}
/* Точный состав сезона с сервера: какие серии уже вышли */
function exact(s, eps, day) { const out = (eps || []).filter(e => e.episode_number > 0 && (!e.air_date || e.air_date <= day)).map(e => e.episode_number); if (out.length) { s.list = out; s.c = out.length; } }
const full = s => s.last ? new Set(nums(s)) : '*';
const has = (M, s, e) => M[s.n] === '*' || !!M[s.n] && M[s.n].has(e);
const cnt = (M, s) => M[s.n] === '*' ? s.c : Math.min(s.c, (M[s.n] || new Set()).size);
function set(M, s, e, on) { const x = M[s.n] === '*' ? new Set(nums(s)) : M[s.n] || new Set(); on ? x.add(e) : x.delete(e); M[s.n] = !s.last && x.size >= s.c ? '*' : x; }
/* Все серии до указанной включительно */
function upto(M, S, s, e) { for (const x of S) if (x.n < s.n) M[x.n] = full(x); for (const i of nums(s)) if (i <= e) set(M, s, i, true); }
/* Что дальше: первая неотмеченная после последней отмеченной, а если таких нет, самый ранний пропуск */
function next(M, S) {
  let at = -1, e0 = 0; S.forEach((s, i) => { if (cnt(M, s)) { at = i; e0 = M[s.n] === '*' ? 1e9 : Math.max(...M[s.n]); } });
  for (let i = Math.max(at, 0); i < S.length; i++) for (const e of nums(S[i])) if ((i > at || e > e0) && !has(M, S[i], e)) return [S[i].n, e];
  for (const s of S) for (const e of nums(s)) if (!has(M, s, e)) return [s.n, e];
  return null;
}
/* Готовая запись для дневника */
function patch(f, D, M, day, now) {
  const S = seasons(D), n = S.reduce((a, s) => a + s.c, 0), w = S.reduce((a, s) => a + cnt(M, s), 0), over = ['Ended', 'Canceled'].includes(D.status), done = n > 0 && w >= n;
  const ep = {}; for (const s of S) { const v = M[s.n] === '*' ? '*' : pack(M[s.n] || new Set()); if (v) ep[s.n] = v; }
  const nx = done ? null : next(M, S), at = (D.next_episode_to_air || {}).air_date;
  return { status: 'seen', hide: null, s: D.number_of_seasons || f.s, lw: now, ...(done && over ? { st: null, sn: null, ep: null, nx: null, wn: null, en: null, air: null, ...(f.date ? {} : { date: day }) }
    : { st: 'now', sn: nx ? nx[0] : S.length ? S[S.length - 1].n : 1, ep: Object.keys(ep).length ? ep : null, nx, wn: w, en: n, air: at || null }) };
}
/* Расписание: [{ f, seasons: [{ n, eps }] }] раскладываем по дням от from до to. Серии одного сериала за один день идут одной строкой */
function calendar(items, from, to) {
  const days = new Map();
  for (const x of items) for (const s of x.seasons) for (const e of s.eps) {
    const d = e.air_date; if (!d || d < from || d > to || !(e.episode_number > 0)) continue;
    const A = days.get(d) || days.set(d, []).get(d), g = A.find(y => y.f.id === x.f.id && y.s === s.n && y.b === e.episode_number - 1);
    if (g) { g.b = e.episode_number; g.name = ''; } else A.push({ f: x.f, x, s: s.n, a: e.episode_number, b: e.episode_number, first: e === s.eps.find(z => z.episode_number > 0), name: e.name || '' });
  }
  return [...days].sort((a, b) => a[0].localeCompare(b[0]));
}
const api = { calendar, exact, unpack, pack, seasons, nums, marks, has, cnt, set, upto, full, next, patch };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WMEps = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
