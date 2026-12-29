/* Сериалы. В дневнике у сериала отрицательный номер: -(номер TMDB), поэтому с фильмами он не путается.
   Здесь запись TMDB о сериале приводится к виду фильма, чтобы алгоритм, дневник и свайпы работали без изменений */
(function (root) {
'use strict';
const MAP = { 10759: [28, 12], 10762: [10751], 10765: [878, 14], 10766: [18, 10749], 10768: [10752] }, BAN = [10763, 10764, 10767];   // новости, реалити и ток-шоу не советуем
const TO = { 28: 10759, 12: 10759, 14: 10765, 878: 10765, 10752: 10768, 36: 10768, 53: 80, 27: 9648, 10749: 18, 10402: 18, 10751: '10751|10762' };
const uniq = a => [...new Set(a)];
function norm(m) {
  const g = m.genre_ids || (m.genres || []).map(x => x.id), run = (m.episode_run_time || []).filter(Boolean).sort((a, b) => a - b);
  const o = { ...m, id: -m.id, title: m.name || m.original_name, original_title: m.original_name, release_date: m.first_air_date || '', genre_ids: uniq(g.flatMap(x => MAP[x] || (BAN.includes(x) ? [] : [x]))), ban: g.some(x => BAN.includes(x)) };
  o.credits = { cast: [], crew: [], ...(m.credits || {}) };
  if (m.number_of_seasons != null) { o.runtime = run[run.length >> 1] || (m.last_episode_to_air || {}).runtime || null; o.release_dates = { results: ((m.content_ratings || {}).results || []).map(r => ({ iso_3166_1: r.iso_3166_1, release_dates: [{ certification: r.rating }] })) }; }
  return o;
}
/* s сезонов, e серий, min минут в серии, end закончен, h часов на весь сериал */
const info = m => m.number_of_seasons == null ? null : { s: m.number_of_seasons, e: m.number_of_episodes || 0, min: m.runtime || 0, end: m.status === 'Ended', off: m.status === 'Canceled', h: (m.number_of_episodes || 0) * (m.runtime || 45) / 60 };
const EP = { short: [1, 35], hour: [36, 80] }, SIZE = { few: [0, 10], weeks: [10, 35], long: [35, 1e9] };
const fit = (i, q) => !!i && !(q.done && !i.end) && (!EP[q.ep] || (i.min >= EP[q.ep][0] && i.min <= EP[q.ep][1])) && (!SIZE[q.size] || (i.e > 0 && i.h > SIZE[q.size][0] && i.h <= SIZE[q.size][1]));
/* Тот же план запросов, что у фильмов, но в разделе сериалов. Голосов у сериалов меньше, поэтому пороги ниже */
const VOTES = { 1000: 300, 1500: 500, 150: 60, 50: 20 };
function plan(P, q) {
  const kids = q.company === 'kids', out = P.map(b => {
    if (b.path.includes('trending')) return { ...b, path: b.path.replace('/movie/', '/tv/') };
    const o = { include_adult: false, sort_by: b.q.sort_by, with_genres: kids ? '10751|10762|16' : uniq(String(b.q.with_genres).split('|').flatMap(x => String(TO[x] || x).split('|'))).join('|') };
    const no = [...BAN, ...((q.veto || []).includes('anim') ? [16] : []), ...(kids ? [80, 10768] : [])]; o.without_genres = no.join(',');
    for (const k of ['vote_count.gte', 'vote_count.lte']) if (b.q[k]) o[k] = VOTES[b.q[k]] || b.q[k];
    if (b.q['primary_release_date.gte']) o['first_air_date.gte'] = b.q['primary_release_date.gte'];
    if (EP[q.ep]) { o['with_runtime.gte'] = EP[q.ep][0]; o['with_runtime.lte'] = EP[q.ep][1]; }
    if (q.done) o.with_status = 3;
    return { ...b, path: '/discover/tv', q: o };
  });
  /* Короткие сериалы чаще всего мини-сериалы, их добираем отдельно */
  if (q.size === 'few') { const f = out[0]; out.push({ bucket: 'мини', path: f.path, q: { ...f.q, with_type: 2, 'vote_count.gte': 60 }, pages: 4 }); }
  return out;
}
const api = { norm, info, fit, plan, BAN };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WMSeries = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
