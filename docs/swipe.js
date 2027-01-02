/* Умные свайпы: какой фильм показать следующим. Чистые подсчёты, без экрана и сети.
   Балл складывается из четырёх частей: насколько фильм известен, похож ли на то, что человек обычно смотрел, вкус (характер и оценки), связь с недавним «смотрел» */
(function (root) {
'use strict';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), decade = y => y ? 'd' + Math.floor(y / 10) : '';
const feats = c => [...(c.g || []).map(g => 'g' + g), decade(c.y), c.lg && 'l' + c.lg].filter(Boolean);
/* Что из дневника и свайпов чаще «смотрел», а что «не смотрел»: по жанрам, десятилетиям и языку */
function habits(films) {
  const n = {}; let s = 0, a = 0;
  for (const f of films) { if (f.status !== 'seen' && f.status !== 'no') continue; const y = f.status === 'seen' ? 1 : 0; a++; s += y; for (const k of feats(f)) { const o = n[k] ||= [0, 0]; o[y]++; } }
  return { n, base: (s + 1) / (a + 2) };
}
const logit = p => Math.log(p / (1 - p));
function affinity(H, c) {
  const one = k => { const o = H.n[k]; if (!o) return 0; const m = 6, p = (o[1] + m * H.base) / (o[0] + o[1] + m); return clamp(logit(p) - logit(H.base), -2, 2); };
  const g = (c.g || []).map(x => one('g' + x)); return (g.length ? g.reduce((a, b) => a + b, 0) / g.length : 0) + .7 * one(decade(c.y)) + .7 * one('l' + c.lg);
}
const norm = L => { const m = L.reduce((a, b) => a + b, 0) / (L.length || 1), s = Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / (L.length || 1)); return L.map(x => s > 1e-6 ? clamp((x - m) / s, -2.5, 2.5) : 0); };
/* pool: [{ c, votes, taste, src, at }], last: недавно показанные [{ c, src }], n: который по счёту свайп.
   Каждый шестой берём просто самый известный: иначе колода замкнётся на одном жанре */
function pick(pool, H, last, n) {
  if (!pool.length) return -1;
  const V = norm(pool.map(x => Math.log10((x.votes || 0) + 10))), A = norm(pool.map(x => affinity(H, x.c))), T = norm(pool.map(x => x.taste || 0)), wide = n % 6 === 5;
  let best = -1, top = -Infinity;
  pool.forEach((x, i) => {
    const same = last.slice(-4).filter(y => (y.c.g || [])[0] === (x.c.g || [])[0]).length, rep = x.src ? last.slice(-3).filter(y => y.src === x.src).length + (last.length > 1 && last.slice(-2).every(y => y.src) ? 3 : 0) : 0;   // после двух советов подряд что-то другое
    const s = V[i] + (wide ? 0 : .9 * A[i] + .7 * T[i] + (x.src ? 1.6 * Math.exp(-(n - x.at) / 12) : 0)) - .35 * same - .5 * rep;
    x.fit = T[i]; if (s > top) { top = s; best = i; }
  });
  return best;
}
/* Части одной истории: что ещё не отмечено, по дате выхода */
const left = (ch, has, day) => ch.parts.filter(m => m.poster_path && !m.adult && m.release_date && m.release_date <= day && !has(m.id));
/* Первую часть не смотрел и других тоже: продолжения сейчас не показываем. Приквелы и ранние части остаются */
const later = (ch, id, seen) => { if (ch.parts.some(m => seen(m.id))) return []; const i = ch.parts.findIndex(m => m.id === id); return i < 0 ? [] : ch.parts.slice(i + 1).map(m => m.id); };
const title = s => String(s || '').replace(/\s*[([]?\s*(коллекция|коллекция фильмов|collection)\s*[)\]]?\s*$/i, '').trim();
const api = { habits, affinity, pick, left, later, title };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WMSwipe = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
