/* Подборки. Это не чужие готовые списки: каждая собирается запросом к TMDB по оценкам зрителей и числу голосов.
   Поля: id, e значок, h цвет, t название, n сколько, tv, q запрос; у сотни свои правила в mix */
(function () {
'use strict';
const { tr, decade } = window.WMI18n;
const top = (votes, o = {}) => ({ sort_by: 'vote_average.desc', 'vote_count.gte': votes, ...o });
const years = (a, b, tv) => ({ [(tv ? 'first_air_date' : 'primary_release_date') + '.gte']: a + '-01-01', [(tv ? 'first_air_date' : 'primary_release_date') + '.lte']: b + '-12-31' });
const F = (id, e, h, t, q, n = 30) => ({ id, e, h, t, q, n }), S = (id, e, h, t, q, n = 30) => ({ ...F(id, e, h, t, q, n), tv: true });
const ago = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const GROUPS = [
  [tr('Главное'), [F('f100', '🏆', 45, tr('100 фильмов, которые стоит увидеть'), null, 100), S('s50', '👑', 285, tr('50 сериалов, которые стоит увидеть'), top(1000), 50)]],
  [tr('Под случай'), [
    F('new', '✨', 340, tr('Удачные новинки'), top(400, { 'primary_release_date.gte': ago(540) })),
    F('gem', '💎', 185, tr('Мало кто видел, а зря'), top(200, { 'vote_count.lte': 900 })),
    F('short', '⏱️', 160, tr('Короче полутора часов'), top(1000, { 'with_runtime.gte': 60, 'with_runtime.lte': 90 })),
    F('epic', '🏔️', 215, tr('Большое кино, дольше 2,5 часов'), top(1500, { 'with_runtime.gte': 150 })),
    F('kids', '🧸', 35, tr('С детьми'), top(1500, { with_genres: '10751', certification_country: 'US', 'certification.lte': 'PG' })),
    F('duo', '💞', 330, tr('Для двоих'), top(1000, { with_genres: '10749,35' }))]],
  [tr('По годам'), [[2020, 1200], [2010, 3000], [2000, 2500], [1990, 2000], [1980, 1200], [1970, 700]].map(([d, v], i) => F('d' + d, '📅', 200 + i * 24, tr('Лучшее:') + ' ' + decade(d), top(v, years(d, d + 9)))).concat(F('old', '🎞️', 30, tr('Классика до 1970 года'), top(400, years(1900, 1969))))],
  [tr('По жанрам'), [[35, '😂', 48, tr('Комедии'), 2000], [53, '🔪', 0, tr('Триллеры'), 2500], [27, '👻', 275, tr('Ужасы'), 1200], [878, '🚀', 230, tr('Фантастика'), 2500], [14, '🐉', 260, tr('Фэнтези'), 2000], [9648, '🕵️', 170, tr('Детективы'), 1200], [80, '🚔', 210, tr('Криминал'), 2000], [10749, '🌹', 340, tr('Мелодрамы'), 1500], [16, '🎨', 320, tr('Мультфильмы'), 2000], [10752, '🎖️', 90, tr('Военные'), 800], [10402, '🎵', 300, tr('Музыкальные'), 500], [99, '🌍', 140, tr('Документальные'), 200]].map(([g, e, h, t, v]) => F('g' + g, e, h, t, top(v, { with_genres: g })))],
  [tr('По странам'), [['KR', '🇰🇷', 220, tr('Корея'), 300], ['JP', '🇯🇵', 350, tr('Япония'), 500], ['FR', '🇫🇷', 215, tr('Франция'), 500], ['IT', '🇮🇹', 140, tr('Италия'), 400], ['IN', '🇮🇳', 28, tr('Индия'), 200], ['TR', '🇹🇷', 0, tr('Турция'), 60], ['SU', '🎬', 5, tr('Советское кино'), 40], ['UZ', '🇺🇿', 185, tr('Узбекистан'), 1]].map(([c, e, h, t, v]) => F('c' + c, e, h, t, { ...top(v, { with_origin_country: c }), ...(c === 'UZ' ? { sort_by: 'vote_count.desc' } : {}) }))],
  [tr('Сериалы'), [
    S('mini', '🌙', 265, tr('Мини-сериалы на пару вечеров'), top(200, { with_type: 2 })), S('sfun', '😂', 48, tr('Комедийные сериалы'), top(500, { with_genres: 35 })), S('scrime', '🚔', 210, tr('Криминальные сериалы'), top(400, { with_genres: 80 })),
    S('ssci', '🚀', 230, tr('Фантастика и фэнтези'), top(600, { with_genres: 10765 })), S('anime', '⛩️', 350, tr('Аниме'), top(400, { with_genres: 16, with_original_language: 'ja' })), S('dorama', '🌸', 325, tr('Корейские дорамы'), top(100, { with_genres: 18, with_origin_country: 'KR' })),
    S('turk', '🧿', 200, tr('Турецкие сериалы'), top(30, { with_origin_country: 'TR' })), S('sdone', '✅', 150, tr('Уже закончены, можно смотреть залпом'), top(800, { with_status: 3 }))]]];
const ALL = GROUPS.flatMap(g => g[1]);
/* Сотня: сначала места для кино не на английском, потом каждому десятилетию своя доля. Иначе в топе были бы почти одни американские фильмы последних лет */
const LANGS = [['ja', 5, 800], ['ko', 4, 600], ['fr', 5, 800], ['it', 5, 500], ['ru', 4, 100], ['es', 3, 500], ['de', 3, 500], ['hi', 2, 300], ['sv', 1, 300], ['fa', 1, 200]];
const DEC = [[1900, 1959, 11, 500], [1960, 1969, 9, 800], [1970, 1979, 11, 1000], [1980, 1989, 13, 2000], [1990, 1999, 18, 3000], [2000, 2009, 17, 4000], [2010, 2019, 14, 5000], [2020, 2099, 7, 2500]];
function mix(byLang, byDec) {
  const out = new Map(), at = m => DEC.findIndex(d => { const y = +(m.release_date || '').slice(0, 4); return y >= d[0] && y <= d[1]; }), cnt = DEC.map(() => 0);
  const add = m => { const i = at(m); if (i < 0 || out.has(m.id) || cnt[i] >= DEC[i][2]) return false; out.set(m.id, m); cnt[i]++; return true; };
  LANGS.forEach((l, i) => { let n = 0; for (const m of byLang[i] || []) if (n < l[1] && add(m)) n++; });
  DEC.forEach((d, i) => { for (const m of byDec[i] || []) add(m); });
  for (let j = 0; j < 40 && out.size < 100; j++) for (const L of byDec) if (L && L[j] && out.size < 100) out.set(L[j].id, L[j]);   // если десятилетию не хватило, добираем лучшими
  return [...out.values()].sort((a, b) => b.vote_average - a.vote_average);
}
/* get(путь, запрос) отдаёт ответ TMDB, norm приводит сериал к виду фильма, ban это новости и ток-шоу */
async function load(c, get, norm, ban) {
  const path = c.tv ? 'discover/tv' : 'discover/movie', run = (q, n) => Promise.all(Array.from({ length: n }, (_, i) => get(path, { include_adult: false, ...q, page: i + 1 }).then(r => r.results || []))).then(R => R.flat());
  if (c.id === 'f100') { const [L, D] = await Promise.all([Promise.all(LANGS.map(([l, , v]) => run(top(v, { with_original_language: l }), 1))), Promise.all(DEC.map(([a, b, , v]) => run(top(v, years(a, b)), 2)))]); return mix(L, D); }
  const R = (await run(c.tv ? { ...c.q, without_genres: ban.join(',') } : c.q, Math.ceil(c.n / 20) + (c.tv ? 1 : 0))).map(m => c.tv ? norm(m) : m), seen = new Set();
  return R.filter(m => !m.ban && !m.adult && !seen.has(m.id) && seen.add(m.id)).slice(0, c.n);
}
window.WMLists = { GROUPS, ALL, load, mix, LANGS, DEC };
})();
