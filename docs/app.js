/* WatchMood: мини-приложение Telegram. Алгоритм в engine.js, экспорт в export.js */
(function () {
'use strict';
const W = window.WatchMood, X = window.WMExport, T = window.WMSeries, E = window.WMEps, C = window.WMLists, { tr, pl, lang, dec, decade } = window.WMI18n, TL = lang === 'en' ? 'en' : 'ru', tg = window.Telegram && window.Telegram.WebApp, API = window.WM_API;
const $ = id => document.getElementById(id), main = $('main'), over = $('over');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const pad2 = n => String(n).padStart(2, '0'), dstr = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, today = () => dstr(new Date());
const ic = window.WMIcon;
const buzz = k => { try { tg.HapticFeedback.impactOccurred(k || 'light'); } catch {} };
let tt; const toast = s => { $('toast').textContent = s; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); };

/* ───────── Память: телефон + сервер ───────── */
const uid = tg && tg.initDataUnsafe && tg.initDataUnsafe.user ? tg.initDataUnsafe.user.id : 0, KEY = 'wm.' + uid + '.';
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} } };
let me, films = new Map(), profileAt = 0, info = { code: '', invited: 0, bot: 'watchmood_app_bot' };
let dirty = { films: [], profile: false, answered: [] }, sending = false, timer, wiped = false;
const revive = p => p && W.memory.load({ getItem: () => JSON.stringify(p) });
const local = () => { ls.set('films', [...films.values()]); ls.set('dirty', dirty); };
async function api(path, o = {}) {
  const r = await fetch(API + '/api/' + path, { ...o, headers: { Authorization: 'tma ' + tg.initData, ...(o.body && !(o.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...o.headers } });
  if (!r.ok) { const e = await r.json().catch(() => ({})); throw Object.assign(Error(e.error || 'http ' + r.status), { status: r.status }); }
  return r.json();
}
const post = (p, b) => api(p, { method: 'POST', body: JSON.stringify(b) });
function saveMe() { profileAt = Date.now(); dirty.profile = true; ls.set('me', { p: me, at: profileAt }); later(); }
function later() { ls.set('dirty', dirty); clearTimeout(timer); timer = setTimeout(flush, 1500); }
async function flush() {
  if (sending || wiped || !(dirty.films.length || dirty.profile || dirty.answered.length)) return;
  sending = true;
  const ids = dirty.films.slice(0, 50), ans = dirty.answered.slice(0, 50), at = profileAt, was = JSON.stringify(ids.map(i => films.get(i) || null));
  try {
    await post('sync', { profile: dirty.profile ? me : undefined, profileAt: at, films: ids.map(i => films.get(i) || { id: i }), answered: ans, lang: me.lang || lang });
    const same = JSON.parse(was).map((x, k) => JSON.stringify(x) === JSON.stringify(films.get(ids[k]) || null));
    dirty.films = dirty.films.filter(i => { const k = ids.indexOf(i); return k < 0 || !same[k]; });
    dirty.answered = dirty.answered.filter(i => !ans.includes(i));
    if (at === profileAt) dirty.profile = false;
    ls.set('dirty', dirty); $('sync').textContent = '';
    if (dirty.films.length || dirty.profile) later();
  } catch (e) { $('sync').textContent = e.status === 401 ? tr('Открой приложение заново') : tr('Нет связи, сохраню позже'); clearTimeout(timer); if (e.status !== 401) timer = setTimeout(flush, 15000); }
  sending = false;
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
/* Запись о фильме: status seen | want | no, остальное по желанию */
function put(f, patch) {
  const old = films.get(f.id), n = { ...f, ...(old || {}), ...patch, id: f.id };
  if (!old) n.added = Date.now();
  for (const k in n) if (n[k] === '' || n[k] === null || n[k] === false || n[k] === undefined) delete n[k];
  if (n.status !== 'want' || !old || old.status !== 'want') delete n.q;   // место в очереди есть только у «Хочу посмотреть»
  if (n.status !== 'seen') for (const k of ['st', 'sn', 'ep', 'nx', 'wn', 'en', 'air', 'lw']) delete n[k];   // ход сериала есть только у дневника
  if (n.status) films.set(f.id, n); else films.delete(f.id);
  if (!dirty.films.includes(f.id)) dirty.films.push(f.id);
  local(); later();
  return n;
}
const putBack = (id, old) => { if (old) films.set(id, old); else films.delete(id); if (!dirty.films.includes(id)) dirty.films.push(id); local(); later(); };
const list = s => [...films.values()].filter(f => f.status === s);

/* ───────── TMDB через наш сервер ───────── */
const memo = new Map(); let busy = 0; const wait = [];
async function tm(path, q = {}) {
  const u = path + '?' + new URLSearchParams({ ...q, language: TL === 'en' ? 'en-US' : 'ru-RU' });
  if (memo.has(u)) return memo.get(u);
  const p = (async () => { if (busy >= 8) await new Promise(r => wait.push(r)); busy++; try { return await api('tmdb/' + u); } finally { busy--; wait.length && wait.shift()(); } })();
  memo.set(u, p); p.catch(() => memo.delete(u));
  return p;
}
const isTv = f => f.id < 0;
const detail = id => id < 0 ? tm('tv/' + -id, { append_to_response: 'credits,keywords,content_ratings' }).then(T.norm) : tm('movie/' + id, { append_to_response: 'credits,keywords,release_dates' });
/* Фильмы и сериалы вместе или по отдельности: '' | film | tv. Переключатель виден, когда есть хотя бы один сериал */
let kd = ''; const ofKind = (f, k = kd) => !k || (k === 'tv') === isTv(f);
const kinds = (k = kd) => [...films.values()].some(f => isTv(f) && f.status !== 'no') ? `<div class="chips" role="group" aria-label="${tr('Что показать')}">${[['', tr('Всё')], ['film', `${ic('film')} ${tr('Фильмы')}`], ['tv', `${ic('tv')} ${tr('Сериалы')}`]].map(([v, t]) => `<button class="chip" data-kd="${v}" aria-pressed="${k === v}">${t}</button>`).join('')}</div>` : '';
const about = i => `${pl(i.s, 'сезон', 'сезона', 'сезонов')}${i.min ? ` · ${tr('серия')} ${i.min} ${tr('мин')}` : ''} · ${i.end ? tr('закончен') : i.off ? tr('закрыт досрочно') : tr('ещё выходит')}`;
const some = async L => { const r = await Promise.allSettled(L), ok = r.filter(x => x.status === 'fulfilled').map(x => x.value); if (!ok.length && L.length) throw r[0].reason; return ok; };
const card = m => ({ l: TL, s: m.number_of_seasons || undefined, id: m.id, t: m.title || m.original_title, o: m.original_title, y: +(m.release_date || '').slice(0, 4) || undefined, p: m.poster_path || undefined, g: m.genre_ids || (m.genres || []).map(g => g.id) });
const asTmdb = f => ({ id: f.id, title: f.t, original_title: f.o, release_date: f.y ? f.y + '-01-01' : '', genre_ids: f.g || [], poster_path: f.p });
function certAge(m, age) {
  const R = ((m.release_dates || {}).results || []), get = c => ((R.find(r => r.iso_3166_1 === c) || {}).release_dates || []).map(x => x.certification).find(Boolean);
  const ru = parseInt(get('RU')), us = { G: 0, PG: 6, 'PG-13': 12, R: 16, 'NC-17': 18, 'TV-Y': 0, 'TV-G': 0, 'TV-Y7': 6, 'TV-PG': 6, 'TV-14': 14, 'TV-MA': 18 }[get('US')];
  return Number.isFinite(ru) ? ru : us ?? age;
}
const eng = (m, trend) => { const f = W.fromTmdb(m, trend); f.age = certAge(m, f.age); f.card = card(m); if (m.id < 0) f.tv = T.info(m); return f; };
const img = (p, t, w = 'w342') => p ? `<img class="im" loading="lazy" alt="" src="https://image.tmdb.org/t/p/${w}${esc(p)}" data-t="${esc(t)}">` : `<span class="im">${esc(t)}</span>`;
document.addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG') { const s = document.createElement('span'); s.className = 'im'; s.textContent = i.dataset.t || ''; i.replaceWith(s); } }, true);

/* ───────── Оценки учат алгоритм ───────── */
const unlearn = id => { me.log = me.log.filter(l => l.id !== id); };
function learn(f) {
  me.rated ||= {};
  const r = f.status === 'seen' ? f.rating || 0 : 0;
  if ((me.rated[f.id] || 0) === r) return false;
  if (!r) { unlearn(f.id); delete me.rated[f.id]; return true; }
  me.rated[f.id] = r;
  const y = r >= 8 ? 2.35 : r <= 4 ? 1.25 : 1.75 + (r - 5) * .15, l = me.log.find(x => x.id === f.id);
  if (l) l.y = y;
  else { const t = { m: me.m, log: [], seen: [] }; W.love(t, [W.fromTmdb(asTmdb(f))], []); me.log.push({ ...t.log[0], y }); me.log = me.log.slice(-200); }
  return true;
}
const setFilm = (f, patch) => { const n = put(f, patch); if (learn(n)) saveMe(); return n; };

/* ───────── Слои и кнопка «Назад» ───────── */
const badge = f => f.rating ? `<i>${f.rating}</i>` : f.st === 'now' ? `<i>${ic('play')}</i>` : f.fav ? `<i>${ic('fullheart', 'full')}</i>` : '';
const tile = f => `<button class="ps" data-open="${f.id}" aria-label="${esc(f.t)}${f.rating ? ', ' + f.rating : ''}">${img(f.p, f.t, 'w185')}${badge(f)}</button>`;
const layers = [];
function back() { const l = layers.pop(); if (!l) return; l.close && l.close(); const t = layers[layers.length - 1]; if (t) { t.draw(); over.scrollTop = t.y || 0; } else { over.hidden = true; over.innerHTML = ''; document.body.style.overflow = ''; draw(); } btn(); }
function open(l) { layers.push(l); over.hidden = false; document.body.style.overflow = 'hidden'; l.draw(); over.scrollTop = 0; btn(); }
function btn() { const h = !layers.length && atHome(); $('hnav').hidden = h || $('nav').hidden; document.body.classList.toggle('athome', h || $('nav').hidden); try { tg.BackButton[h ? 'hide' : 'show'](); } catch {} }
const paint = (html, cls = '') => { over.className = cls; over.innerHTML = html; };
/* «Назад» и «Домой» стоят наверху каждой страницы и не уезжают при прокрутке */
const nav2 = (done = '') => `<div class="nav2"><button data-do="back">${ic('left')} ${tr('Назад')}</button><button data-do="home">${ic('home')} ${tr('Домой')}</button>${done ? `<button class="go" data-do="back">${done}</button>` : ''}</div>`;
const topBar = (t, done) => `${nav2(done)}${t ? `<h2 class="ttl">${esc(t)}</h2>` : ''}`;
let home = false; const atHome = () => tab === 'pick' && (home || (!quiz && !result));
function goHome() { closeAll(); tab = 'pick'; home = true; wipe = false; noFind(); draw(); window.scrollTo(0, 0); }
/* Пока идёт подбор, человек может уйти на другую страницу: поверх неё ничего не рисуем */
const show = html => { if (tab === 'pick' && !home) { main.innerHTML = html; btn(); } };
/* Цвет и значок вместе с текстом: вариант узнаётся, даже если цвет не различается */
const ICO = { head: { fresh: [ic('sun'), 45], ok: [ic('cloudsun'), 200], mush: [ic('fog'), 260] }, goal: { exhale: [ic('calm'), 165], laugh: [ic('laugh'), 45], feel: [ic('heart'), 330], drive: [ic('zap'), 15], nerve: [ic('ghost'), 275], think: [ic('think'), 215], escape: [ic('rocket'), 245], none: [ic('dice'), 100] },
  company: { solo: [ic('solo'), 215], duo: [ic('duo'), 335], friends: [ic('friends'), 35], kids: [ic('kids'), 150] }, time: { short: [ic('timer'), 170], normal: [ic('film'), 215], any: [ic('moon'), 265] }, kind: { film: [ic('film'), 355], tv: [ic('tv'), 215] }, ep: { short: [ic('timer'), 170], hour: [ic('tv'), 215], any: [ic('dice'), 100] }, size: { few: [ic('moon'), 265], weeks: [ic('cal'), 35], long: [ic('mount'), 185], any: [ic('dice'), 100] }, fresh: { 1: [ic('flame'), 15], 0: [ic('meh'), 215], '-1': [ic('gem'), 185] },
  veto: { blood: [ic('drop'), 355], sad: [ic('sad'), 215], scary: [ic('ghost'), 275], brainy: [ic('puzzle'), 165], old: [ic('tape'), 35], anim: [ic('palette'), 320] } };
const face2 = (step, k) => { const [e, h] = (ICO[step] || {})[k] || ['', 230]; return { cls: 'opt c', st: `style="--h:${h}"`, e: `<i class="e" aria-hidden="true">${e}</i>` }; };

/* ───────── Контекст вечера ───────── */
const CITY = { '': [tr('Не выбран')], tas: [tr('Ташкент'), 41.3], sam: [tr('Самарканд'), 39.7], ala: [tr('Алматы'), 43.2], ast: [tr('Астана'), 51.2], fru: [tr('Бишкек'), 42.9], dyu: [tr('Душанбе'), 38.6], msk: [tr('Москва'), 55.8], spb: [tr('Санкт-Петербург'), 59.9], kzn: [tr('Казань'), 55.8], ekb: [tr('Екатеринбург'), 56.8], nsk: [tr('Новосибирск'), 55], vvo: [tr('Владивосток'), 43.1], msq: [tr('Минск'), 53.9], evn: [tr('Ереван'), 40.2], tbs: [tr('Тбилиси'), 41.7], bak: [tr('Баку'), 40.4] };
function ctx() {
  const n = new Date(), h = n.getHours(), d = n.getDay(), o = { now: +n, hour: h, weekend: d === 0 || d === 6 || (d === 5 && h >= 17) }, c = CITY[me.city || ''];
  if (c && c[1]) { const doy = (n - new Date(n.getFullYear(), 0, 0)) / 864e5, dec = -.409 * Math.cos(6.2832 * (doy + 10) / 365), x = -Math.tan(c[1] * Math.PI / 180) * Math.tan(dec); o.daylight = 24 / Math.PI * Math.acos(Math.max(-1, Math.min(1, x))); }
  return o;
}

/* ───────── Вопросы ───────── */
const MOODQ = [{ k: 'kind', q: tr('Фильм или сериал?'), o: [['film', tr('Фильм')], ['tv', tr('Сериал')]] }, { k: 'pad' }, { k: 'head', q: tr('Голова сейчас'), o: [['fresh', tr('Свежая')], ['ok', tr('Так себе')], ['mush', tr('Каша')]] },
  { k: 'goal', q: tr('После просмотра хочу…'), o: Object.entries(W.GOALS).map(([k, g]) => [k, k === 'none' ? tr('Не знаю, удиви') : tr(g.name)]) },
  { k: 'company', q: tr('С кем смотришь?'), o: Object.entries(W.COMPANY).map(([k, t]) => [k, tr(t)]) },
  { k: 'time', only: 'film', q: tr('Сколько есть времени?'), o: [['short', tr('До 1 ч 40 мин')], ['normal', tr('Около двух часов')], ['any', tr('Хоть вся ночь')]] },
  { k: 'ep', only: 'tv', q: tr('Какая длина серии?'), o: [['short', tr('До 35 минут')], ['hour', tr('Около часа')], ['any', tr('Без разницы')]] },
  { k: 'size', only: 'tv', q: tr('Насколько большой сериал?'), o: [['few', tr('На пару вечеров')], ['weeks', tr('На пару недель')], ['long', tr('Надолго')], ['any', tr('Без разницы')]] },
  { k: 'fresh', q: tr('Что интереснее?'), o: [[1, tr('То, о чём все говорят')], [0, tr('Без разницы')], [-1, tr('Находка, о которой мало кто знает')]] },
  { k: 'veto', q: tr('Чего сегодня точно не надо?') }];
/* Известные фильмы разных жанров для знакомства, номера TMDB */
const LOVE = [27205, 13, 77338, 603, 597, 194, 155, 129, 550, 313369, 496243, 120, 278, 18785, 419430, 120467, 157336, 771, 38, 76341, 680, 671, 546554, 497];
let tab = 'pick', quiz = null, result = null, pool = [], shown = [], t0 = 0, run = 0;
const FINE_MAX = 8;   // больше уточнений за вечер не задаём
/* Общие счётчики без привязки к ответам: каждый шаг вечера считается один раз */
const ev = (k, i = '') => { const q = quiz || {}, s = q.ev ||= {}; if (s[k + i]) return; s[k + i] = 1; post('event', { k }).catch(() => {}); };
const known = () => W.traitQuota(me) === 0 && !!me.loved;
const eve = (kind, ask) => MOODQ.filter(s => s.k === 'kind' ? ask : !s.only || s.only === kind);
/* Для алгоритма у сериала «время не важно»: длину серии и размер проверяем сами по карточке */
const em = m => m.kind === 'tv' ? { ...m, time: 'any' } : m;
/* Настроение на вечер: ответы живут 6 часов после теста и хранятся в профиле, поэтому доступны на всех страницах и устройствах */
const tonight = () => me.tonight && Date.now() - me.tonight.at < 6 * 36e5 ? me.tonight : null;
const atTime = x => x && x.at ? ` ${tr('в')} ${new Date(x.at).toTimeString().slice(0, 5)}` : '';
function reuse(source, only) {
  const x = tonight(), w = source ? srcFilms(source) : [], has = k => w.some(f => ofKind(f, k)); let kind = only || x.mood.kind || 'film'; if (source && !has(kind)) kind = kind === 'tv' ? 'film' : 'tv';
  const mood = { time: 'any', ep: 'any', size: 'any', ...JSON.parse(JSON.stringify(x.mood)), kind };
  result = null; shown = []; pool = []; home = false; tab = 'pick';
  quiz = { kind: 'eve', source, steps: eve(kind, false), mood, undo: [], enough: true, saved: true, reuse: x.at || 1, ev: { eve_done: 1 } }; quiz.i = quiz.steps.length - 1;
  draw.tabs(); window.scrollTo(0, 0); next(); btn();
}
function startQuiz(kind, source, only) {
  run++; home = false; result = null; shown = []; pool = [];
  const intro = [...Array(kind === 'more' ? Math.min(5, W.ITEMS.length - Object.keys(me.asked).length) : W.traitQuota(me)).fill({ k: 'trait' }), ...(me.loved || kind === 'more' ? [] : [{ k: 'love' }])];
  if (source && !only) { const w = srcFilms(source); only = !w.some(isTv) ? 'film' : w.every(isTv) ? 'tv' : ''; }
  quiz = { kind, source, steps: kind === 'more' ? intro : [...intro, ...eve(only || 'film', !only)], i: 0, mood: { kind: only || 'film', veto: [], fine: {} }, undo: [] };
  if (!quiz.steps.length) quiz = null;
  tab = 'pick'; draw(); window.scrollTo(0, 0);
}
const snap = () => { quiz.undo.push(JSON.stringify({ i: quiz.i, mood: quiz.mood, n: quiz.steps.length, me: quiz.steps[quiz.i].k === 'trait' || quiz.steps[quiz.i].k === 'love' ? me : null })); };
function undoQuiz() { const u = JSON.parse(quiz.undo.pop()); quiz.i = u.i; quiz.mood = u.mood; quiz.steps.length = u.n; if (u.me) { me = { ...u.me, lists: me.lists, tonight: me.tonight }; saveMe(); } run++; draw(); }
const failed = () => `<div class="hero"><h2>${tr('Не получилось загрузить фильмы')}</h2><p>${tr('Проверь интернет и попробуй ещё раз. Ответы сохранились.')}</p><button class="go" data-do="retry">${tr('Повторить')}</button></div>`;
async function next() {
  const q = quiz; q.i++; q.err = false;
  if (q.i < q.steps.length) return draw();
  if (q.kind === 'room') { quiz = null; home = true; draw(); openRoom(q.room); const L = layers[layers.length - 1]; try { await roomAnswer(q.room, q.mood); } catch (e) { oops(e); } if (layers[layers.length - 1] === L) { layers.pop(); openRoom(q.room); } return; }
  if (q.kind === 'more') { quiz = null; tab = 'self'; toast(tr('Профиль уточнён')); return draw(); }
  const my = ++run;
  try {
    if (!pool.length || q.fresh !== JSON.stringify({ ...q.mood, fine: 0 })) { show(`<p class="load">${q.mood.kind === 'tv' ? tr('Собираю сериалы под твоё настроение…') : tr('Собираю фильмы под этот вечер…')}</p>`); await loadPool(q); q.fresh = JSON.stringify({ ...q.mood, fine: 0 }); }
    if (my !== run) return;
    const f = q.enough ? null : W.nextFine(view(), pool, em(q.mood), ctx(), { skip: shown, max: FINE_MAX });
    if (f) { q.steps.push({ k: 'fine', q: f }); return draw(); }
    show(`<p class="load">${tr('Выбираю лучшие…')}</p>`);
    await finish(q, my);
  } catch (e) { if (my !== run) return; console.error(e); q.err = true; show(failed()); }
}
/* Профиль для подбора: просмотренное и «не моё» исключаются по дневнику */
const view = () => ({ ...me, seen: quiz && quiz.mood.again ? [...films.values()].filter(f => f.hide).map(f => f.id) : [...films.values()].filter(f => f.status === 'seen' || f.hide).map(f => f.id) });

/* ───────── Подбор ───────── */
const LIM = { short: 100, normal: 130 };
async function fetchPlan(q, only) {
  const tv = q.mood.kind === 'tv', base = W.tmdbPlan(me, em(q.mood), ctx()), map = new Map(), plan = (tv ? T.plan(base, q.mood) : base).filter(b => !only || b.bucket === only), now = today();
  const jobs = plan.flatMap(b => Array.from({ length: b.pages }, (_, i) => tm(b.path.slice(1), { ...b.q, page: i + 1 }).then(r => ({ b, r }))));
  const rank = { day: {}, week: {} }, all = [];
  for (const { b, r } of await some(jobs)) for (const [i, x] of (r.results || []).entries()) { const m = tv ? T.norm(x) : x; if (b.path.includes('/day')) rank.day[m.id] = i + 1; if (b.path.includes('/week')) rank.week[m.id] = i + 1; all.push(m); }
  for (const m of all) if (!map.has(m.id) && !m.adult && !m.ban && m.release_date && m.release_date <= now && (m.genre_ids || []).length) {
    const d = rank.day[m.id], w = rank.week[m.id], f = eng(m, d || w ? { day: d, week: w, size: 20 } : undefined);
    f.min = tv ? null : LIM[q.mood.time] || 100; if (q.mood.company === 'kids') f.age = Math.min(f.age, 12); map.set(m.id, f);   // уточнится по карточке фильма
  }
  return [...map.values()];
}
const fits = (f, q) => q.mood.kind !== 'tv' || T.fit(f.tv, q.mood);
async function loadPool(q) {
  if (q.source) { pool = (await some(srcFilms(q.source, q.mood.kind).slice(0, 200).map(f => detail(f.id)))).map(m => eng(m)); q.raw = pool; pool = pool.filter(f => fits(f, q)); return; }
  pool = await fetchPlan(q);
}
async function finish(q, my) {
  const tv = q.mood.kind === 'tv', M = em(q.mood);
  if (!q.source) {
    if (Object.values(q.mood.fine).some(Boolean)) { const have = new Set(pool.map(f => f.id)); for (const f of await fetchPlan(q, 'точные')) if (!have.has(f.id)) pool.push(f); }
    /* Размер сериала виден только в его карточке, поэтому проверяем больше и добираем, пока не наберётся запас */
    for (let turn = 0; turn < (tv ? 3 : 1); turn++) {
    const r = W.recommend(view(), pool, M, ctx(), { skip: shown, seed: 1 }), top = (tv ? r.all.filter(c => !c.film.full).slice(0, 60) : r.all.slice(0, 30)).map(c => c.film);
    if (!top.length) break;
    for (const c of r.all.filter(c => c.trend > .2).slice(0, 8)) if (!top.includes(c.film)) top.push(c.film);
    const D = new Map((await some(top.filter(f => !f.full).map(f => detail(f.id)))).map(m => [m.id, m]));
    pool = pool.map(f => { const m = D.get(f.id); if (!m) return f; const n = eng(m, f.trend); n.full = true; return n; }).filter(f => !f.full || fits(f, q));
    if (my !== run || pool.filter(f => f.full && !shown.includes(f.id)).length >= 12) break;
    }
  } else q.raw.forEach(f => { f.full = true; });
  if (my !== run) return;
  ev('eve_done');
  const c = ctx(), base = pool.filter(f => f.full); let r = W.recommend(view(), base, M, c, { skip: shown }), loose = false;
  /* В небольшом списке может не найтись нужной длины. Тогда длину не учитываем, а «точно не надо» и просмотренное остаются в силе */
  if (q.source && !r.picks.length && !shown.length) { r = W.recommend(view(), q.raw, { ...M, time: 'any' }, c, { skip: shown }); loose = r.picks.length > 0; }
  if (!shown.length && !q.saved) { W.remember(me, q.mood, c); for (const h of Object.values(me.habits)) if (h.time) { delete h.time.undefined; if (!Object.keys(h.time).length) delete h.time; } q.saved = true; saveMe(); }
  if (!q.reuse) { me.tonight = { at: q.at ||= Date.now(), mood: q.mood }; saveMe(); }
  result = { loose, reuse: q.reuse, mood: q.mood, source: q.source, tv, again: !!q.mood.again, name: r.arch[0].name, picks: r.picks.map(p => ({ role: p.role, why: because(p, r), phi: p.phi.map(x => +x.toFixed(3)), x: p.film.x, g: p.film.g, min: p.film.min, tv: p.film.tv, vote: p.film.vote, card: p.film.card })) };
  shown.push(...r.picks.map(p => p.film.id));
  ls.set('last', { day: today(), result }); draw(); window.scrollTo(0, 0);
}
function because(c, r) {
  const T = r.target, f = c.film, hit = Object.keys(T.t).filter(k => T.w[k] >= .3 && Math.abs(T.t[k] - f.x[W.FI[k]]) <= 2 && f.x[W.FI[k]] >= 6).sort((a, b) => Math.abs(T.t[a] - f.x[W.FI[a]]) - Math.abs(T.t[b] - f.x[W.FI[b]])).slice(0, 3).map(k => tr(W.FNAMES[W.FI[k]]));
  const a = []; if (hit.length) a.push(`${tr('По настрою:')} ` + hit.join(', ') + '.'); if (c.phi[W.K.persona] > .08) a.push(tr('Подходит характеру.')); if (f.trend) a.push(f.trend.day ? `${tr('Сегодня №')}${f.trend.day} ${tr('в трендах TMDB.')}` : `${tr('На этой неделе №')}${f.trend.week} ${tr('в трендах TMDB.')}`);
  return a.join(' ') || tr(c.why) + '.';
}
async function choose(p) {
  const n = new Date(), late = n.getHours() < 5, due = new Date(n), tv = isTv(p.card); if (tv) due.setDate(due.getDate() + 3); else if (!late) due.setDate(due.getDate() + 1); due.setHours(late && !tv ? 14 : 12, 0, 0, 0);
  const evening = new Date(n); if (late) evening.setDate(evening.getDate() - 1);
  const send = async can => { if (!can) return toast(tr('Без разрешения писать бот не сможет спросить о фильме'));
    try { await post('ask', { film: p.card.id, title: p.card.t, day: dstr(evening), due: Math.floor(due / 1000), payload: { x: p.x, phi: p.phi, mood: { goal: result.mood.goal }, card: { t: p.card.t, o: p.card.o, y: p.card.y, p: p.card.p, g: p.card.g, s: p.card.s, added: Date.now() } } });
      if (result.chosen && result.chosen !== p.card.id) post('ask/cancel', { film: result.chosen }).catch(() => {});
      result.chosen = p.card.id; ls.set('last', { day: today(), result }); draw(); toast(tv ? tr('Приятного просмотра! Через 3 дня бот спросит, затянуло ли') : tr('Приятного просмотра! Завтра бот спросит, как фильм'));
    } catch { toast(tr('Нет связи, попробуй ещё раз')); } };
  const u = tg.initDataUnsafe.user || {};
  if (u.allows_write_to_pm || !tg.requestWriteAccess) return send(true);
  try { tg.requestWriteAccess(send); } catch { send(true); }
}

/* ───────── Экраны вкладок ───────── */
function draw() { draw.tabs();
  const a = document.activeElement, typing = a && a.id === 'find' && [a.value, a.selectionStart];   // обновление с сервера не должно сбивать набор
  ({ pick: drawPick, mine: drawMine, self: drawSelf })[tab](); btn();
  const el = typing && $('find'); if (el && sq) { el.value = typing[0]; el.focus({ preventScroll: true }); try { el.setSelectionRange(typing[1], typing[1]); } catch {} }
}
draw.tabs = () => {
  document.querySelectorAll('#nav button').forEach(b => { b.firstElementChild.innerHTML = ic({ pick: 'film', mine: 'book', self: 'solo' }[b.dataset.tab]); b.lastElementChild.textContent = { pick: tr('Подбор'), mine: tr('Моё кино'), self: tr('Я') }[b.dataset.tab]; });
  document.querySelectorAll('#nav button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('hnav').innerHTML = `<button data-do="back">${ic('left')} ${tr('Назад')}</button><button data-do="home">${ic('home')} ${tr('Домой')}</button>`;
};
/* ───────── Афиши ─────────
   Стена постеров на главной: сначала фильмы самого человека, потом то, что смотрят на этой неделе. Каждый день новый порядок */
let wallBusy = false;
const wallArt = () => { const day = Math.floor(Date.now() / 864e5), own = [...films.values()].filter(f => f.p && f.status !== 'no').sort((a, b) => Math.abs(a.id) * day % 997 - Math.abs(b.id) * day % 997).slice(0, 36).map(f => f.p), t = ls.get('wall') || []; if (own.length < 36 && t.length < 30) wallLoad(); return [...new Set([...own, ...t])].slice(0, 36); };
async function wallLoad() { if (wallBusy) return; wallBusy = true; try { const R = await some(['trending/movie/week', 'discover/movie'].map(p => tm(p, p[0] === 'd' ? { sort_by: 'vote_count.desc' } : {}))); ls.set('wall', R.flatMap(r => (r.results || []).map(m => m.poster_path)).filter(Boolean)); document.querySelectorAll('.wall:empty').forEach(el => { el.innerHTML = wallIn(); }); } catch {} }
/* Обложки едут тремя рядами навстречу друг другу. Ряд повторён дважды, чтобы шов не был виден; --t сохраняет место после перерисовки */
const wallIn = () => { const A = wallArt(); const n = A.length, line = r => Array.from({ length: 12 }, (_, i) => img(A[(r * Math.floor(n / 3) + i) % n], '', 'w185')).join('');
  return n ? `<div style="--t:-${Math.round(performance.now() / 1000)}s">${[0, 1, 2].map(r => `<p>${line(r).repeat(2)}</p>`).join('')}</div>` : ''; };
const wall = () => `<div class="wall" aria-hidden="true">${wallIn()}</div>`;
/* Три постера на плитке подборки: из загруженного состава, иначе один маленький запрос, когда плитка показалась на экране */
const artOf = c => { const x = colOf(c); return x ? x.L.map(r => r.c.p).filter(Boolean).slice(0, 3) : ls.get('art.' + c.id); };
const art3 = A => A.slice(0, 3).map(p => img(p, '', 'w185')).join('');
const artBox = c => { const A = artOf(c); setTimeout(seeArt); return `<span class="art" aria-hidden="true" ${A ? '' : `data-art="${c.id}"`}>${A ? art3(A) : ''}</span>`; };
const artEye = 'IntersectionObserver' in window ? new IntersectionObserver(E => E.forEach(async e => { if (!e.isIntersecting) return; const el = e.target, c = C.ALL.find(c => c.id === el.dataset.art); artEye.unobserve(el);
  try { const r = await tm(c.tv ? 'discover/tv' : 'discover/movie', { include_adult: false, ...(c.q || { sort_by: 'vote_average.desc', 'vote_count.gte': 9000 }), ...(c.tv ? { without_genres: T.BAN.join(',') } : {}), page: 1 }), A = (r.results || []).map(m => m.poster_path).filter(Boolean).slice(0, 3); ls.set('art.' + c.id, A); el.innerHTML = art3(A); } catch {} }), { rootMargin: '200px' }) : null;
const seeArt = () => { if (artEye) document.querySelectorAll('[data-art]:empty').forEach(el => artEye.observe(el)); };
/* Серии: отметки и расписание. Плитки видны всегда, даже если ни один сериал ещё не начат */
const TILES_TV = () => [['shows', 'tv', tr('Мои серии'), tr('Отметить, что посмотрел')], ['sched', 'cal', tr('Расписание'), tr('Когда выйдут новые серии')]];
const hubOf = A => `<div class="hub">${A.map(([k, i, t, s]) => `<button data-do="${k}"><i>${ic(i)}</i><b>${t}</b><small>${s}</small></button>`).join('')}</div>`;
const hub = () => hubOf([...TILES_TV(), ['together', 'duo', tr('Выбрать вместе'), tr('На двоих или компанию')], ['friends', 'friends', tr('Друзья'), tr('Совпадение вкусов и советы')], ['news', 'bell', tr('Новинки'), tr('Что вышло и что скоро')], ['guide', 'bot', tr('Киногид'), tr('Попроси своими словами')]]);
/* Поиск: один и тот же на главной и в «Моём кино» */
const finder = () => `<label class="find">${ic('search')}<input id="find" type="search" placeholder="${tr('Фильм, сериал, актёр или режиссёр')}" value="${esc(sq)}" aria-label="${tr('Фильм, сериал, актёр или режиссёр')}"></label><div id="found"></div>`;
const noFind = () => { sq = ''; found = null; folk = []; clearTimeout(st); };
function drawPick() {
  if (!home && quiz && !result) return drawQuiz();
  if (!home && result) return drawResult();
  const x = tonight(), going = quiz && !result && known();
  const n = Object.keys(me.asked).length;
  main.innerHTML = `<div class="pin">${finder().replace('<div id="found">', '</div><div id="found">')}` + (known() ? `<div class="hero lit">${wall()}<h2>${tr('Что посмотрим сегодня?')}</h2><p>${going ? tr('Ты начал отвечать на вопросы. Можно продолжить с того же места.') : x ? `${tr('Помню твоё настроение: ты отвечал')}${atTime(x)}. ${tr('Могу подобрать по тем же ответам, без вопросов.')}` : tr('Я тебя помню. Ответь на быстрые вопросы о вечере, их не больше 17.')}</p>${going || result ? `<button class="go wide" data-do="resume">${going ? tr('Продолжить') : tr('Показать последний подбор')}</button>` : ''}${x && !going ? `<div class="two2"><button class="${result ? 'sec' : 'go'}" data-reuse="film">${ic('film')} ${tr('Фильм')}</button><button class="${result ? 'sec' : 'go'}" data-reuse="tv">${ic('tv')} ${tr('Сериал')}</button></div>` : ''}<button class="${going || result || x ? 'sec' : 'go wide'}" data-do="start">${going ? tr('Начать заново') : x ? `${ic('redo')} ${tr('Настроение изменилось, ответить заново')}` : tr('Подобрать фильм или сериал')}</button>${list('want').length ? `<button class="sec" data-do="wantlist">${tr('Выбрать из моего списка (')}${list('want').length})</button>` : ''}</div>${shelf()}${hub()}${gift()}<button class="lists" data-do="lists"><span><b>${tr('Подборки')}</b><small>${tr('100 фильмов, которые стоит увидеть, и ещё десятки списков')}</small></span>${artBox(C.ALL[0])}</button>${brief()}`
    : `<div class="hero lit">${wall()}<h2>${tr('Фильм под твой характер и настроение')}</h2><p>${tr('Сначала знакомство: 25 быстрых вопросов о тебе, один раз. Отвечай не задумываясь. Можно прерваться, ответы сохранятся.')}</p>${langs()}<button class="go wide" data-do="start">${n ? tr('Продолжить') : tr('Познакомиться')}</button></div>${hub()}${brief()}`);
  drawFound();
}
/* Поддержка проекта: на главной и во вкладке «Я». Новичку до знакомства не показываем */
const gift = () => `<div class="gift"><h3>${ic('gift')} ${tr('Поддержать проект')}</h3><p class="sub">${tr('Всё в приложении бесплатно. Донат по желанию и ничего не открывает.')}</p><div class="sums">${[25, 50, 100, 250, 500].map(n => `<button data-gift="${n}">${ic('star')}<span>${n}</span></button>`).join('')}</div><p class="sub" style="font-size:14px">${tr('Создатель увидит твоё имя и сумму. Донатом ты принимаешь условия: команда /terms в чате с ботом. Вернуть можно 21 день: /paysupport.')}</p></div>`;
/* ───────── О приложении: полная страница и краткая версия для главной ───────── */
const brief = () => `<section class="brief"><h3>${tr('Что умеет WatchMood')}</h3><ul>${[['target', tr('Подбирает фильм или сериал под характер и настроение')], ['duo', tr('Находит, что посмотреть вдвоём или компанией')], ['book', tr('Помнит всё, что ты смотрел, и на какой серии ты остановился')], ['friends', tr('Сравнивает вкусы с друзьями')], ['bell', tr('Напоминает о новых сезонах и премьерах')], ['bot', tr('Понимает просьбы обычными словами')]].map(([i, t]) => `<li><span aria-hidden="true">${ic(i)}</span><span>${t}</span></li>`).join('')}</ul><button class="sec" data-do="about">${ic('info')} ${tr('Подробнее о приложении')}</button></section>`;
const FNS = () => [
  [tr('Найти, что посмотреть'), [
    ['target', tr('Подбор на вечер'), tr('Отвечаешь на быстрые вопросы о вечере и получаешь до пяти вариантов. У каждого написано, почему он подходит.')],
    ['search', tr('Поиск'), tr('Строка на главной и в «Моём кино» ищет фильмы, сериалы, актёров и режиссёров.')],
    ['moon', tr('Память о настроении'), tr('Ответы хранятся 6 часов. В это время можно подбирать ещё, в том числе из своего списка, без новых вопросов.')],
    ['bot', tr('Киногид'), tr('Напиши обычными словами, например «что-то как Интерстеллар, но легче». Работает в приложении и прямо в чате с ботом, до 20 вопросов в день.')],
    ['trophy', tr('Подборки'), tr('100 фильмов, которые стоит увидеть, лучшее по годам, жанрам и странам, а ещё сериалы. В каждой подборке видно, сколько ты уже посмотрел.')]]],
  [tr('Вместе с другими'), [
    ['duo', tr('Выбрать вместе'), tr('Позови по ссылке одного человека или компанию до восьми человек. Каждый отвечает на своём телефоне, а приложение находит то, что подойдёт всем и чего никто ещё не видел.')],
    ['friends', tr('Друзья'), tr('Процент совпадения вкусов, советы друга и фильмы, которые вы оба хотите посмотреть. Дружба включается только с согласия обоих.')],
    ['send', tr('Посоветовать'), tr('Любой фильм или сериал можно отправить другу или в любой чат прямо из карточки.')]]],
  [tr('Помнить и не пропускать'), [
    ['book', tr('Кинодневник'), tr('Всё, что ты посмотрел: даты, оценки, отзывы, комментарии и любимые фильмы. Десятки фильмов можно отметить свайпами за пару минут.')],
    ['tv', tr('Трекер серий'), tr('Ставишь галочки по сериям или сразу на весь сезон. Все сериалы собраны на странице «Мои серии», и видно, какая серия следующая.')],
    ['cal', tr('Расписание серий'), tr('По дням: когда выйдут серии твоих сериалов и что выходит из совсем новых.')],
    ['bell', tr('Новинки'), tr('Бот напишет, когда выйдет новый сезон твоего сериала, новая серия или фильм, которого ты ждёшь. Не чаще раза в день, лишнее можно выключить.')],
    ['mark', tr('Хочу посмотреть'), tr('Ты сам решаешь, что смотреть первым, а что потом. Рядом советы: фильмы и сериалы с самыми высокими оценками зрителей.')],
    ['folder', tr('Мои списки'), tr('Создавай свои списки под любой случай, подбирай из них под настроение и отправляй друзьям.')],
    ['chart', tr('Статистика и обмен'), tr('Твои итоги в цифрах и на картинке. Дневник можно отправить друзьям. Отзывы и комментарии попадут в него, только если ты сам их включишь.')],
    ['film', tr('Карточка фильма'), `${tr('Описание, хронология с приквелами и спин-оффами, актёры, съёмочная группа, похожие фильмы и кнопка «Смотреть», которая открывает поиск в браузере.')} ${tr('Нажми на актёра или режиссёра и увидишь всё, что он снял или где играл.')}${lang === 'en' ? '' : ' ' + tr('Там же есть совет, какую озвучку выбрать.')}`],
    ['msg', tr('Вопрос от бота'), tr('О выбранном фильме бот спросит на следующий день, о сериале через три дня. Твой ответ сделает следующие подборы точнее.')]]]];
function openAbout() {
  open({ draw() { paint(`${topBar()}<div class="hero lit abt">${wall()}<h2>WatchMood</h2><p>${tr('Подбирает фильмы и сериалы под твой характер и настроение и помнит всё, что ты смотрел.')}</p>${known() ? '' : langs()}</div>
  <h3 class="sec3">${tr('Что умеет WatchMood')}</h3>${FNS().map(([t, A]) => `<h4 class="fnt">${t}</h4><div class="fns">${A.map(([i, b, p]) => `<div class="fn"><span class="e" aria-hidden="true">${ic(i)}</span><div><b>${b}</b><p>${p}</p></div></div>`).join('')}</div>`).join('')}
  <h3 class="sec3">${tr('Как работает алгоритм')}</h3><ol class="steps"><li><b>${tr('Узнаёт характер')}</b><p>${tr('Ты один раз отвечаешь на 25 вопросов. По ним приложение определяет твой темперамент и черты характера. Результат можно посмотреть во вкладке «Я».')}</p></li><li><b>${tr('Спрашивает о вечере')}</b><p>${tr('Как ты себя чувствуешь, чего хочешь от просмотра, с кем смотришь и сколько есть времени. Потом задаёт до 8 уточняющих вопросов и каждый раз выбирает самый полезный для подбора.')}</p></li><li><b>${tr('Убирает лишнее')}</b><p>${tr('Не предлагает то, на что не хватит времени, и то, чего ты сегодня точно не хочешь. Уже просмотренное показывает, только если ты разрешил.')}</p></li><li><b>${tr('Сравнивает фильмы')}</b><p>${tr('Каждый фильм оценивается по десяти качествам: насколько он светлый, напряжённый, сложный, смешной и так далее. Важнее всего совпадение с настроением, затем с характером. Рейтинг и популярность влияют слабо.')}</p></li><li><b>${tr('Даёт разные варианты')}</b><p>${tr('Варианты разные: самый подходящий, близкий к нему, популярный сейчас и неожиданный.')}</p></li><li><b>${tr('Учится на оценках')}</b><p>${tr('Чем больше фильмов ты оценишь, тем меньше подбор зависит от теста и тем больше от твоего настоящего вкуса.')}</p></li><li><b>${tr('Учитывает каждого')}</b><p>${tr('Когда выбираете вместе, фильм оценивается для каждого отдельно. Выше стоят те, что подходят и тому, кому угодить сложнее всего.')}</p></li></ol>
  <h3 class="sec3">${tr('Бесплатно и лично')}</h3><p class="sub">${tr('Все функции бесплатные. Профиль видишь только ты. Из дневника друзьям, которых ты добавишь, видны процент совпадения, твои высокие оценки, любимые и общие фильмы. Отзывы и комментарии не видит никто. Удалить всё можно во вкладке «Я».')}</p>
  <button class="go wide" style="margin-top:26px" data-go>${known() ? tr('Перейти к подбору фильма') : n0() ? tr('Продолжить') : tr('Познакомиться')}</button>`); },
    click(b) { if (b.dataset.lang) { if (b.dataset.lang !== lang) ls.set('hello', 0); return setLang(b.dataset.lang); } if ('go' in b.dataset) { const k = known(); goHome(); if (!k) startQuiz('eve'); } } });
}
const n0 = () => Object.keys(me.asked).length;
function drawQuiz() {
  const s = quiz.steps[quiz.i], n = quiz.steps.length, m = quiz.mood; if (!s) { main.innerHTML = quiz.err ? failed() : `<p class="load">${tr('Выбираю лучшие…')}</p>`; return; }
  t0 = performance.now();
  /* Счётчик свой у каждой части. Уточнений заранее не посчитать: их от 4 до 8, поэтому полоса сразу рассчитана на 8 и назад не едет */
  const same = k => quiz.steps.filter(x => k(x.k)), at = k => quiz.steps.slice(0, quiz.i + 1).filter(x => k(x.k)).length;
  const isT = k => k === 'trait', isF = k => k === 'fine', isM = k => !['trait', 'love', 'fine', 'kind'].includes(k);
  const before = quiz.kind === 'more' || !isT(s.k) ? 0 : n0() - (at(isT) - 1);
  const [where, num] = isT(s.k) ? [tr('Знакомство'), `${before + at(isT)} ${tr('из')} ${before + same(isT).length}`] : s.k === 'love' ? [tr('Знакомство, последний шаг'), ''] : s.k === 'kind' ? [tr('Сегодняшний вечер'), ''] : isF(s.k) ? [tr('Последние уточнения'), `${at(isF)}, ${tr('максимум')} ${FINE_MAX}`] : [tr('Сегодняшний вечер'), `${at(isM)} ${tr('из')} ${same(isM).length}`];
  const all = quiz.kind === 'more' || quiz.kind === 'room' ? n : n - same(isF).length + FINE_MAX;
  let b = '', foot = '';
  if (s.k === 'trait') { const it = W.nextItem(me), o = [[1, tr(it.a)], [-1, tr(it.b)]]; if (it.id.charCodeAt(1) % 2) o.reverse();
    b = `<h2>${tr('Что больше про тебя обычно?')}</h2><div class="opts two">${o.map(([y, t]) => `<button class="opt c" style="--h:${y > 0 === o[0][0] > 0 ? 265 : 185}" data-y="${y}">${esc(t)}</button>`).join('')}<button class="opt alt" data-y="0">${tr('И то и то')}</button></div>`; }
  else if (s.k === 'love') { b = `<h2>${tr('Отметь фильмы, которые любишь')}</h2><p class="sub" style="margin-top:8px">${tr('Они сразу попадут в дневник и в любимые.')}</p><div class="posters" id="lv"><p class="sub">${tr('Загружаю…')}</p></div>`; foot = `<button class="go" data-do="loved">${tr('Дальше')}</button>`; drawLove(); }
  else if (s.k === 'pad') { let g = ''; for (let r = 2; r >= -2; r--) for (let c = -2; c <= 2; c++) { g += `<button data-v="${c / 2}" data-a="${r / 2}" style="background:${padCol(c, r)}" aria-label="${[tr('неприятно'), tr('скорее неприятно'), tr('нейтрально'), tr('скорее приятно'), tr('приятно')][c + 2]}, ${[tr('сил нет'), tr('сил мало'), tr('сил средне'), tr('бодро'), tr('очень бодро')][r + 2]}"></button>`; }
    b = `<h2>${tr('Как ты сейчас? Нажми на клетку')}</h2><p class="mid">${tr('Много энергии')}</p><div class="padw"><span>${tr('Неприятно')}</span><div class="pad">${g}</div><span>${tr('Приятно')}</span></div><p class="mid" style="margin:0">${tr('Мало энергии')}</p>`; }
  else if (s.k === 'fine') { b = `<h2>${tr('Сегодня скорее…')}</h2><div class="opts two"><button class="opt c" style="--h:265" data-fine="1">${tr(s.q.a)}</button><button class="opt c" style="--h:185" data-fine="-1">${tr(s.q.b)}</button><button class="opt alt" data-fine="0">${tr('Всё равно')}</button></div>`; foot = `<button class="sec hot" data-do="enough">${tr('Хватит, показывай')}</button>`; }
  else if (s.k === 'veto') { b = `<h2>${s.q}</h2><p class="sub" style="margin-top:8px">${tr('Можно выбрать несколько или ничего.')}</p><div class="opts grid">${Object.entries(W.VETO).map(([k, v]) => { const c = face2('veto', k); return `<button class="${c.cls} tick" ${c.st} data-veto="${k}" aria-pressed="${m.veto.includes(k)}">${c.e}<span>${tr(v.name)}</span></button>`; }).join('')}</div>${quiz.kind === 'room' ? '' : `<button class="tog" data-do="again" aria-pressed="${!!m.again}">${tr('Можно то, что уже смотрел')}</button>`}${m.kind === 'tv' && quiz.kind !== 'room' ? `<button class="tog" data-do="done" aria-pressed="${!!m.done}">${tr('Только законченные сериалы')}</button>` : ''}`; foot = `<button class="go" data-do="veto">${tr('Дальше')}</button>`; }
  else { const u = ['company', 'time'].includes(s.k) ? W.usual(me, s.k, ctx()) : null; b = `<h2>${s.q}</h2><div class="opts">${s.o.map(([k, t]) => { const c = face2(s.k, k); return `<button class="${c.cls}" ${c.st} data-o="${k}">${c.e}<span>${t}${u === String(k) ? `<small>${tr('как обычно')}</small>` : ''}</span></button>`; }).join('')}</div>`; }
  main.innerHTML = `<div class="bar"><i style="width:${100 * quiz.i / all}%"></i></div><div class="meta"><span>${where}</span><span>${num}</span></div>${b}<div class="foot" style="margin-top:18px">${foot}</div>`;
}
/* Углы: тревога, радость, грусть, покой. Середина сероватая */
const PADC = [[72, 84, 140], [52, 146, 128], [196, 58, 66], [240, 170, 66]];
function padCol(c, r) { const x = (c + 2) / 4, y = (r + 2) / 4, w = [(1 - x) * (1 - y), x * (1 - y), (1 - x) * y, x * y], k = 1 - Math.max(Math.abs(c), Math.abs(r)) / 2; return `rgb(${[0, 1, 2].map(i => Math.round((1 - k * .45) * w.reduce((s, v, j) => s + v * PADC[j][i], 0) + k * .45 * 108)).join(',')})`; }
let loveSet = new Map();
async function drawLove() {
  try { const D = await some(LOVE.map(detail)), el = $('lv'); if (!el) return;
    el.innerHTML = D.map(m => `<button data-love="${m.id}" aria-pressed="${loveSet.has(m.id)}" aria-label="${esc(m.title)}">${img(m.poster_path, m.title, 'w185')}</button>`).join('');
  } catch { if ($('lv')) $('lv').innerHTML = `<p class="sub">${tr('Не загрузилось. Можно пропустить и отметить любимые позже.')}</p>`; }
}
function drawResult() {
  const R = result, P = R.picks;
  main.innerHTML = `<div class="meta" style="margin-bottom:6px"><span>${R.source ? esc(srcName(R.source)) : tr('Твой вечер')}${R.reuse ? ` · ${tr('по твоим ответам')}${atTime({ at: R.reuse > 1 && R.reuse })}` : ''}</span></div><h2 style="margin-bottom:18px">${esc(tr(R.name))}</h2>${R.loose ? `<p class="sub" style="margin:-8px 0 14px">${tr('Точно под все условия в списке ничего нет. Вот самое близкое по настроению.')}</p>` : ''}${P.map((p, i) => { const f = films.get(p.card.id), ch = R.chosen === p.card.id;
    return `<article class="pick${i ? '' : ' lead'}"><button data-film="${i}" style="padding:0" aria-label="${esc(p.card.t)}, ${tr('подробнее')}">${img(p.card.p, p.card.t, i ? 'w342' : 'w780')}</button><div><span class="role" style="--h:${[355, 265, 25, 185, 45][i % 5]}">${esc(tr(p.role))}</span><h3>${esc(p.card.t)}</h3><p class="sub">${[p.card.o !== p.card.t && esc(p.card.o), p.card.y, p.tv ? about(p.tv) : p.min && p.min + ` ${tr('мин')}`, p.vote && '★\u00a0' + dec(p.vote.toFixed(1))].filter(Boolean).join(' · ')}</p><p>${esc(p.why)}</p><button class="more" data-film="${i}">${tr('Описание и озвучка ›')}</button></div><div class="acts"><button class="${ch ? 'sec' : 'go'}" data-choose="${i}" ${ch ? 'disabled' : ''}>${ch ? ic('check') : ic('play')} ${R.tv ? tr('Начну сегодня') : tr('Смотрю сегодня')}</button><button class="sec" data-want="${i}" ${f && f.status !== 'no' ? 'disabled' : ''}>${f && f.status === 'want' ? `${ic('check')} ${tr('В списке')}` : `${ic('mark')} ${tr('Хочу позже')}`}</button><button class="sec" data-seen="${i}">${f && f.status === 'seen' ? `${ic('check')} ${tr('В дневнике')}` : `${ic('eye')} ${tr('Уже смотрел')}`}</button><button class="sec" data-not="${i}" ${f && f.hide ? 'disabled' : ''}>${ic('down')} ${tr('Не моё')}</button>${ch ? `<button class="go" style="grid-column:1/-1" data-watch="${i}">${ic('play')} ${tr('Смотреть')}</button>` : ''}</div></article>`; }).join('') || `<p class="sub">${tr('Под такие условия больше ничего не нашлось.')} ${R.source ? tr('Добавь фильмов в список или начни обычный подбор.') : R.tv ? tr('Начни новый подбор и выбери другую длину серии или размер.') : tr('Начни новый вечер и сними запрет или дай больше времени.')}</p>`}
  <div class="foot" style="margin-top:12px">${quiz && P.length ? `<button class="go" data-do="five">${R.tv ? tr('Ещё 5 сериалов') : tr('Ещё 5 фильмов')}</button>` : ''}<button class="sec" data-do="newday">${ic('redo')} ${R.reuse ? tr('Ответить заново') : tr('Новый подбор')}</button></div>`;
}
const G = { 28: tr('боевик'), 12: tr('приключения'), 16: tr('мультфильм'), 35: tr('комедия'), 80: tr('криминал'), 99: tr('документальный'), 18: tr('драма'), 10751: tr('семейный'), 14: tr('фэнтези'), 36: tr('история'), 27: tr('ужасы'), 10402: tr('музыка'), 9648: tr('детектив'), 10749: tr('мелодрама'), 878: tr('фантастика'), 53: tr('триллер'), 10752: tr('военный'), 37: tr('вестерн') };
let seg = 'seen', found = null, folk = [], sq = '', st;
const TG = { 10759: tr('приключения'), 16: tr('мультфильм'), 35: tr('комедия'), 80: tr('криминал'), 99: tr('документальный'), 18: tr('драма'), 10751: tr('семейный'), 10762: tr('детский'), 9648: tr('детектив'), 10765: tr('фантастика'), 10766: tr('мыльная опера'), 10768: tr('военный'), 37: tr('вестерн') };
const row = (f, r) => `<button class="row" data-open="${f.id}">${img(f.p, f.t, 'w92')}<span><b>${esc(f.t)}</b><small>${[f.o !== f.t && esc(f.o), f.y].filter(Boolean).join(', ')}${isTv(f) ? ` · ${ic('tv')} ${tr('сериал')}` : ''}${f.status === 'seen' && X.state(f) ? ', ' + X.state(f) : ''}${f.review ? ` · ${tr('есть отзыв')}` : ''}</small></span><span class="num">${r ?? f.rating ?? ''}</span></button>`;
function drawMine() {
  const S = list('seen').filter(f => ofKind(f)), N = queue(), L = seg === 'seen' ? X.order(S) : seg === 'want' ? N : S.filter(f => f.fav);
  const F = S.filter(f => f.fav), quick = (k, i, t) => `<button data-do="${k}">${ic(i)}<span>${t}</span></button>`, mineArt = myLists().flatMap(l => l.f.map(c => c.p)).filter(Boolean).slice(-3);
  let body = '';
  if (!L.length) body = `<p class="sub" style="padding:24px 0">${{ seen: kd === 'tv' ? tr('Отметь свайпами, какие сериалы уже смотрел.') : tr('Отметь свайпами, что уже смотрел. За пару минут наберутся десятки фильмов.'), want: tr('Сюда попадут фильмы, которые ты отложишь на потом.'), fav: tr('Открой фильм в дневнике и отметь его любимым.') }[seg]}</p>`;
  else if (seg === 'want') body = queueBox(kd);
  else if (seg === 'fav') body = `<div class="grid4">${L.map(tile).join('')}</div>`;
  else { const M = []; for (const f of L) { const g = X.group(f); if (!M.length || M[M.length - 1][0] !== g) M.push([g, []]); M[M.length - 1][1].push(f); } body = M.map(([g, A]) => `<h3 class="month">${g}<small>${A.length}</small></h3><div class="grid4">${A.map(tile).join('')}</div>`).join(''); }
  main.innerHTML = `<h2>${tr('Моё кино')}</h2><p class="sub">${S.length ? pl(S.length, 'просмотр', 'просмотра', 'просмотров') : tr('Дневник пока пуст')}</p>
  ${finder()}
  ${S.length ? `<div class="quick">${quick('swipe', 'swipe', tr('Свайпы'))}${quick('stats', 'chart', tr('Статистика'))}${quick('export', 'share', tr('Поделиться'))}</div>` : `<button class="go wide" style="margin:14px 0" data-do="swipe">${ic('swipe')} ${tr('Пополнить свайпами')}</button>`}
  ${shelf()}${hubOf(TILES_TV())}<div class="duo"><button data-do="lists">${artBox(C.ALL[0])}<b>${tr('Подборки')}</b><small>${pl(C.ALL.length, 'список', 'списка', 'списков')}</small></button><button data-do="mylists"><span class="art" aria-hidden="true">${mineArt.length ? art3(mineArt) : ic('folder')}</span><b>${tr('Мои списки')}</b><small>${myLists().length ? pl(myLists().length, 'список', 'списка', 'списков') : tr('Создать')}</small></button></div>
  <div class="tiles">${[['seen', tr('Дневник'), S.length], ['want', tr('Хочу посмотреть'), N.length], ['fav', tr('Любимые'), F.length]].map(([k, t, n]) => `<button data-seg="${k}" aria-pressed="${seg === k}"><b>${n}</b><span>${t}</span></button>`).join('')}</div>${kinds()}
  ${seg === 'want' && L.length > 1 ? `<button class="sec moodb" data-do="fromwant">${tr('Подбери из этого под настроение')}<small>${moodHint()}</small></button>` : ''}
  ${body}${seg === 'want' ? recBox(kd) : ''}`;
  drawFound();
}
function drawFound() { const el = $('found'); if (el) el.innerHTML = !sq ? '' : found ? both2(found.map(f => row(f, { seen: ic('check'), want: ic('plus') }[(films.get(f.id) || {}).status] || '')).join('')) || `<p class="sub" style="padding:12px 0">${tr('Ничего не нашлось')}</p>` : `<p class="sub" style="padding:12px 0">${tr('Ищу…')}</p>`; }
/* Если запрос похож на название, первыми идут фильмы, иначе люди */
const both2 = html => { const A = folk.map(personRow).join(''), q = sq.toLowerCase(), t = (found || []).some(f => [f.t, f.o].some(x => String(x || '').toLowerCase().startsWith(q))); return !A ? html : t ? `${html}<h3 class="fnt">${tr('Люди')}</h3>${A}` : `${A}${html}`; };
async function search(q, k) { try { const Q = { query: q, include_adult: false }, R = await some([...(k === 'tv' ? [] : [tm('search/movie', Q).then(r => r.results)]), ...(k === 'film' ? [] : [tm('search/tv', Q).then(r => r.results.map(T.norm))])]), r = []; for (let i = 0; i < 12; i++) for (const l of R) if (l[i] && r.length < 14) r.push(card(l[i])); return r; } catch { toast(tr('Поиск не ответил')); return []; } }
document.addEventListener('input', e => {
  if (e.target.id !== 'find') return;
  sq = e.target.value.trim(); found = null; clearTimeout(st); drawFound(); if (e.target.closest('.pin') && window.scrollY > 60) window.scrollTo(0, 0);   // строка закреплена, а ответы лежат вверху страницы
  if (sq) st = setTimeout(async () => { const q = sq, [r, w] = await Promise.all([search(q, tab === 'mine' ? kd : ''), searchPeople(q)]); if (q === sq) { found = r; folk = w; drawFound(); } }, 400);
});
const KIND = [['Сангвиник', tr('бодрый, общительный, быстро отхожу')], ['Холерик', tr('энергичный, вспыльчивый, всё остро')], ['Флегматик', tr('спокойный, ровный, без спешки')], ['Меланхолик', tr('тихий, чувствительный, долго переживаю')]];
const LOGO = '<svg viewBox="0 0 24 24" role="img" aria-label="TMDB"><path d="M6.62 12a2.291 2.291 0 0 1 2.292-2.295h-.013A2.291 2.291 0 0 1 11.189 12a2.291 2.291 0 0 1-2.29 2.291h.013A2.291 2.291 0 0 1 6.62 12zm10.72-4.062h4.266a2.291 2.291 0 0 0 2.29-2.291 2.291 2.291 0 0 0-2.29-2.296H17.34a2.291 2.291 0 0 0-2.291 2.296 2.291 2.291 0 0 0 2.29 2.29zM2.688 20.645h8.285a2.291 2.291 0 0 0 2.291-2.292 2.291 2.291 0 0 0-2.29-2.295H2.687a2.291 2.291 0 0 0-2.291 2.295 2.291 2.291 0 0 0 2.29 2.292zm10.881-6.354h.81l1.894-4.586H15.19l-1.154 3.008h-.013l-1.135-3.008h-1.154zm4.208 0h1.011V9.705h-1.011zm2.878 0h3.235v-.93h-2.223v-.933h1.99v-.934h-1.99v-.855h2.107v-.934h-3.112zM1.31 7.941h1.01V4.247h1.31v-.895H0v.895h1.31zm3.747 0h1.011V5.959h1.958v1.984h1.011v-4.59h-1.01v1.711H6.061V3.351H5.057zm5.348 0h3.242v-.933H11.41v-.934h1.99v-.933h-1.99v-.856h2.107v-.934h-3.112zM.162 14.296h1.005v-3.52h.013l1.167 3.52h.765l1.206-3.52h.013v3.52h1.011v-4.59H3.82L2.755 12.7h-.013L1.686 9.705H.156zm14.534 6.353h1.641a3.188 3.188 0 0 0 .98-.149 2.531 2.531 0 0 0 .824-.437 2.123 2.123 0 0 0 .567-.713 2.193 2.193 0 0 0 .223-.983 2.399 2.399 0 0 0-.218-1.07 1.958 1.958 0 0 0-.586-.716 2.405 2.405 0 0 0-.873-.392 4.349 4.349 0 0 0-1.046-.13h-1.519zm1.013-3.656h.596a2.26 2.26 0 0 1 .606.08 1.514 1.514 0 0 1 .503.244 1.167 1.167 0 0 1 .34.412 1.28 1.28 0 0 1 .13.587 1.546 1.546 0 0 1-.13.658 1.127 1.127 0 0 1-.347.433 1.41 1.41 0 0 1-.518.238 2.797 2.797 0 0 1-.649.07h-.538zm4.686 3.656h1.88a2.997 2.997 0 0 0 .613-.064 1.735 1.735 0 0 0 .554-.214 1.221 1.221 0 0 0 .402-.39 1.105 1.105 0 0 0 .155-.606 1.188 1.188 0 0 0-.071-.415 1.01 1.01 0 0 0-.204-.34 1.087 1.087 0 0 0-.317-.24 1.297 1.297 0 0 0-.413-.13v-.012a1.203 1.203 0 0 0 .575-.366.962.962 0 0 0 .216-.648 1.081 1.081 0 0 0-.149-.603 1.022 1.022 0 0 0-.389-.354 1.673 1.673 0 0 0-.54-.169 4.463 4.463 0 0 0-.6-.041h-1.712zm1.011-3.734h.687a1.4 1.4 0 0 1 .24.022.748.748 0 0 1 .22.075.432.432 0 0 1 .16.147.418.418 0 0 1 .061.236.47.47 0 0 1-.055.233.433.433 0 0 1-.146.156.62.62 0 0 1-.204.084 1.058 1.058 0 0 1-.23.026h-.745zm0 1.835h.765a1.96 1.96 0 0 1 .266.02 1.015 1.015 0 0 1 .26.07.519.519 0 0 1 .204.152.406.406 0 0 1 .08.26.481.481 0 0 1-.06.253.519.519 0 0 1-.16.168.62.62 0 0 1-.217.09 1.155 1.155 0 0 1-.237.027H21.4z"/></svg>';
let wipe = false;
function drawSelf() {
  const n = Object.keys(me.asked).length, T = W.temperament(me), pc = x => Math.round(x * 100) + '%';
  const axis = t => { const j = W.TI[t.id], m = me.m[j], sd = Math.sqrt(me.P[j][j]), P = v => Math.max(0, Math.min(100, 50 + v * 22)); return `<div class="ax">${tr(t.name)}<div class="l"><i style="left:${P(m - sd)}%;width:${P(m + sd) - P(m - sd)}%"></i><b style="left:${P(m)}%"></b></div><div class="ends"><span>${tr(t.lo)}</span><span>${tr(t.hi)}</span></div></div>`; };
  main.innerHTML = `<h2>${tr('Я')}</h2><div class="block" style="margin-top:16px"><h3>${tr('Язык')}</h3>${langs()}</div>${n ? `<div style="margin-top:18px"><h3>${tr('Темперамент')}</h3>${T.map(t => `<div class="tb"><span>${tr(t.name)}</span><i style="width:${t.share * 100}%;--h:${{ 'Сангвиник': 45, 'Холерик': 5, 'Флегматик': 150, 'Меланхолик': 225 }[t.name]}"></i><span>${pc(t.share)}</span></div>`).join('')}<p class="sub" style="margin-top:10px">${me.self ? `${tr('Ты сам выбрал:')} ` + tr(me.self).toLowerCase() + `. ${tr('Ответы это уточняют.')}` : T[0].share < .5 ? tr('Пока не уверен: ответы близки к середине.') : tr('Это вероятность по ответам, а не приговор.')}</p></div>
  <div style="margin-top:26px"><h3>${tr('Характер')}</h3>${W.TRAITS.map(axis).join('')}<p class="sub" style="margin-top:12px">${tr('Тёмная полоса показывает, насколько я ещё не уверен.')}</p></div>` : `<p class="sub" style="margin-top:10px">${tr('Профиль появится после знакомства.')}</p>`}
  <div class="block"><h3>${tr('Не похоже на тебя?')}</h3><div class="opts" style="margin:0">${KIND.map(([k, t]) => `<button class="opt" data-self="${k}" aria-pressed="${me.self === k}">${tr(k)}<small>${t}</small></button>`).join('')}</div>${me.self ? `<button class="sec" data-self="">${tr('Пусть решает тест')}</button>` : ''}${n >= W.FIRST_RUN && n < W.ITEMS.length ? `<button class="sec" data-do="more">${tr('Ещё 5 вопросов обо мне')}</button>` : ''}</div>
  <div class="block"><h3>${tr('Город')}</h3><p class="sub">${tr('Нужен только для длины дня. Геолокацию не запрашиваю.')}</p><select id="city" aria-label="${tr('Город')}">${Object.entries(CITY).map(([k, v]) => `<option value="${k}" ${k === (me.city || '') ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></div>
  ${info.code ? `<div class="block"><h3>${tr('Твоя ссылка')}</h3><p class="sub" style="overflow-wrap:anywhere">${esc(link())}</p><p class="sub">${info.invited ? `${tr('По ней пришли:')} ` + info.invited : tr('Она уже вшита в дневник, которым ты делишься.')}</p><button class="sec" data-do="copy">${ic('copy')} ${tr('Скопировать')}</button></div>` : ''}
  ${gift()}
  <div class="block"><h3>${tr('Данные')}</h3><p class="sub">${tr('Профиль и дневник видишь только ты, а друзья только то, на что ты согласился. Бот хранит ответы, фильмы, оценки и заметки, чтобы они были на всех твоих устройствах. Ещё он помнит дату последнего входа и считает общие числа без имён, чтобы улучшать подбор.')}</p><button class="${wipe ? 'go' : 'sec bad'}" data-do="wipe">${wipe ? tr('Да, удалить всё навсегда') : tr('Удалить все мои данные')}</button></div>
  <div class="block tmdb">${LOGO}<span>${tr('Фильмы, постеры и тренды: TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.')}</span></div>`;
}
const langs = () => `<div class="langs" role="group" aria-label="${tr('Язык')}">${window.WMI18n.LANGS.map(([k, t]) => `<button class="chip" data-lang="${k}" lang="${k}" aria-pressed="${k === lang}">${t}</button>`).join('')}</div>`;
/* Язык меняется перезапуском страницы: ответы и дневник уже сохранены */
async function setLang(l) { if (l === lang) return; window.WMI18n.save(l); me.lang = l; saveMe(); ls.set('last', null); clearTimeout(timer); await Promise.race([flush(), new Promise(r => setTimeout(r, 3000))]); location.reload(); }
const link = () => `https://t.me/${info.bot}${info.code ? '?start=' + info.code : ''}`;

/* ───────── Озвучка ─────────
   Кто обычно делал официальный русский дубляж для крупных студий: kinopoisk.ru/media/article/4013653.
   Это не данные о конкретном фильме, поэтому на экране всегда «обычно». Если студий несколько, не гадаем. */
const DUB = [['Disney', /^(walt disney|marvel studios|pixar|lucasfilm)/i, [2010, 2021, 'Невафильм'], [2023, 2100, 'Cinema Tone, Movie Dalen']],
  ['Universal', /^(universal pictures|illumination)/i, [2010, 2021, 'Пифагор'], [2023, 2024, 'Movie Dubbing'], [2025, 2100, 'ProDubliaj']],
  ['Sony', /^(columbia pictures|sony pictures|tristar)/i, [2010, 2021, 'Пифагор, Невафильм']],
  ['Paramount', /^paramount/i, [2010, 2021, 'Пифагор, CineLab SoundMix, SDI Media'], [2023, 2023, 'Iyuno'], [2024, 2025, 'Videofilm, SC Produb, ProDubliaj']],
  ['Warner Bros.', /^(warner bros|new line)/i, [2015, 2019, 'Мосфильм-Мастер'], [2023, 2100, 'Movie Dubbing']]];
function usualDub(D) {
  const y = +(D.release_date || '').slice(0, 4), hit = DUB.filter(d => (D.production_companies || []).some(c => d[1].test(c.name)));
  if (hit.length !== 1) return null;
  const e = hit[0].slice(2).find(([a, b]) => y >= a && y <= b); return e && { who: hit[0][0], studio: e[2] };
}
function dubBox(f, D) {
  if (lang === 'en') return '';
  const box = h => `<section class="dub"><h3>${ic('ears')} ${tr('Озвучка')}</h3>${h}</section>`, y = +(D.release_date || '').slice(0, 4), g = f.g || [];
  if (D.original_language === 'ru') return box(`<p>${tr('Снято на русском, озвучка не нужна.')}</p>`);
  const u = isTv(f) ? null : usualDub(D), P = [];
  if (u) P.push(`<p>${tr('Официальный дубляж для')} ${u.who} ${tr('в те годы обычно делали:')} <b>${u.studio}</b>.</p><p class="sub">${tr('Это общее правило, а не проверка этого фильма.')}</p>`);
  else P.push(`<p>${tr('Какая студия делала официальный дубляж, я не знаю. Проверь по кнопке ниже.')}</p>`);
  P.push(`<p><b>${tr('Что выбрать.')}</b> ${g.includes(16) || g.includes(10751) ? tr('Для мультфильма и семейного кино лучше полный дубляж: не нужно читать, и детям проще.') : g.includes(35) ? tr('В комедии многое держится на шутках: начни с официального дубляжа, а если шутки не заходят, включи оригинал с субтитрами.') : g.includes(10402) ? tr('В музыкальном кино лучше оригинал с субтитрами: песни останутся настоящими.') : g.includes(28) || g.includes(12) ? tr('В зрелищном кино удобнее дубляж: субтитры отвлекают от картинки.') : tr('Здесь важна игра актёров: лучше оригинал с субтитрами или официальный дубляж.')}</p>`);
  if (y >= 2022) P.push(`<p class="sub">${tr('С 2022 года крупные американские студии делают русский дубляж для СНГ в основном в Казахстане и Грузии. Остальные озвучки часто сделаны без разрешения, и качество у них разное.')}</p>`);
  return box(P.join('') + `<button class="sec" data-find="${esc(`${f.t} ${f.y || ''}${isTv(f) ? ' сериал' : ''} официальный дубляж студия озвучка`)}">${ic('search')} ${tr('Найти студию и озвучки')}</button>`);
}

/* ───────── Статистика дневника ───────── */
/* Длительность, режиссёр и актёры дочитываются один раз и хранятся в записи фильма: m, d, a */
const extra = D => ({ ...(D.id < 0 ? { s: D.number_of_seasons } : {}), m: D.id < 0 ? (D.number_of_episodes || 0) * (D.runtime || 0) : D.runtime || 0, d: (D.credits.crew || []).filter(c => c.job === 'Director').slice(0, 2).map(c => c.name), a: (D.credits.cast || []).slice(0, 4).map(c => c.name) });
function openStats() {
  let y = '', k = kd, done = 0, need = 0, work = false, alive = true, card = null;
  const S = () => list('seen'), pickL = () => S().filter(f => ofKind(f, k) && (!y || (f.date || '').startsWith(y)));
  const word = A => k === 'tv' || A.length && A.every(isTv) ? pl(A.length, 'сериал', 'сериала', 'сериалов').replace(/^\S+ /, '') : A.some(isTv) ? tr('фильмов и сериалов') : pl(A.length, 'фильм', 'фильма', 'фильмов').replace(/^\S+ /, '');
  const bars = (t, L, h) => L.length ? `<div class="sbox"><h3>${t}</h3>${L.map(([k, n]) => `<div class="tb"><span>${esc(k)}</span><i style="width:${100 * n / L[0][2]}%;--h:${h}"></i><span>${n}</span></div>`).join('')}</div>` : '';
  const L = { draw() {
    const A = pickL(), s = X.stats(A), years = [...new Set(S().map(f => (f.date || '').slice(0, 4)).filter(Boolean))].sort().reverse(), mx = R => { const m = Math.max(1, ...R.map(r => r[1])); return R.map(r => [...r, m]); };
    const g = mx(s.genres.filter(([k]) => G[k]).slice(0, 5).map(([k, n]) => [G[k], n])), M = Math.max(1, ...s.months), Q = Math.max(1, ...s.rates);
    const tile = (v, t, h) => `<div style="--h:${h}"><b>${v}</b><span>${t}</span></div>`;
    paint(`${topBar(tr('Статистика'))}<div class="chips">${[['', tr('Всё время')], ...years.map(v => [v, v])].map(([k, t]) => `<button class="chip" data-year="${k}" aria-pressed="${y === k}">${t}</button>`).join('')}</div>${S().some(isTv) ? kinds(k) : ''}
    ${need > done ? `<p class="sub" role="status">${tr('Собираю данные:')} ${done} / ${need}</p>` : ''}
    ${A.length ? `<div class="stat">${tile(s.n, word(A), 265)}${tile(s.hours, tr('часов у экрана'), 185)}${tile(s.avg ? dec(s.avg.toFixed(1)) : '–', tr('средняя оценка'), 45)}${tile(s.fav, tr('любимых'), 335)}</div>
    <button class="go wide" data-card ${work || need > done ? 'disabled' : ''}>${work ? tr('Рисую картинку…') : `${ic('image')} ${tr('Карточка для сторис и друзей')}`}</button>
    ${bars(tr('Любимые жанры'), g, 265)}${bars(tr('Режиссёры'), mx(s.dir.slice(0, 5)), 25)}${bars(tr('Актёры'), mx(s.act.slice(0, 5)), 185)}${bars(tr('Годы выхода'), mx(s.dec.map(([k, n]) => [decade(k), n])), 150)}
    ${s.rated ? `<div class="sbox"><h3>${tr('Какие оценки ставлю')}</h3><div class="cols">${s.rates.map((n, i) => `<div><small>${n || ''}</small><i style="height:${70 * n / Q}px;--h:45"></i><span>${i + 1}</span></div>`).join('')}</div></div>` : ''}
    ${y ? `<div class="sbox"><h3>${tr('По месяцам')}</h3><div class="cols">${s.months.map((n, i) => `<div><small>${n || ''}</small><i style="height:${70 * n / M}px;--h:335"></i><span>${i + 1}</span></div>`).join('')}</div></div>` : `<p class="sub" style="margin-top:20px;font-size:14px">${tr('В итоги года попадает то, у чего указана дата просмотра. Её можно добавить в карточке.')}</p>`}${A.some(isTv) ? `<p class="sub" style="margin-top:12px;font-size:14px">${tr('Часы сериалов посчитаны примерно: по числу серий и их длине.')}</p>` : ''}`
    : `<p class="sub" style="margin-top:20px">${tr('Здесь пока пусто.')}</p>`}`);
  },
  redraw() { const t = over.scrollTop; L.draw(); over.scrollTop = t; }, close() { alive = false; },
  async click(b) { const d = b.dataset;
    if (d.year != null) { y = d.year; return L.draw(); } if (d.kd != null) { k = d.kd; return L.draw(); }
    if (!('card' in d) || work) return;
    work = true; L.redraw();
    try { const A = pickL(), s = X.stats(A);
      const b = await window.WMCard.draw(A, s, { word: word(A), year: y, G, bot: '@' + info.bot, back: async f => (await detail(f.id)).backdrop_path, hero: heroOf }); work = false; buzz('medium'); if (alive && layers[layers.length - 1] === L) { L.y = over.scrollTop; openCard(b); } return;
    } catch (e) { console.error(e); toast(tr('Не получилось нарисовать, попробуй ещё раз')); }
    work = false; if (alive && layers[layers.length - 1] === L) L.redraw(); } };
  const on = () => alive && layers[layers.length - 1] === L;
  (async () => { const N = S().filter(f => !('m' in f)); need = N.length; if (need) L.redraw();
    for (let i = 0; i < N.length && alive; i += 16) { const part = N.slice(i, i + 16); let D = []; try { D = await some(part.map(f => detail(f.id))); } catch {}
      for (const m of D) if ((films.get(m.id) || {}).status === 'seen') put(films.get(m.id), extra(m)); done += part.length; if (on()) L.redraw(); } })();
  open(L);
}
/* Вырезанный герой с плаката: картинка, null если не вышло, false если на сегодня хватит */
async function heroOf(f, n) {
  const r = await fetch(`${API}/api/hero/${f.id}/${n}`, { headers: { Authorization: 'tma ' + tg.initData } }); if (r.status === 429) return false; if (!r.ok) return null;
  const u = URL.createObjectURL(await r.blob()), i = new Image(); try { return await new Promise((ok, no) => { i.onload = () => ok(i); i.onerror = no; i.src = u; }); } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
}
/* Готовая карточка: посмотреть и отправить. Наружу она уходит, только когда человек сам нажал кнопку */
function openCard(blob) {
  const src = URL.createObjectURL(blob), file = new File([blob], 'watchmood.jpg', { type: 'image/jpeg' }), v = x => { try { return !!tg.isVersionAtLeast && tg.isVersionAtLeast(x); } catch { return false; } }; let code = null, work = '', native = false;
  try { native = !!navigator.canShare && navigator.canShare({ files: [file] }); } catch {}
  const url = async (q = '.jpg') => `${API}/share/${code ||= (await api('export/share', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob })).code}${q}`;
  const B = (k, i, t, c = 'sec') => `<button class="${c} wide" data-way="${k}" ${work ? 'disabled' : ''}>${work === k ? tr('Отправляю…') : `${ic(i)} ${t}`}</button>`;
  const L = { draw() { paint(`${topBar(tr('Твоя карточка'))}<img class="mycard" src="${src}" alt="${tr('Мои киноитоги')}"><div class="ways">${tg.shareToStory && v('7.8') ? B('story', 'send', tr('В историю Telegram'), 'go') : ''}${B('apps', 'share', tr('Instagram и другие приложения'), tg.shareToStory && v('7.8') ? 'sec' : 'go')}${tg.downloadFile && v('8.0') ? B('save', 'image', tr('Сохранить на телефон')) : ''}${B('bot', 'bot', tr('Прислать в чат с ботом'))}</div><p class="sub" style="font-size:14px;margin-top:12px">${tr('Для Instagram выбери его в списке приложений, потом «Истории». Чтобы отправить карточку, я открываю её по секретной ссылке, через сутки она удалится.')}</p>`); },
    close() { URL.revokeObjectURL(src); },
    async click(b) { const k = b.dataset.way; if (!k || work) return;
      if (k === 'apps' && native) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; native = false; } }
      const show = w => { work = w; if (layers[layers.length - 1] === L) { const y = over.scrollTop; L.draw(); over.scrollTop = y; } }; show(k);
      try {
        if (k === 'bot') { await api('export/card', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob }); toast(tr('Готово, смотри чат с ботом')); }
        else if (k === 'story') tg.shareToStory(await url(), { text: `${tr('Подбери фильм под своё настроение:')} ${link()}`.slice(0, 200), ...((tg.initDataUnsafe.user || {}).is_premium ? { widget_link: { url: link(), name: 'WatchMood' } } : {}) });
        else if (k === 'save') tg.downloadFile({ url: await url('.jpg?dl=1'), file_name: 'watchmood.jpg' });
        else { const u = await url(''); try { tg.openLink(u); } catch { window.open(u, '_blank'); } }
        buzz('medium');
      } catch (e) { if (e.message === 'closed') { toast(tr('Разреши боту писать тебе и повтори')); try { tg.requestWriteAccess(); } catch {} } else { console.error(e); toast(e.message === 'limit' ? tr('На сегодня хватит, попробуй завтра') : tr('Не отправилось, попробуй ещё раз')); } }
      show(''); } };
  open(L);
}
const uzMemo = new Map();
const aboutUz = id => { if (!uzMemo.has(id)) { const p = api('about/' + (id < 0 ? 'tv/' + -id : id)); uzMemo.set(id, p); p.catch(() => uzMemo.delete(id)); } return uzMemo.get(id); };
/* Поиск в браузере: озвучка и «Смотреть» */
const web = q => { const u = 'https://www.google.com/search?q=' + encodeURIComponent(q); try { tg.openLink(u); } catch { window.open(u, '_blank'); } };
const watchQ = f => (isTv(f) ? [f.t, f.st === 'now' && f.sn > 1 ? `${tr('сезон')} ${f.sn}` : f.y, tr('сериал смотреть онлайн')] : [f.t, f.y, tr('фильм смотреть онлайн')]).filter(Boolean).join(' ');
/* ───────── Очередь «Хочу посмотреть» и советы по рейтингу ─────────
   q: место в очереди. Новое встаёт в конец. Перестановка в «Фильмах» или «Сериалах» не трогает места остальных */
let qEdit = false, qHot = 0;
const queue = (k = kd) => list('want').sort((a, b) => (a.q ?? 1e9) - (b.q ?? 1e9) || (a.added || 0) - (b.added || 0)).filter(f => ofKind(f, k));
function moveQ(id, how, k) {
  const vis = queue(k), i = vis.findIndex(f => f.id === id), j = how === 'first' ? 0 : i + (how === 'up' ? -1 : 1); if (i < 0 || j < 0 || j >= vis.length) return;
  vis.splice(j, 0, vis.splice(i, 1)[0]); let n = 0;
  queue('').map(f => ofKind(f, k) ? vis[n++] : f).forEach((f, at) => { if (f.q !== at + 1) put(f, { q: at + 1 }); });
  qHot = id; buzz();
}
const queueBox = k => { const L = queue(k), e = qEdit && L.length > 1;
  return `<div class="qh"><h3>${tr('Моя очередь')}</h3>${L.length > 1 ? `<button class="${e ? 'go' : 'sec'}" data-qedit>${e ? tr('Готово') : `${ic('sort')} ${tr('Изменить порядок')}`}</button>` : ''}</div>${L.map((f, i) => e
    ? `<div class="qr ed${qHot === f.id ? ' hl' : ''}"><b>${i + 1}</b><span>${isTv(f) ? ic('tv') + ' ' : ''}${esc(f.t)}</span>${[['first', ic('first'), tr('Поставить первым')], ['up', ic('up'), tr('Выше')], ['down', ic('dn'), tr('Ниже')]].map(([m, s, t]) => `<button data-mv="${m}" data-id="${f.id}" aria-label="${t}: ${esc(f.t)}" title="${t}" ${(m === 'down' ? i === L.length - 1 : !i) ? 'disabled' : ''}>${s}</button>`).join('')}</div>`
    : `<div class="qr"><b>${i + 1}</b>${row(f)}</div>`).join('')}`; };
/* Советы: высокая оценка TMDB при большом числе голосов, без того, что уже есть в дневнике, в очереди или отмечено «не смотрел» */
const RQ = { film: ['discover/movie', 3000], tv: ['discover/tv', 1000] }, recs = { film: { L: [], page: 0 }, tv: { L: [], page: 0 } }; let recN = 6, recBusy = false, recBad = false;
const recList = k => ['film', 'tv'].filter(x => !k || k === x).flatMap(x => recs[x].L).filter(r => !films.has(r.c.id)).sort((a, b) => b.v - a.v);
const recBox = k => `<section class="recs"><h3>${ic('star')} ${tr('Советую по рейтингу')}</h3><p class="sub" style="font-size:14px">${tr('Самые высокие оценки зрителей TMDB из того, чего ещё нет в твоём дневнике.')}</p><div id="recs" data-k="${k}">${recRows(k)}</div></section>`;
function recRows(k) {
  const A = recList(k), L = A.slice(0, recN); if (!recBusy && !recBad && A.length < recN + 6) loadRecs(k);
  return L.map(r => `<div class="qr rec">${row(r.c, '★\u00a0' + dec(r.v.toFixed(1)))}<button class="sec" data-addq="${r.c.id}" aria-label="${tr('В очередь')}: ${esc(r.c.t)}">${ic('plus')}</button></div>`).join('') + (recBad ? `<p class="sub">${tr('Нет связи')}. <button class="txt" data-recmore>${tr('Повторить')}</button></p>` : !L.length ? `<p class="sub" style="padding:12px 0">${recBusy ? tr('Загружаю…') : tr('Здесь пока пусто.')}</p>` : A.length > recN || recBusy ? `<button class="sec" style="margin-top:12px" data-recmore>${tr('Показать ещё')}</button>` : '');
}
async function loadRecs(k) {
  recBusy = true; const T0 = ['film', 'tv'].filter(x => (!k || k === x) && recs[x].page < 25);
  try { await some(T0.map(async x => { const s = recs[x], [path, votes] = RQ[x], p = s.page + 1, r = await tm(path, { sort_by: 'vote_average.desc', 'vote_count.gte': votes, include_adult: false, page: p, ...(x === 'tv' ? { without_genres: T.BAN.join(',') } : {}) });
    s.page = r.total_pages && p >= r.total_pages ? 99 : p; for (const m of (r.results || []).map(m => x === 'tv' ? T.norm(m) : m)) if (!m.ban && !s.L.some(o => o.c.id === m.id)) s.L.push({ c: card(m), v: m.vote_average }); })); } catch { recBad = true; }
  recBusy = false; const el = $('recs'); if (el && (T0.length || recBad)) el.innerHTML = recRows(el.dataset.k);
}
/* Нажатия, общие для «Моего кино» и списка с главного экрана */
function wantClick(d, k, redraw) {
  if ('qedit' in d) { qEdit = !qEdit; qHot = 0; redraw(); return true; }
  if (d.mv) { moveQ(+d.id, d.mv, k); redraw(); return true; }
  if (d.addq) { const r = recList('').find(r => r.c.id === +d.addq); if (r) { put(r.c, { status: 'want' }); buzz(); toast(tr('Добавил в конец очереди')); redraw(); } return true; }
  if ('recmore' in d) { if (recBad) recBad = false; else recN += 6; const el = $('recs'); el.innerHTML = recRows(el.dataset.k); return true; }
}
const known2 = id => films.get(id) || (found || []).find(f => f.id === id) || (recList('').find(r => r.c.id === id) || {}).c || layers.map(l => l.find && l.find(id)).find(Boolean);
/* ───────── Подборки ─────────
   Состав хранится на телефоне неделю, чтобы список и счёт «посмотрено» не прыгали каждый день */
const colKey = c => 'col.' + c.id, colOf = c => { const x = ls.get(colKey(c)); return x && x.l === TL ? x : null; };
async function colLoad(c) {
  const x = colOf(c); if (x && Date.now() - x.at < 7 * 864e5) return x.L;
  try { const L = (await C.load(c, tm, T.norm, T.BAN)).map(m => ({ c: card(m), v: m.vote_average })); if (L.length) ls.set(colKey(c), { l: TL, at: Date.now(), L }); return L; } catch (e) { if (x) return x.L; throw e; }
}
const isSeen = r => (films.get(r.c.id) || {}).status === 'seen';
const progress = L => { const n = L.filter(isSeen).length; return `<span class="pg"><i style="width:${100 * n / (L.length || 1)}%"></i></span><small>${tr('Посмотрено')} ${n} ${tr('из')} ${L.length}</small>`; };
function openLists() {
  const L = { draw() { paint(`${topBar(tr('Подборки'))}<p class="sub">${tr('Собраны по оценкам зрителей TMDB. Посмотренное отмечается само, по твоему дневнику.')}</p>${C.GROUPS.map(([t, A]) => `<h3 style="margin-top:26px">${t}</h3><div class="cols2">${A.map(c => { const x = colOf(c); return `<button class="${c.n > 30 ? 'big' : ''}" style="--h:${c.h}" data-col="${c.id}">${artBox(c)}<b>${esc(c.t)}</b>${x ? progress(x.L) : `<small>${c.tv ? pl(c.n, 'сериал', 'сериала', 'сериалов') : pl(c.n, 'фильм', 'фильма', 'фильмов')}</small>`}</button>`; }).join('')}</div>`).join('')}`); },
    click(b) { if (b.dataset.col) { L.y = over.scrollTop; openList(C.ALL.find(c => c.id === b.dataset.col)); } } };
  open(L);
}
function openList(c) {
  let A = null, bad = false, hide = false;
  const L = { find: id => (A || []).map(r => r.c).find(f => f.id === id), draw() {
    const V = (A || []).map((r, i) => [r, i + 1]).filter(([r]) => !hide || !isSeen(r));
    paint(`${topBar(c.t)}${A && A.length ? `<div class="pgb">${progress(A)}</div>${A.some(isSeen) ? `<button class="tog" data-hide aria-pressed="${hide}">${tr('Скрыть просмотренные')}</button>` : ''}<p class="sub" style="font-size:14px;margin:10px 0">${tr('Отметь, что уже смотрел, или добавь в очередь.')}</p>${V.map(([r, i]) => { const f = films.get(r.c.id) || {}, s = f.status; return `<div class="qr li${s === 'seen' ? ' done' : ''}"><b>${i}</b>${row(r.c, '★\u00a0' + dec(r.v.toFixed(1)))}<button class="${s === 'seen' ? 'seen' : 'sec'}" data-cs="${r.c.id}" aria-pressed="${s === 'seen'}">${ic('eye')} ${s === 'seen' ? tr('Смотрел ✓') : tr('Смотрел')}</button><button class="${s === 'want' ? 'want' : 'sec'}" data-cw="${r.c.id}" aria-pressed="${s === 'want'}" ${s === 'seen' ? 'disabled' : ''}>${s === 'want' ? `${ic('check')} ${tr('В очереди')}` : `${ic('plus')} ${tr('В очередь')}`}</button></div>`; }).join('') || `<p class="sub">${tr('Всё из этой подборки просмотрено.')}</p>`}`
      : bad ? `<p class="load">${tr('Нет связи')}. <button class="txt" data-re2>${tr('Повторить')}</button></p>` : `<p class="load">${A ? tr('Здесь пока пусто.') : tr('Собираю подборку…')}</p>`}`); },
    keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
    click(b) { const d = b.dataset, id = +(d.cs || d.cw), r = id && A.find(r => r.c.id === id), f = r && films.get(id);
      if ('hide' in d) { hide = !hide; return L.keepY(); }
      if ('re2' in d) return load();
      if (d.cs) { if (f && f.status === 'seen') { if (f.rating || f.review || f.note || f.date || f.fav || f.st) { L.y = over.scrollTop; return openFilm(f); } put(f, { status: null }); } else put(r.c, { status: 'seen', hide: null }); }
      else if (d.cw) put(r.c, { status: f && f.status === 'want' ? null : 'want', hide: null }); else return;
      buzz(); L.keepY(); } };
  async function load() { bad = false; A = null; L.draw(); try { A = await colLoad(c); } catch { bad = true; } if (layers[layers.length - 1] === L) L.draw(); }
  open(L); load();
}
/* Список «Хочу посмотреть» с главного экрана: сразу фильмы, подбор по настроению отдельной кнопкой */
const moodHint = () => tonight() ? `${tr('По твоим ответам')}${atTime(tonight())}, ${tr('без новых вопросов')}` : tr('Задам вопросы о вечере, не больше 17, и выберу только из этого списка.');
function openWant() {
  let k = ''; recN = 6; qEdit = false;
  open({ draw() { const A = list('want'), L = queue(k), mix = A.some(isTv) && !A.every(isTv);
    paint(`${topBar(tr('Хочу посмотреть'))}${L.length ? `<p class="sub">${tr('Нажми на название, чтобы открыть карточку.')}</p>` : `<p class="sub">${tr('Здесь пока пусто.')}</p>`}
    ${L.length > 1 ? `<button class="go wide" style="margin:14px 0 4px" data-mood>${tr('Не могу выбрать, подбери под настроение')}</button><p class="sub" style="font-size:14px;margin-bottom:14px">${moodHint()}</p>` : ''}${mix ? kinds(k) : ''}${L.length ? queueBox(k) : ''}${recBox(k)}`); },
  click(b) { if (b.dataset.kd != null) { k = b.dataset.kd; return this.draw(); } if (wantClick(b.dataset, k, () => { const y = over.scrollTop; this.draw(); over.scrollTop = y; })) return; if ('mood' in b.dataset) { back(); tonight() ? reuse('want', k) : startQuiz('eve', 'want', k); } } });
}
/* ───────── Свои списки ─────────
   Живут в профиле: me.lists = [{ id, n: название, f: [карточки] }]. Пределы нужны, чтобы профиль помещался на сервер */
const MAXL = 30, MAXF = 800, myLists = () => me.lists || [], myList = id => myLists().find(l => l.id === id), live = c => films.get(c.id) || c;
/* Откуда подбираем: 'want' это «Хочу посмотреть», иначе id своего списка */
const srcFilms = (s, k = '') => s === 'want' ? queue(k) : ((myList(s) || {}).f || []).map(live).filter(f => ofKind(f, k));
const srcName = s => s === 'want' ? tr('Из твоего списка') : `${tr('Из списка')} «${(myList(s) || {}).n || '…'}»`;
const count = L => { const s = L.filter(isTv).length, m = L.length - s; return [m || !s ? pl(m, 'фильм', 'фильма', 'фильмов') : '', s ? pl(s, 'сериал', 'сериала', 'сериалов') : ''].filter(Boolean).join(', '); };
function newList(name) {
  name = name.trim(); if (!name) { toast(tr('Сначала напиши название')); return null; }
  if (myLists().length >= MAXL) { toast(tr('Больше 30 списков не поместится')); return null; }
  const l = { id: 'l' + Date.now().toString(36), n: name.slice(0, 40), f: [] }; me.lists = [...myLists(), l]; saveMe(); buzz(); return l;
}
function inList(l, c, on) {
  if (on && myLists().reduce((s, x) => s + x.f.length, 0) >= MAXF) return toast(tr('Больше не поместится, убери что-нибудь из списков'));
  const { l: tl, s, id, t, o, y, p, g } = c; l.f = l.f.filter(x => x.id !== c.id); if (on) l.f.push({ l: tl, s, id, t, o, y, p, g }); saveMe(); buzz();
}
const nameBox = ph => `<div class="addl"><input id="lnew" maxlength="40" placeholder="${ph}" aria-label="${tr('Название списка')}"><button class="go" data-newl>${tr('Создать')}</button></div>`;
function closeAll() { while (layers.length) { const l = layers.pop(); l.close && l.close(); } over.hidden = true; over.innerHTML = ''; document.body.style.overflow = ''; }
function openMyLists() {
  const L = { draw() { const A = myLists();
    paint(`${topBar(tr('Мои списки'))}<p class="sub">${tr('Собирай фильмы и сериалы под любой случай: «Для вечера с друзьями», «Пересмотреть зимой».')}</p>${nameBox(tr('Название нового списка'))}
    ${A.map((l, i) => `<button class="myl" style="--h:${(i * 67 + 265) % 360}" data-myl="${l.id}"><span class="stack">${l.f.slice(0, 3).map(c => img(c.p, c.t, 'w92')).join('') || ic('folder')}</span><span><b>${esc(l.n)}</b><small>${l.f.length ? count(l.f) : tr('Здесь пока пусто.')}</small></span></button>`).join('')}`); },
    enter() { L.make(); }, make() { const l = newList($('lnew').value); if (l) openMyList(l.id); },
    click(b) { if ('newl' in b.dataset) return L.make(); if (b.dataset.myl) { L.y = over.scrollTop; openMyList(b.dataset.myl); } } };
  open(L);
}
function openMyList(id) {
  let edit = false, sure = false, q = '', R = null, tm1, work = false, hot = 0; const l = () => myList(id);
  const res = () => !q ? '' : !R ? `<p class="sub" style="padding:12px 0">${tr('Ищу…')}</p>` : R.map(c => { const on = l().f.some(x => x.id === c.id); return `<div class="qr rec">${row(c, '')}<button class="${on ? 'seen' : 'sec'}" data-put="${c.id}" aria-pressed="${on}" aria-label="${on ? tr('Убрать из списка') : tr('Добавить в список')}: ${esc(c.t)}">${on ? ic('check') : ic('plus')}</button></div>`; }).join('') || `<p class="sub" style="padding:12px 0">${tr('Ничего не нашлось')}</p>`;
  const L = { find: i => (R || []).find(c => c.id === i) || ((l() || {}).f || []).find(c => c.id === i), draw() {
    const x = l(); if (!x) return paint(`${topBar(tr('Мои списки'))}<p class="sub">${tr('Этого списка больше нет.')}</p>`);
    const F = x.f.map(live);
    paint(`${topBar(edit ? '' : x.n)}${edit ? `<label style="margin-top:0">${tr('Название списка')}<input id="lname" maxlength="40" value="${esc(x.n)}"></label>` : `${F.length ? `<div class="pgb">${progress(x.f.map(c => ({ c })))}</div>` : ''}
    <label style="margin-top:8px"><input id="lfind" type="search" placeholder="${tr('Найти и добавить в список')}" value="${esc(q)}" aria-label="${tr('Найти и добавить в список')}"></label><div id="lres">${res()}</div>
    ${F.length > 1 ? `<button class="go wide" style="margin-top:16px" data-mood>${tr('Подбери из этого под настроение')}</button><p class="sub" style="font-size:14px;margin-top:6px">${moodHint()}</p>` : ''}`}
    <div class="qh"><h3>${count(F)}</h3><button class="${edit ? 'go' : 'sec'}" data-edit>${edit ? tr('Готово') : `${ic('pen')} ${tr('Изменить')}`}</button></div>
    ${F.map((f, i) => edit ? `<div class="qr ed${hot === f.id ? ' hl' : ''}"><b>${i + 1}</b><span>${isTv(f) ? ic('tv') + ' ' : ''}${esc(f.t)}</span>${[['up', ic('up'), tr('Выше'), !i], ['down', ic('dn'), tr('Ниже'), i === F.length - 1], ['del', ic('x'), tr('Убрать из списка'), false]].map(([m, s, t, off]) => `<button data-lm="${m}" data-id="${f.id}" aria-label="${t}: ${esc(f.t)}" title="${t}" ${off ? 'disabled' : ''}>${s}</button>`).join('')}</div>` : `<div class="qr"><b>${i + 1}</b>${row(f, f.status === 'seen' ? f.rating || ic('check') : '')}</div>`).join('') || (edit ? '' : `<p class="sub" style="padding:8px 0">${tr('Найди фильм через поиск выше или нажми «В мой список» в карточке фильма.')}</p>`)}
    ${edit ? `<button class="${sure ? 'go' : 'sec bad'}" style="margin-top:22px" data-dell>${sure ? tr('Да, удалить список') : tr('Удалить список')}</button><p class="sub" style="font-size:14px;margin-top:8px">${tr('Дневник и оценки при этом не изменятся.')}</p>`
      : F.length ? `<button class="sec" style="margin-top:22px" data-sendl ${work ? 'disabled' : ''}>${work ? tr('Отправляю…') : `${ic('share')} ${tr('Поделиться списком')}`}</button><p class="sub" style="font-size:14px;margin-top:8px">${tr('Бот пришлёт список тебе в чат, оттуда можно переслать кому угодно. Оценок и отзывов в нём не будет.')}</p>` : ''}`); },
    keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
    input(e) {
      if (e.id === 'lname' && l() && e.value.trim()) { l().n = e.value.trim(); saveMe(); }
      if (e.id !== 'lfind') return; q = e.value.trim(); R = null; clearTimeout(tm1); $('lres').innerHTML = res();
      if (q) tm1 = setTimeout(async () => { const w = q, r = await search(w, ''); if (w === q) { R = r; const el = $('lres'); if (el && layers[layers.length - 1] === L) el.innerHTML = res(); } }, 400);
    },
    async click(b) { const d = b.dataset, x = l(); if (!x) return; if (!('dell' in d)) sure = false;
      if ('edit' in d) { edit = !edit; hot = 0; q = ''; R = null; return L.keepY(); }
      if (d.put) { const c = R.find(c => c.id === +d.put); inList(x, c, !x.f.some(y => y.id === c.id)); return L.keepY(); }
      if (d.lm) { const i = x.f.findIndex(f => f.id === +d.id), j = i + (d.lm === 'up' ? -1 : 1); if (i < 0) return; if (d.lm === 'del') x.f.splice(i, 1); else if (j >= 0 && j < x.f.length) { x.f.splice(j, 0, x.f.splice(i, 1)[0]); hot = +d.id; } saveMe(); buzz(); return L.keepY(); }
      if ('dell' in d) { if (!sure) { sure = true; return L.keepY(); } me.lists = myLists().filter(y => y.id !== id); saveMe(); toast(tr('Список удалён')); return back(); }
      if ('mood' in d) { closeAll(); if (!known()) toast(tr('Сначала короткое знакомство')); else if (tonight()) return reuse(id); return startQuiz('eve', id); }
      if ('sendl' in d && !work) { work = true; L.keepY();
        try { await post('export/text', { parts: listText(x) }); toast(tr('Готово, смотри чат с ботом')); buzz('medium'); } catch (e) { if (e.message === 'closed') { toast(tr('Разреши боту писать тебе и повтори')); try { tg.requestWriteAccess(); } catch {} } else { console.error(e); toast(tr('Не отправилось, попробуй ещё раз')); } }
        work = false; if (layers[layers.length - 1] === L) L.keepY(); } } };
  open(L);
}
/* Сообщение Telegram не длиннее 4096 знаков, поэтому большой список делится на части */
function listText(x) {
  const parts = []; let cur = `📁 <b>${esc(x.n)}</b>\n${count(x.f)}\n`;
  for (const s of [...x.f.map(live).map((f, i) => `${i + 1}. ${isTv(f) ? '📺 ' : ''}${esc(f.t)}${f.y ? ` (${f.y})` : ''}`), `\n${tr('Подбери фильм под своё настроение:')} ${link()}`]) { if (cur.length + s.length > 3900) { parts.push(cur); cur = s; } else cur += '\n' + s; }
  return [...parts, cur];
}
function openPut(c) {
  const L = { draw() { paint(`${topBar(tr('В мой список'), tr('Готово'))}<p class="sub">${esc(c.t)}</p><div style="margin:12px 0">${myLists().map(l => `<button class="tog" data-inl="${l.id}" aria-pressed="${l.f.some(x => x.id === c.id)}"><span>${esc(l.n)}<small style="display:block">${count(l.f)}</small></span></button>`).join('')}</div>${nameBox(myLists().length ? tr('Или создай новый список') : tr('Название нового списка'))}`); },
    enter() { L.make(); }, make() { const l = newList($('lnew').value); if (l) { inList(l, c, true); L.draw(); } },
    click(b) { if ('newl' in b.dataset) return L.make(); const l = b.dataset.inl && myList(b.dataset.inl); if (l) { inList(l, c, !l.f.some(x => x.id === c.id)); const y = over.scrollTop; L.draw(); over.scrollTop = y; } } };
  open(L);
}
/* ───────── Хронология, люди и похожее в карточке ─────────
   Части одной серии берём из TMDB, приквелы и спин-оффы из saga.js. Найденное запоминаем на месяц, чтобы не искать заново */
const SG = window.WMSaga, ymd = m => m.release_date || '', nm = o => lang === 'en' ? o.en : o.ru;
const BR = { pre: tr('Приквел'), spin: tr('Спин-офф'), next: tr('Продолжение'), re: tr('Перезапуск') };
async function sagaOf(f) {
  const S = SG.find(f.o, f.y, isTv(f)); if (!S) return null;
  const key = `saga.${TL}.${SG.key(S.name.en)}`, old = ls.get(key), box = old && Date.now() - old.at < 30 * 864e5 ? old : { at: Date.now(), m: {} }; let miss = false;
  const get = async i => { const k = i.k + i.y + (i.tv ? 't' : ''); if (box.m[k] !== undefined) return box.m[k];
    const ask = async y => { const r = await tm(i.tv ? 'search/tv' : 'search/movie', { query: i.t, include_adult: false, ...(y ? { [i.tv ? 'first_air_date_year' : 'primary_release_year']: i.y } : {}) }); return SG.choose(i, (r.results || []).map(m => i.tv ? T.norm(m) : m)); };
    try { const m = await ask(true) || await ask(false); return box.m[k] = m ? { ...card(m), d: ymd(m) } : 0; } catch { miss = true; return 0; } };
  const parts = (await Promise.all(S.parts.map(async p => ({ kind: p.kind, name: nm(p.name), items: (await Promise.all(p.items.map(get))).filter(Boolean) })))).filter(p => p.items.length);
  if (!miss) ls.set(key, box); return { name: nm(S.name), parts };
}
async function treeOf(f, D) {
  const C0 = D.belongs_to_collection, [S, c] = await Promise.all([sagaOf(f), C0 ? tm('collection/' + C0.id).catch(() => null) : null]);
  const L = ((c || {}).parts || []).filter(m => !m.adult && (m.poster_path || ymd(m))).sort((a, b) => (ymd(a) || '9').localeCompare(ymd(b) || '9')).map(m => ({ ...card(m), d: ymd(m) }));
  if (S) { const has = id => S.parts.some(p => p.items.some(x => x.id === id)), own = S.parts.find(p => p.items.some(x => x.id === f.id)); if (!own) return L.length > 1 ? { name: window.WMSwipe.title(c.name), parts: [{ kind: 'main', items: L }] } : null; own.items.push(...L.filter(x => !has(x.id))); return S; }
  if (L.length < 2) return null;
  /* Метки «приквел» и «спин-офф» есть в ключевых словах самих фильмов */
  if (L.length <= 14) await Promise.all(L.map(async x => { try { const w = ((await detail(x.id)).keywords.keywords || []).map(k => k.name.toLowerCase()); x.tag = w.includes('prequel') ? BR.pre : w.some(k => /^spin.?off$/.test(k)) ? BR.spin : ''; } catch {} }));
  return { name: window.WMSwipe.title(c.name), parts: [{ kind: 'main', items: L }] };
}
const JOBS = [[/^Director$/, tr('Режиссёр')], [/^(Screenplay|Writer|Teleplay)$/, tr('Сценарий')], [/^(Novel|Book|Comic Book|Characters|Short Story)$/, tr('Автор первоисточника')], [/^Director of Photography$/, tr('Оператор')], [/^Original Music Composer$/, tr('Композитор')], [/^(Producer|Executive Producer)$/, tr('Продюсер')], [/^Editor$/, tr('Монтаж')], [/^Production Design$/, tr('Художник')]];
const crewOf = D => { const A = [...((D.created_by || []).map(c => ({ ...c, t: tr('Создатель') })))]; for (const [re, t] of JOBS) { const L = D.credits.crew.filter(c => re.test(c.job)).filter((c, i, B) => B.findIndex(x => x.id === c.id) === i).slice(0, t === tr('Режиссёр') ? 4 : 2); A.push(...L.map(c => ({ ...c, t }))); } const M = new Map(); for (const c of A) if (c.id) M.has(c.id) ? M.get(c.id).t.includes(c.t) || M.get(c.id).t.push(c.t) : M.set(c.id, { ...c, t: [c.t] }); return [...M.values()]; };
const face3 = (c, t) => `<button class="pf" data-who="${c.id}">${img(c.profile_path, c.name, 'w185')}<b>${esc(c.name)}</b><small>${esc(t)}</small></button>`;
const got = f => { const x = films.get(f.id) || {}; return x.status === 'seen' ? `<i class="ok">${x.rating || ic('check')}</i>` : x.status === 'want' ? `<i>${ic('mark')}</i>` : ''; };
const poster2 = (f, t) => `<button class="pt" data-open="${f.id}" aria-label="${esc(f.t)}"><span>${img(f.p, f.t, 'w185')}${got(f)}</span><b>${esc(f.t)}</b><small>${t}</small></button>`;
const regionName = (c, n) => { try { return new Intl.DisplayNames([lang === 'uz' ? 'ru' : lang], { type: 'region' }).of(c) || n; } catch { return n; } };
function extras(id, redraw) {
  let tree, recs2, all = false, sure = false; const items = () => tree ? tree.parts.flatMap(p => p.items) : [];
  const node = (x, cur, tag) => `<button class="nd${x.id === cur ? ' cur' : ''}" ${x.id === cur ? 'aria-current="true" disabled' : `data-open="${x.id}"`}>${img(x.p, x.t, 'w92')}<span><b>${esc(x.t)}</b><small>${[x.y || tr('дата неизвестна'), isTv(x) && tr('сериал'), x.d && x.d > today() && tr('ещё не вышел'), x.id === cur ? `<em>${tr('ты здесь')}</em>` : tag && `<em>${tag}</em>`].filter(Boolean).join(' · ')}</small></span>${got(x)}</button>`;
  const treeBox = () => { if (!tree) return ''; const A = items(), at = A.findIndex(x => x.id === id), n = A.length, seen = A.filter(x => (films.get(x.id) || {}).status === 'seen').length, short = !all && n > 12, free = A.filter(x => !films.has(x.id)).length; let i = -1;
    return `<section class="xs" id="x-tree"><h3>${tr('Хронология')}</h3><p class="sub">${esc(tree.name)}</p><div class="pgb" style="margin-top:8px">${bar(seen, n)}<small>${tr('Посмотрено')} ${seen} ${tr('из')} ${n}</small></div><div class="tree">${tree.parts.map(p => { const main = p.kind === 'main', rows = p.items.map(x => { i++; if (short && Math.abs(i - at) > 4) return ''; return node(x, id, x.tag || (main && A.length > 1 ? p.items[p.items.indexOf(x) + 1]?.id === id ? tr('предыдущая часть') : p.items[p.items.indexOf(x) - 1]?.id === id ? tr('следующая часть') : '' : '')); }).join(''); return rows ? `<div class="br k-${p.kind}">${main ? tree.parts.length > 1 ? `<p class="brh">${esc(p.name)}</p>` : '' : `<p class="brh"><em>${BR[p.kind]}</em> ${esc(p.name)}</p>`}${rows}</div>` : ''; }).join('')}</div>${short ? `<button class="sec wide" data-x="all">${tr('Показать всю цепочку')} (${n})</button>` : ''}${free > 1 ? `<button class="sec wide" style="margin-top:8px" data-x="want">${ic('mark')} ${sure ? tr('Точно добавить столько сразу?') : tr('Добавить остальные в «Хочу посмотреть»')} (${free})</button>` : ''}</section>`; };
  const facts = D => { const mo = v => v >= 1e9 ? `$${dec((v / 1e9).toFixed(1))} ${tr('млрд')}` : `$${Math.round(v / 1e6)} ${tr('млн')}`; return [D.tagline && [tr('Слоган'), `«${esc(D.tagline)}»`], (D.production_countries || []).length && [tr('Страна'), D.production_countries.slice(0, 3).map(c => esc(regionName(c.iso_3166_1, c.name))).join(', ')], (D.networks || []).length && [tr('Канал'), D.networks.slice(0, 2).map(c => esc(c.name)).join(', ')], (D.production_companies || []).length && [tr('Студия'), D.production_companies.slice(0, 3).map(c => esc(c.name)).join(', ')], D.budget >= 1e6 && [tr('Бюджет'), mo(D.budget)], D.revenue >= 1e6 && [tr('Сборы в мире'), mo(D.revenue)]].filter(Boolean); };
  return {
    find: i => [...items(), ...(recs2 || [])].find(x => x.id === i),
    jump: D => { const A = [tree && ['tree', tr('Хронология')], D && D.credits.cast.length && ['cast', tr('Актёры')], D && crewOf(D).length && ['crew', tr('Съёмочная группа')], recs2 && recs2.length && ['rec', tr('Похожие')]].filter(Boolean); return A.length ? `<div class="chips jmp">${A.map(([k, t]) => `<button class="chip" data-x="${k}">${t}</button>`).join('')}</div>` : ''; },
    html: (f, D) => { const C1 = D.credits.cast.slice(0, 20), W1 = crewOf(D), F1 = facts(D), R1 = (recs2 || []).filter(x => !items().some(y => y.id === x.id));
      return `${treeBox()}${C1.length ? `<section class="xs" id="x-cast"><h3>${tr('Актёры')}</h3><div class="hs">${C1.map(c => face3(c, c.character || '')).join('')}</div></section>` : ''}${W1.length ? `<section class="xs" id="x-crew"><h3>${tr('Съёмочная группа')}</h3><div class="hs">${W1.map(c => face3(c, c.t.join(', '))).join('')}</div></section>` : ''}${F1.length ? `<section class="xs"><h3>${tr('О производстве')}</h3><dl class="fx">${F1.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></section>` : ''}${R1.length ? `<section class="xs" id="x-rec"><h3>${tr('Похожие')}</h3><div class="hs">${R1.map(x => poster2(x, [x.y, x.v && '★\u00a0' + dec(x.v.toFixed(1))].filter(Boolean).join(' · '))).join('')}</div></section>` : ''}`; },
    click: k => { if (k === 'all') { all = true; return redraw(); } if (k === 'want') { const A = items().filter(x => !films.has(x.id)); if (A.length > 12 && !sure) { sure = true; return redraw(); } for (const { d, tag, ...c } of A) put(c, { status: 'want', added: Date.now() }); buzz(); toast(`${tr('Добавил в «Хочу посмотреть»')}: ${A.length}`); return redraw(); } const el = $('x-' + k); if (el) over.scrollTo({ top: over.scrollTop + el.getBoundingClientRect().top - 90, behavior: 'smooth' }); },
    load: (f, D) => { treeOf(f, D).then(t => { tree = t; if (t) redraw(); }).catch(() => {});
      tm(`${isTv(f) ? 'tv' : 'movie'}/${Math.abs(id)}/recommendations`).then(r => { recs2 = (r.results || []).map(m => isTv(f) ? T.norm(m) : m).filter(m => m.poster_path && !m.adult && !m.ban).slice(0, 15).map(m => ({ ...card(m), v: m.vote_average })); redraw(); }).catch(() => {}); }
  };
}
/* ───────── Страница актёра, режиссёра и других ───────── */
const ROLE = { cast: tr('Актёр'), dir: tr('Режиссёр'), wri: tr('Сценарист'), cre: tr('Создатель'), pro: tr('Продюсер'), mus: tr('Композитор'), cam: tr('Оператор') }, DEP = { Acting: 'cast', Directing: 'dir', Writing: 'wri', Production: 'pro', Sound: 'mus', Camera: 'cam', Creator: 'cre' };
const roleOf = j => /^Director$/.test(j) ? 'dir' : /^(Screenplay|Writer|Story|Teleplay|Novel)$/.test(j) ? 'wri' : j === 'Creator' ? 'cre' : /^(Producer|Executive Producer)$/.test(j) ? 'pro' : j === 'Original Music Composer' ? 'mus' : j === 'Director of Photography' ? 'cam' : '';
function works(P) {
  const R = {}, add = (r, m) => { if (!r || m.adult || !m.poster_path) return; const x = m.media_type === 'tv' ? T.norm(m) : m; if (x.ban || r === 'cast' && /^(self|himself|herself|сам[аи]?)\b/i.test(m.character || '')) return; const A = R[r] ||= []; if (!A.some(y => y.id === x.id)) A.push({ ...card(x), d: ymd(x), n: m.vote_count || 0, v: m.vote_average, ch: r === 'cast' ? m.character : '' }); };
  const C = P.combined_credits || {}; for (const m of C.cast || []) add('cast', m); for (const m of C.crew || []) add(roleOf(m.job), m); return R;
}
function openPerson(id) {
  let P = null, R = {}, role = '', k = '', by = 'top', n = 24, bad = false, full = false; const on = () => layers[layers.length - 1] === L;
  const L = { find: i => Object.values(R).flat().find(f => f.id === i), draw() {
    if (!P) return paint(`${topBar('')}<p class="sub">${bad ? `${tr('Нет связи')}. <button class="txt" data-re5>${tr('Повторить')}</button>` : tr('Загружаю…')}</p>`);
    const A0 = R[role] || [], A = A0.filter(f => !k || (k === 'tv') === isTv(f)).sort((a, b) => by === 'top' ? b.n - a.n : (b.d || '9').localeCompare(a.d || '9')), all = [...new Map(Object.values(R).flat().map(f => [f.id, f])).values()], seen = all.filter(f => (films.get(f.id) || {}).status === 'seen').length, both = A0.some(isTv) && A0.some(f => !isTv(f));
    const age = P.birthday ? Math.floor(((P.deathday ? +new Date(P.deathday) : Date.now()) - +new Date(P.birthday)) / 31556952e3) : 0, bio = P.biography || '';
    paint(`${topBar('')}<div class="fh prs">${img(P.profile_path, P.name)}<div><h2 style="font-size:25px">${esc(P.name)}</h2><p class="sub">${Object.keys(ROLE).filter(r => R[r]).sort((a, b) => (b === DEP[P.known_for_department]) - (a === DEP[P.known_for_department]) || R[b].length - R[a].length).slice(0, 3).map(r => ROLE[r]).join(', ')}</p><p class="sub">${[P.birthday && `${day2(P.birthday)}${P.deathday ? ` – ${day2(P.deathday)}` : ''}`, age && `${tr('возраст')} ${age}`].filter(Boolean).join(', ')}</p><p class="sub">${esc(P.place_of_birth || '')}</p></div></div>
    ${all.length ? `<div class="pgb" style="margin-top:16px">${bar(seen, all.length)}<small>${tr('Посмотрено')} ${seen} ${tr('из')} ${all.length}</small></div>` : ''}
    ${bio ? `<p style="margin-top:12px">${esc(full || bio.length < 320 ? bio : bio.slice(0, 280).replace(/\s+\S*$/, '') + '…')}</p>${!full && bio.length >= 320 ? `<button class="txt" data-bio>${tr('Читать дальше')}</button>` : ''}` : ''}
    ${Object.keys(R).length > 1 ? `<div class="chips" style="margin-top:16px">${Object.keys(ROLE).filter(r => R[r]).map(r => `<button class="chip" data-role="${r}" aria-pressed="${r === role}">${ROLE[r]} <small>${R[r].length}</small></button>`).join('')}</div>` : ''}
    <div class="chips">${[['top', tr('Известные')], ['new', tr('По дате')]].map(([x, t]) => `<button class="chip" data-by="${x}" aria-pressed="${by === x}">${t}</button>`).join('')}${both ? [['film', tr('Фильмы')], ['tv', tr('Сериалы')]].map(([x, t]) => `<button class="chip" data-k2="${x}" aria-pressed="${k === x}">${ic(x)} ${t}</button>`).join('') : ''}</div>
    <div class="pts">${A.slice(0, n).map(f => poster2(f, [f.y, esc(f.ch || '')].filter(Boolean).join(' · '))).join('') || `<p class="sub">${tr('Здесь пока пусто.')}</p>`}</div>${A.length > n ? `<button class="sec wide" style="margin-top:14px" data-more>${tr('Показать ещё')}</button>` : ''}`);
  }, keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
  click(b) { const d = b.dataset; if ('re5' in d) { bad = false; L.draw(); return load(); } if ('bio' in d) full = true; else if (d.role) { role = d.role; k = ''; n = 24; } else if (d.by) { by = d.by; n = 24; } else if (d.k2) { k = k === d.k2 ? '' : d.k2; n = 24; } else if ('more' in d) n += 24; else return; L.keepY(); } };
  async function load() { try { P = await tm('person/' + id, { append_to_response: 'combined_credits' }); R = works(P); const m = DEP[P.known_for_department]; role = R[m] ? m : Object.keys(R).sort((a, b) => R[b].length - R[a].length)[0] || ''; } catch { bad = true; } if (on()) { L.draw(); over.scrollTop = 0; } }
  open(L); load();
}
/* Люди в поиске */
async function searchPeople(q) { try { const r = await tm('search/person', { query: q, include_adult: false }); return (r.results || []).filter(p => !p.adult && (p.profile_path || p.popularity > 1)).slice(0, 4); } catch { return []; } }
const personRow = p => `<button class="row pr" data-who="${p.id}">${img(p.profile_path, p.name, 'w185')}<span><b>${esc(p.name)}</b><small>${[ROLE[DEP[p.known_for_department]], (p.known_for || []).map(m => m.title || m.name).filter(Boolean).slice(0, 2).map(esc).join(', ')].filter(Boolean).join(' · ')}</small></span><span class="num"></span></button>`;
/* ───────── Карточка фильма или сериала ───────── */
function openFilm(base) {
  let D = null, bad = false, uz = lang === 'uz' ? null : 0; const cur = () => films.get(base.id) || { ...base, status: undefined };
  const more2 = extras(base.id, () => fresh());
  const L = { find: i => more2.find(i), draw() {
    const f = cur(), S = f.status === 'seen';
    const bd = D && D.backdrop_path; paint(`${topBar('')}<div class="bd${bd ? '' : ' soft'}" aria-hidden="true">${bd || f.p ? img(bd || f.p, '', bd ? 'w780' : 'w342') : ''}</div><div class="fh">${img(f.p, f.t)}<div><h2 style="font-size:25px">${esc(f.t)}</h2><p class="sub">${f.o !== f.t ? esc(f.o) : ''}</p><p class="sub">${[f.y, D && (isTv(f) ? about(T.info(D)) : D.runtime && D.runtime + ` ${tr('мин')}`), D && D.vote_average && '★\u00a0' + dec(D.vote_average.toFixed(1))].filter(Boolean).join(' · ')}</p><p class="sub">${(f.g || []).map(g => G[g]).filter(Boolean).slice(0, 3).join(', ')}</p></div></div>${more2.jump(D)}
    <button class="go wide" style="margin-top:16px" data-find="${esc(watchQ(f))}">${ic('play')} ${tr('Смотреть')}</button><p class="sub" style="font-size:14px;margin-top:6px">${tr('Откроется поиск в браузере.')}</p>
    ${isTv(f) && S ? `<label>${tr('Как идёт')}</label><div class="chips three">${[['now', `${ic('play')} ${tr('Смотрю')}`], ['', `${ic('check')} ${tr('Досмотрел')}`], ['drop', `${ic('x')} ${tr('Бросил')}`]].map(([k, t]) => `<button class="chip" data-prog="${k}" aria-pressed="${(f.st || '') === k}">${t}</button>`).join('')}</div>
` : ''}${isTv(f) && D ? track(f, D) : ''}
    <div class="acts">${isTv(f) && !S ? `<button class="sec" data-prog="now">${ic('play')} ${tr('Смотрю сейчас')}</button>` : ''}<button class="sec" data-st="seen">${S ? `${ic('check')} ${tr('В дневнике')}` : `${ic('eye')} ${isTv(f) ? tr('Досмотрел') : tr('Смотрел')}`}</button>${S ? '' : `<button class="sec" data-st="want">${f.status === 'want' ? `${ic('x')} ${tr('Убрать из списка')}` : `${ic('mark')} ${tr('Хочу посмотреть')}`}</button>`}${S ? `<button class="sec" data-fav aria-pressed="${!!f.fav}">${f.fav ? `${ic('fullheart', 'full')} ${tr('Любимый')}` : `${ic('heart')} ${tr('В любимые')}`}</button>` : ''}<button class="sec" data-tolist>${ic('folder')} ${(n => n ? `${tr('В моих списках:')} ${n}` : tr('В мой список'))(myLists().filter(l => l.f.some(x => x.id === f.id)).length)}</button><button class="sec" data-adv>${ic('send')} ${tr('Посоветовать')}</button></div>
    ${S ? `<label>${tr('Оценка')}</label><div class="stars">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button data-star="${n}" aria-pressed="${f.rating === n}">${n}</button>`).join('')}</div>
    <label>${tr('Когда смотрел')}<input type="date" id="fdate" max="${today()}" value="${esc(f.date || '')}"></label>
    <label>${tr('С кем')}<input id="fwith" maxlength="100" value="${esc(f.with || '')}"></label>
    <label>${isTv(f) ? tr('Отзыв о сериале') : tr('Отзыв о фильме')}<textarea id="freview" maxlength="2000" placeholder="${tr('Например: финал слабый, музыка супер')}">${esc(f.review || '')}</textarea></label>
    <label>${tr('Комментарий для себя')}<textarea id="fnote" maxlength="1000" placeholder="${tr('Например: смотрели с братом на даче')}">${esc(f.note || '')}</textarea></label>
    <button class="tog" data-re aria-pressed="${!!f.re}" style="margin-top:10px">${tr('Смотрел не один раз')}</button><p class="sub" style="margin-top:12px;font-size:14px">${tr('Сохраняется само. Отзыв и комментарий видишь только ты.')}</p><button class="sec bad" data-st="">${tr('Убрать из дневника')}</button>` : ''}
    ${D ? `${D.overview ? uz === null ? `<p class="sub" style="margin-top:18px">${tr('Перевожу описание…')}</p>` : `<p style="margin-top:18px">${esc(uz && uz.text || D.overview)}</p>${uz && uz.auto ? `<p class="sub" style="font-size:14px">${tr('Автоматический перевод')}</p>` : ''}` : ''}${more2.html(f, D)}${dubBox(f, D)}` : `<p class="sub" style="margin-top:18px">${bad ? tr('Описание не загрузилось') : tr('Загружаю описание…')}</p>`}`);
  }, keep() { const f = films.get(base.id); if (!f || f.status !== 'seen') return; const v = { date: $('fdate').value, with: $('fwith').value.trim(), review: $('freview').value.trim(), note: $('fnote').value.trim() }; if (Object.keys(v).some(k => (f[k] || '') !== v[k])) setFilm(f, v); },
  redraw() { const y = over.scrollTop, hs = [...over.querySelectorAll('.xs[id]')].map(e => [e.id, (e.querySelector('.hs') || {}).scrollLeft]); L.draw(); over.scrollTop = y; for (const [i, x] of hs) { const e = x && $(i); if (e) e.querySelector('.hs').scrollLeft = x; } },
  close() { if ($('fdate')) L.keep(); },
  click(b) { const d = b.dataset, f = cur();
    if (d.find) return web(d.find);
    if (d.x) return more2.click(d.x);
    if ($('fdate')) L.keep(); const g = cur();
    if ('eps' in d) { L.y = over.scrollTop; return openEps(g, D); }
    if (d.nx) return tickNext(g, D).then(() => { if (layers[layers.length - 1] === L) L.redraw(); }, () => toast(tr('Нет связи, попробуй ещё раз')));
    if ('adv' in d) { L.y = over.scrollTop; return openAdvise(g); }
    if ('tolist' in d) { L.y = over.scrollTop; return openPut(g); }
    if (d.prog != null) { setFilm(g, { status: 'seen', st: d.prog, sn: d.prog ? g.sn || 1 : null, ...(d.prog === 'now' ? D && f.st !== 'now' && f.ep ? E.patch(g, D, E.marks(g, D), today(), Date.now()) : { lw: Date.now() } : d.prog ? {} : { ep: null, nx: null, wn: null, en: null, air: null }), s: D && D.number_of_seasons || g.s, hide: null, ...(f.status === 'seen' ? {} : { added: Date.now() }), ...(!d.prog && f.st === 'now' && !g.date ? { date: today() } : {}) }); buzz(); }
    else if (d.st === 'seen') { if (f.status !== 'seen') { setFilm(g, { status: 'seen', date: today(), added: Date.now(), hide: null }); buzz(); } }
    else if (d.st === 'want') setFilm(g, f.status === 'want' ? { status: null } : { status: 'want', added: Date.now(), hide: null });
    else if (d.st === '') { unlearn(f.id); if (me.rated) delete me.rated[f.id]; put(g, { status: null, st: null, sn: null }); saveMe(); toast(tr('Убрал из дневника')); }
    else if (d.star) { setFilm(g, { rating: g.rating === +d.star ? null : +d.star }); buzz(); }
    else if ('fav' in d) setFilm(g, { fav: !g.fav });
    else if ('re' in d) setFilm(g, { re: !g.re }); else return;
    L.redraw(); } };
  open(L);
  const on = () => layers[layers.length - 1] === L;
  const fresh = () => { if (on()) { if ($('fdate')) L.keep(); if (!over.contains(document.activeElement) || !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) L.redraw(); } };
  if (uz === null) aboutUz(base.id).then(r => { uz = r; }, () => { uz = 0; }).then(fresh);
  detail(base.id).then(m => { D = m; more2.load({ ...card(m), ...base, o: m.original_title, y: +(m.release_date || '').slice(0, 4) || base.y }, m); if (on()) { if ($('fdate')) L.keep(); if (!over.contains(document.activeElement) || !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) L.redraw(); } }).catch(() => { bad = true; if (on()) { if ($('fdate')) L.keep(); L.redraw(); } });
}
over.addEventListener('change', () => { const l = layers[layers.length - 1]; if (l && l.keep && $('fdate')) l.keep(); });

/* ───────── Трекер серий ─────────
   Подсчёты в episodes.js. Отмеченная серия сразу сдвигает «что дальше», поэтому на полке всегда видно, где остановился */
const day2 = d => d ? d.split('-').reverse().join('.') : '';
const place = nx => lang === 'uz' ? `${nx[0]}-fasl, ${nx[1]}-qism` : `${tr('Сезон')} ${nx[0]}, ${tr('серия')} ${nx[1]}`;
const season = (id, n) => tm(`tv/${-id}/season/${n}`);
const waitNew = f => f.air && f.air >= today() ? `${tr('Новая серия:')} ${day2(f.air)}` : tr('Ты посмотрел всё, что вышло');
function saveEps(f, D, M) {
  const was = films.get(f.id) || {}, n = setFilm(f, { ...(was.status === 'seen' ? {} : { added: Date.now() }), ...E.patch(f, D, M, today(), Date.now()) }); buzz();
  if (!n.st) toast(tr('Сериал досмотрен. Поставь ему оценку')); else if (!n.nx && was.nx) toast(waitNew(n));
  else if (n.nx && n.nx[1] === 1) season(f.id, n.nx[0]).then(r => { const a = ((r.episodes || [])[0] || {}).episode_number, x = films.get(f.id); if (a > 1 && x && x.nx && x.nx[0] === n.nx[0] && x.nx[1] === 1) put(x, { nx: [n.nx[0], a] }); }).catch(() => {});   // сквозной счёт серий
  return n;
}
async function tickNext(f, D) { const M = E.marks(f, D), S = E.seasons(D), nx = f.nx || E.next(M, S), s = nx && S.find(s => s.n === nx[0]); if (!s) return; if (nx[1] > s.c) E.exact(s, (await season(f.id, s.n)).episodes, today()); E.set(M, s, nx[1], true); return saveEps(f, D, M); }
const bar = (w, n) => `<span class="pg"><i style="width:${n ? 100 * w / n : 0}%"></i></span>`;
/* Блок в карточке сериала */
function track(f, D) {
  const S = E.seasons(D); if (!S.length) return ''; const M = E.marks(f, D), n = S.reduce((a, s) => a + s.c, 0), w = S.reduce((a, s) => a + E.cnt(M, s), 0), nx = f.st === 'now' && f.nx || E.next(M, S);
  return `<div class="trk"><h3>${ic('tv')} ${tr('Серии')}</h3><div class="pgb">${bar(w, n)}<small>${w ? `${tr('Посмотрено')} ${w} ${tr('из')} ${n}` : tr('Ставь галочки, и я запомню, на какой серии ты остановился.')}</small></div>${nx ? `<button class="tick1" data-nx="1"><span><small>${w ? tr('Дальше') : tr('Начать с')}</small><b>${place(nx)}</b></span><i>${ic('check')} ${tr('Посмотрел')}</i></button>` : `<p class="sub">${waitNew(f)}</p>`}<button class="sec" data-eps>${tr('Все серии и сезоны')} ${ic('right')}</button></div>`;
}
/* Полка «Смотрю сейчас»: на главной и в «Моём кино» */
const nowTv = () => list('seen').filter(f => isTv(f) && f.st === 'now').sort((a, b) => !!b.nx - !!a.nx || (b.lw || b.added || 0) - (a.lw || a.added || 0));
const shelf = () => { const L = nowTv(); if (!L.length) return ''; setTimeout(freshTv); return `<section class="shelf"><h3>${tr('Смотрю сейчас')}</h3><div>${L.map(f => `<article><button data-open="${f.id}" aria-label="${esc(f.t)}">${img(f.p, f.t, 'w185')}</button><div><b>${esc(f.t)}</b><small>${f.nx ? place(f.nx) : f.en ? waitNew(f) : `${tr('Сезон')} ${f.sn || 1}`}</small>${f.en ? bar(f.wn, f.en) : ''}${f.nx ? `<button class="sec" data-tick="${f.id}">${ic('check')} ${tr('Посмотрел')}</button>` : f.en ? '' : `<button class="sec" data-open="${f.id}">${tr('Отметить серии')}</button>`}</div></article>`).join('')}</div></section>`; };
/* Вышла ли новая серия у того, что смотрю: проверяем раз за запуск */
let tvFresh = false;
async function freshTv() {
  if (tvFresh) return; tvFresh = true; let ch = false;
  for (const f of nowTv().filter(f => f.en && (!f.nx || f.air && f.air < today())).slice(0, 12)) try { const D = await detail(f.id), x = films.get(f.id), n = E.patch(x, D, E.marks(x, D), today(), x.lw); if (n.en !== x.en || n.air !== (x.air || null)) { delete n.date; put(x, n); ch = true; } } catch {}
  if (ch && !layers.length && atHome()) draw();
}
async function tickShelf(id) { const f = films.get(id); try { const D = await detail(id); if (films.get(id) !== f) return; await tickNext(f, D); if (!layers.length) draw(); if (!films.get(id).st) openFilm(films.get(id)); } catch { toast(tr('Нет связи, попробуй ещё раз')); } }
/* Все серии: сезоны кнопками, у каждой серии галочка */
function openEps(base, D) {
  const S = E.seasons(D), cur = () => films.get(base.id) || { ...base, status: undefined }, M0 = E.marks(cur(), D), nx0 = cur().nx || E.next(M0, S), at = {}; let sn = nx0 ? nx0[0] : S[S.length - 1].n, gap = null, bad = false;
  const s = () => S.find(x => x.n === sn), on = () => layers[layers.length - 1] === L;
  async function load(n) { if (at[n]) return; bad = false; try { const r = await season(base.id, n), x = S.find(x => x.n === n); at[n] = (r.episodes || []).filter(e => e.episode_number > 0); E.exact(x, at[n], today()); } catch { bad = true; } if (on() && n === sn) L.keepY(); }
  const L = { draw() {
    const f = cur(), M = E.marks(f, D), x = s(), n = S.reduce((a, s) => a + s.c, 0), w = S.reduce((a, s) => a + E.cnt(M, s), 0), A = at[sn], all = E.cnt(M, x) >= x.c;
    paint(`${topBar(f.t)}<div class="pgb">${bar(w, n)}<small>${tr('Посмотрено')} ${w} ${tr('из')} ${n}</small></div>
    <div class="chips seas" role="group" aria-label="${tr('Сезоны')}">${S.map(s => { const c = E.cnt(M, s); return `<button class="chip" data-sn="${s.n}" aria-pressed="${s.n === sn}" aria-label="${tr('Сезон')} ${s.n}: ${c} ${tr('из')} ${s.c}">${s.n}${c >= s.c ? ic('check') : c ? `<small>${c}/${s.c}</small>` : ''}</button>`; }).join('')}</div>
    <div class="qh"><h3>${tr('Сезон')} ${sn}</h3><button class="sec" data-all>${all ? `${ic('x')} ${tr('Снять все')}` : `${ic('check')} ${tr('Весь сезон')}`}</button></div>
    ${A ? A.map(e => { const k = e.episode_number, late = !!e.air_date && e.air_date > today(), y = E.has(M, x, k); return `<button class="epi${y ? ' done' : ''}" data-e="${k}" aria-pressed="${y}" ${late ? 'disabled' : ''}><b>${k}</b><span>${esc(e.name || '')}<small>${[late ? `${tr('Выйдет')} ${day2(e.air_date)}` : day2(e.air_date), e.runtime && `${e.runtime} ${tr('мин')}`].filter(Boolean).join(' · ')}</small></span><i>${y ? ic('check') : ''}</i></button>${gap === k ? `<button class="sec gapb" data-gap="${k}">${tr('Отметить и все серии до этой')}</button>` : ''}`; }).join('') : bad ? `<p class="sub">${tr('Нет связи')}. <button class="txt" data-re3>${tr('Повторить')}</button></p>` : `<p class="sub">${tr('Загружаю…')}</p>`}`);
    const c = over.querySelector('.seas [aria-pressed=true]'); if (c) c.parentNode.scrollLeft = c.offsetLeft - 120;
  }, keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
  click(b) { const d = b.dataset, f = cur();
    if (d.sn) { sn = +d.sn; gap = null; L.keepY(); return load(sn); }
    if ('re3' in d) return load(sn);
    const M = E.marks(f, D), x = s();
    if (d.gap) { E.upto(M, S, x, +d.gap); gap = null; }
    else if ('all' in d) { const c = E.cnt(M, x) >= x.c; M[sn] = c ? new Set() : E.full(x); gap = null; if (!c && S.some(y => y.n < sn && E.cnt(M, y) < y.c)) gap = E.nums(x)[x.c - 1]; }
    else if (d.e) { const k = +d.e, y = !E.has(M, x, k); E.set(M, x, k, y); gap = y && (S.some(z => z.n < sn && E.cnt(M, z) < z.c) || E.nums(x).some(i => i < k && !E.has(M, x, i))) ? k : null; }
    else return;
    const n = saveEps(f, D, M); if (!n.st) return back();
    if (d.e && x.c && E.cnt(M, x) >= x.c && n.nx && n.nx[0] > sn && !gap) toast(`${tr('Сезон')} ${sn}: ${tr('всё посмотрено')}`);
    L.keepY(); } };
  open(L); load(sn);
}

/* ───────── Мои серии и расписание ─────────
   Одна страница с двумя вкладками. Отметки те же, что в карточке сериала */
const addDay = n => { const d = new Date(); d.setDate(d.getDate() + n); return dstr(d); };
const WD = [tr('вс'), tr('пн'), tr('вт'), tr('ср'), tr('чт'), tr('пт'), tr('сб')];
const dayName = d => d === today() ? tr('Сегодня') : d === addDay(1) ? tr('Завтра') : d === addDay(-1) ? tr('Вчера') : `${WD[new Date(d + 'T12:00').getDay()]}, ${day2(d).slice(0, 5)}${d.slice(0, 4) === today().slice(0, 4) ? '' : '.' + d.slice(0, 4)}`;
/* Сезоны, в которых есть свежие или будущие серии. Отменённые и давно законченные не спрашиваем */
async function airing(f, from) {
  const D = await detail(f.id), nx = D.next_episode_to_air, la = D.last_episode_to_air, N = new Set(); if (la && la.air_date >= from) N.add(la.season_number); if (nx) N.add(nx.season_number); if (!N.size && (D.release_date || '') >= from) N.add(1);
  const seasons = (await Promise.all([...N].filter(n => n > 0).map(n => season(f.id, n).then(r => ({ n, eps: r.episodes || [] }), () => ({ n, eps: [] })))));
  /* Список серий ещё пуст, но дата известна: хотя бы её и покажем */
  for (const s of seasons) { const k = nx && nx.season_number === s.n ? nx : !nx && s.n === 1 && D.release_date >= from ? { air_date: D.release_date, episode_number: 1 } : null; if (k && !s.eps.some(e => e.air_date >= k.air_date)) s.eps = [...s.eps.filter(e => e.episode_number !== k.episode_number), k].sort((a, b) => a.episode_number - b.episode_number); }
  return { f: films.get(f.id) || f, D, seasons };
}
function openShows(tab0) {
  let t = tab0, who = 'my', q = '', R = null, tm1, all = false, span = 14; const cal = { my: null, new: null }, wait = {}, FROM = addDay(-7);
  const on = () => layers[layers.length - 1] === L, tv = s => list(s).filter(isTv), rowE = (f, r = '') => row(f, r).replace('data-open', 'data-eps');
  const res = () => !q ? '' : !R ? `<p class="sub" style="padding:12px 0">${tr('Ищу…')}</p>` : R.map(f => rowE(f, { seen: ic('check'), want: ic('mark') }[(films.get(f.id) || {}).status] || '')).join('') || `<p class="sub" style="padding:12px 0">${tr('Ничего не нашлось')}</p>`;
  function mine() {
    const N = nowTv(), W0 = tv('want'), S = tv('seen').filter(f => !f.st).sort((a, b) => (b.added || 0) - (a.added || 0)), cut = all ? S : S.slice(0, 8);
    return `<label class="find">${ic('search')}<input id="sfind" type="search" placeholder="${tr('Найти сериал и отметить серии')}" value="${esc(q)}" aria-label="${tr('Найти сериал и отметить серии')}"></label><div id="sres">${res()}</div>
    ${N.length ? `<h3 class="sec3">${tr('Смотрю сейчас')}</h3><div class="shows">${N.map(f => `<article><button data-eps="${f.id}" aria-label="${esc(f.t)}">${img(f.p, f.t, 'w185')}</button><div><b>${esc(f.t)}</b><small>${f.nx ? `${tr('Дальше')}: ${place(f.nx)}` : f.en ? waitNew(f) : `${tr('Сезон')} ${f.sn || 1}`}</small>${f.en ? `${bar(f.wn, f.en)}<small>${tr('Посмотрено')} ${f.wn} ${tr('из')} ${f.en}</small>` : ''}<div class="two3">${f.nx ? `<button class="tk" data-tick="${f.id}">${ic('check')} ${tr('Посмотрел')}</button>` : ''}<button class="sec" data-eps="${f.id}">${f.en ? tr('Все серии') : tr('Отметить серии')}</button></div></div></article>`).join('')}</div>` : `<p class="sub" style="margin-top:16px">${tr('Найди сериал, который смотришь, и поставь галочки на просмотренных сериях. Он появится здесь, и я запомню, какая серия следующая.')}</p>`}
    ${W0.length ? `<h3 class="sec3">${tr('Хочу посмотреть')}</h3>${W0.slice(0, 20).map(f => rowE(f)).join('')}` : ''}
    ${S.length ? `<h3 class="sec3">${tr('Досмотрел')}</h3>${cut.map(f => rowE(f, f.rating || '')).join('')}${S.length > cut.length ? `<button class="sec wide" style="margin-top:12px" data-allshows>${tr('Показать все')} (${S.length})</button>` : ''}` : ''}`;
  }
  const item = y => { const f = y.f, c = films.get(f.id) || {}, my = who === 'my', M = my && c.status === 'seen' ? E.marks(c, y.x.D) : null, S = M && E.seasons(y.x.D).find(s => s.n === y.s), out = y.day <= today();
    let done = !!S && out; if (done) for (let i = y.a; i <= y.b; i++) if (!E.has(M, S, i)) done = false;
    const what = y.b > y.a ? lang === 'uz' ? `${y.s}-fasl, ${y.a}–${y.b}-qismlar` : `${tr('Сезон')} ${y.s}, ${tr('серии')} ${y.a}–${y.b}` : place([y.s, y.a]), tag = y.first ? y.s === 1 ? tr('Премьера') : tr('Новый сезон') : '';
    const line = `<button class="row cr${done ? ' dn' : ''}" ${my && out ? 'data-eps' : 'data-open'}="${f.id}">${img(f.p, f.t, 'w92')}<span><b>${esc(f.t)}</b><small>${tag ? `<em>${tag}</em> ` : ''}${what}${y.name && !/^(Серия|Episode|Эпизод|\d+)/i.test(y.name) ? ` · ${esc(y.name)}` : ''}</small></span><span class="num">${done ? ic('check') : ''}</span></button>`;
    if (my) return line; const w = c.status === 'want', s = c.status === 'seen';
    return `<div class="qr rec">${line}<button class="${s ? 'seen' : w ? 'want' : 'sec'}" data-add="${f.id}" ${s ? 'disabled' : ''} aria-pressed="${w || s}" aria-label="${tr('В моё расписание')}: ${esc(f.t)}">${ic(w || s ? 'check' : 'plus')}</button></div>`; };
  function plan() {
    const C0 = cal[who], my = who === 'my', to = my ? '9999' : addDay(span), days = C0 ? E.calendar(C0, my ? FROM : today(), to) : [], past = days.filter(([d]) => d < today()), fut = days.filter(([d]) => d >= today()), none = my && C0 ? C0.filter(x => x.D.status === 'Returning Series' && !x.seasons.some(s => s.eps.some(e => e.air_date >= today()))) : [];
    const box = A => A.map(([d, Y]) => `<h4 class="dayh${d === today() ? ' td' : ''}">${dayName(d)}</h4>${Y.map(y => item({ ...y, day: d })).join('')}`).join('');
    return `<div class="chips" role="group" aria-label="${tr('Чьё расписание')}">${[['my', tr('Мои сериалы')], ['new', tr('Новые сериалы')]].map(([k, n]) => `<button class="chip" data-who="${k}" aria-pressed="${who === k}">${n}</button>`).join('')}</div>
    ${my ? '' : `<p class="sub">${tr('Популярные сериалы, которые только начались или скоро начнутся. Нажми на плюс, и сериал появится в твоём расписании.')}</p>`}
    ${!C0 ? `<p class="sub" style="padding:14px 0">${tr('Загружаю…')}</p>` : C0.bad ? `<p class="sub" style="padding:14px 0">${tr('Нет связи')}. <button class="txt" data-re4>${tr('Повторить')}</button></p>` : `${fut.length ? box(fut) : `<p class="sub" style="padding:14px 0">${my ? C0.length ? tr('У твоих сериалов пока нет серий с объявленной датой.') : tr('Здесь будут серии сериалов, которые ты смотришь или хочешь посмотреть. Добавь их через «Новые сериалы» или поиск.') : tr('В ближайшие дни ничего не нашлось.')}</p>`}
    ${!my && span < 42 ? `<button class="sec wide" style="margin-top:14px" data-span>${tr('Показать ещё две недели')}</button>` : ''}
    ${past.length ? `<h3 class="sec3">${tr('Вышли за неделю')}</h3>${box(past.reverse())}` : ''}
    ${none.length ? `<h3 class="sec3">${tr('Дата пока неизвестна')}</h3>${none.map(x => row(x.f, '')).join('')}` : ''}
    <p class="sub" style="font-size:14px;margin-top:18px">${tr('Даты по стране, где выходит сериал. У нас серия может появиться на день позже, а озвучка ещё позже.')}</p><button class="sec wide" style="margin-top:10px" data-rems>${ic('bell')} ${tr('Настроить напоминания')}</button>`}`;
  }
  async function load() {
    const k = who; if (cal[k] || wait[k]) return; wait[k] = true;
    try {
      let A; if (k === 'my') A = [...films.values()].filter(f => isTv(f) && (f.status === 'want' || f.status === 'seen' && f.st !== 'drop')).sort((a, b) => (b.st === 'now') - (a.st === 'now') || (b.status === 'want') - (a.status === 'want') || (b.lw || b.added || 0) - (a.lw || a.added || 0)).slice(0, 50);
      else { const P = await some([1, 2].map(page => tm('discover/tv', { sort_by: 'popularity.desc', include_adult: false, 'first_air_date.gte': addDay(-60), 'first_air_date.lte': addDay(42), without_genres: T.BAN.join(','), page }))); A = P.flatMap(r => (r.results || []).map(T.norm)).filter(m => m.poster_path && !m.ban).map(card).filter((f, i, B) => B.findIndex(g => g.id === f.id) === i).slice(0, 24); }
      cal[k] = await some(A.map(f => airing(f, k === 'my' ? FROM : addDay(-60))));
    } catch { cal[k] = Object.assign([], { bad: true }); }
    wait[k] = false; if (on() && t === 'cal' && who === k) L.keepY();
  }
  const L = { find: id => [...(R || []), ...[...(cal.my || []), ...(cal.new || [])].map(x => x.f)].find(f => f.id === id),
    draw() { paint(`${topBar(t === 'my' ? tr('Мои серии') : tr('Расписание серий'))}<div class="segs" role="group">${[['my', 'check', tr('Отметить')], ['cal', 'cal', tr('Расписание')]].map(([k, i, n]) => `<button data-tb="${k}" aria-pressed="${t === k}">${ic(i)} ${n}</button>`).join('')}</div>${t === 'my' ? mine() : plan()}`); if (t === 'cal') load(); },
    keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
    input(e) { if (e.id !== 'sfind') return; q = e.value.trim(); R = null; clearTimeout(tm1); $('sres').innerHTML = res(); if (q) tm1 = setTimeout(async () => { const w = q, r = await search(w, 'tv'); if (w === q) { R = r; const el = $('sres'); if (el && on()) el.innerHTML = res(); } }, 400); },
    async click(b) { const d = b.dataset;
      if (d.tb) { t = d.tb; cal.my = cal.my && cal.my.bad ? null : cal.my; L.draw(); over.scrollTop = 0; return; }
      if (d.who) { who = d.who; return L.keepY(); }
      if ('re4' in d) { cal[who] = null; return L.keepY(); }
      if ('span' in d) { span += 14; return L.keepY(); }
      if ('allshows' in d) { all = true; return L.keepY(); }
      if ('rems' in d) { L.y = over.scrollTop; return openNews(); }
      if (d.add) { const c = L.find(+d.add), f = films.get(c.id), w = f && f.status === 'want'; put(c, { status: w ? null : 'want', hide: null, ...(w ? {} : { added: Date.now() }) }); cal.my = null; buzz(); toast(w ? tr('Убрал из расписания') : tr('Добавил в «Хочу посмотреть» и в твоё расписание')); return L.keepY(); }
      if (d.tick) { b.disabled = true; await tickShelf(+d.tick); if (on()) L.keepY(); return; }
      if (d.eps) { const f = known2(+d.eps); L.y = over.scrollTop; b.disabled = true; try { const D = await detail(f.id); if (!on()) return; cal.my = null; if (E.seasons(D).length) openEps(films.get(f.id) || f, D); else { toast(tr('Ни одна серия ещё не вышла')); openFilm(f); } } catch { toast(tr('Нет связи, попробуй ещё раз')); b.disabled = false; } } } };
  open(L);
}

/* ───────── Вместе: общий вечер ─────────
   Каждый отвечает на своём телефоне. Считает тот телефон, где нажали «Подобрать», виденное кем-то убирает сервер */
const shareTo = (url, text) => { const u = 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text); try { tg.openTelegramLink(u); } catch { window.open(u, '_blank'); } };
const botLink = p => `https://t.me/${info.bot}?start=${p}`;
const roomKind = k => k === 'tv' ? tr('Сериал') : tr('Фильм');
const oops = e => toast(e && e.message === 'limit' ? tr('На сегодня хватит, попробуй завтра') : tr('Нет связи, попробуй ещё раз'));
function openTogether(pre) {
  let kind = 'film', kids = false, F = null, R = null, busy = false; const on = new Set(pre ? [pre] : []);
  const L = { draw() { paint(`${topBar(tr('Выбрать вместе'))}<p class="sub">${tr('Каждый отвечает на вопросы на своём телефоне. Я найду то, что подойдёт всем и чего никто ещё не видел.')}</p>
    <label>${tr('Что смотрим')}</label><div class="chips three">${['film', 'tv'].map(k => `<button class="chip" data-k="${k}" aria-pressed="${kind === k}">${ic(k)} ${roomKind(k)}</button>`).join('')}</div>
    <button class="tog" data-kids aria-pressed="${kids}">${tr('С нами дети')}</button>
    ${F && F.length ? `<label>${tr('Кого позвать')}</label>${F.map(f => `<button class="tog" data-fr="${f.code}" aria-pressed="${on.has(f.code)}">${esc(f.name)}</button>`).join('')}` : ''}
    <button class="go wide" style="margin-top:18px" data-new ${busy ? 'disabled' : ''}>${on.size ? tr('Позвать друзей') : tr('Создать и позвать по ссылке')}</button>
    ${R && R.length ? `<h3 class="sec3">${tr('Недавние')}</h3>${R.map(r => `<button class="line" data-room="${r.id}"><i>${ic(r.kind)}</i><span><b>${r.names ? esc(r.names) : tr('Пока только ты')}</b><small>${r.done ? tr('Подбор готов') : tr('Ещё отвечаете')}</small></span></button>`).join('')}` : ''}`); },
    async click(b) { const d = b.dataset; if (d.k) kind = d.k; else if ('kids' in d) kids = !kids; else if (d.fr) on.has(d.fr) ? on.delete(d.fr) : on.add(d.fr); else if (d.room) return openRoom(d.room);
      else if ('new' in d) { busy = true; L.draw(); try { const r = await post('room', { kind, kids, friends: [...on] }); busy = false; layers.pop(); return openRoom(r.id, true, r.sent); } catch (e) { oops(e); } busy = false; }
      if (layers[layers.length - 1] === L) { const y = over.scrollTop; L.draw(); over.scrollTop = y; } } };
  open(L); const fresh = () => layers[layers.length - 1] === L && L.draw();
  api('friends').then(r => { F = r.friends; fresh(); }).catch(() => {}); api('rooms').then(r => { R = r.rooms; fresh(); }).catch(() => {});
}
const roomMood = k => ({ kind: k, veto: [], fine: {}, fresh: 0, size: 'any', ep: 'any', time: 'any' });
function roomQuiz(r) {
  run++; closeAll(); result = null; shown = []; pool = []; home = false; tab = 'pick';
  quiz = { kind: 'room', room: r.id, steps: MOODQ.filter(s => ['pad', 'head', 'goal', r.kind === 'tv' ? 'ep' : 'time', 'veto'].includes(s.k)), i: 0, mood: roomMood(r.kind), undo: [] }; draw(); window.scrollTo(0, 0);
}
/* Уходят только сегодняшнее настроение и вес вкусов числами: без ответов теста, без дневника */
async function roomAnswer(id, mood) {
  const { v, a, head, goal, time, ep, veto, fine } = mood, m = { ...roomMood(mood.kind), v, a, head, goal, time: time || 'any', ep: ep || 'any', veto, fine: fine || {} }, r3 = x => +x.toFixed(3);
  return post(`room/${id}/answer`, { mood: m, p: { m: me.m.map(r3), goals: me.goals }, w: W.posterior(me, em(m)).w.map(r3) });
}
async function roomPick(r) {
  const D = await api(`room/${r.id}/data`), A = D.members, tv = r.kind === 'tv', c = ctx(), avg = k => A.reduce((s, m) => s + (m.mood[k] || 0), 0) / A.length, same = k => A.every(m => m.mood[k] === A[0].mood[k]) ? A[0].mood[k] : 'any';
  const time = A.some(m => m.mood.time === 'short') ? 'short' : A.some(m => m.mood.time === 'normal') ? 'normal' : 'any', head = ['mush', 'ok', 'fresh'].find(h => A.some(m => m.mood.head === h)) || 'ok';
  const base = { ...roomMood(r.kind), v: avg('v'), a: avg('a'), head, time, ep: same('ep'), veto: [...new Set(A.flatMap(m => m.mood.veto || []))], company: r.kids ? 'kids' : A.length === 2 ? 'duo' : 'friends' };
  const goals = [...new Set(A.map(m => m.mood.goal))].slice(0, 3), map = new Map(), want = new Map(D.wants.map(w => [w.id, w.n]));
  for (const P of await some(goals.map(goal => fetchPlan({ mood: { ...base, goal } })))) for (const f of P) if (!map.has(f.id)) map.set(f.id, f);
  if (want.size) for (const m of await some([...want.keys()].map(detail)).catch(() => [])) { const f = eng(m); f.full = true; map.set(f.id, f); }
  const who = A.map(m => { const mood = em({ ...m.mood, time: base.time, veto: base.veto, company: base.company }), p = { m: m.p.m, goals: m.p.goals || {}, log: [], seen: [] }; return { n: m.name, w: m.w, p, mood, T: W.target(p, mood, c) }; });
  const rank = (F, b) => {
    F = W.allowed({ seen: [] }, F, em(b), { skip: D.shown }); const cl = W.trendClimate([...map.values()]);
    const S = who.map(x => { const s = F.map(f => W._.dot(x.w, W._.phi(x.p, f, x.mood, c, x.T, cl))), mean = s.reduce((a, y) => a + y, 0) / (s.length || 1), sd = Math.sqrt(s.reduce((a, y) => a + (y - mean) ** 2, 0) / (s.length || 1)) || 1; return s.map(y => (y - mean) / sd); });
    /* Среднее по всем и отдельно тот, кому подходит хуже: никто не должен скучать */
    return F.map((f, i) => { const z = S.map(s => s[i]); return { f, g: .55 * z.reduce((a, y) => a + y, 0) / z.length + .45 * Math.min(...z) + .5 * ((want.get(f.id) || 0) / A.length) }; }).sort((a, y) => y.g - a.g);
  };
  const full = async b => { const top = rank([...map.values()], b).slice(0, 55).map(x => x.f), M = new Map((await some(top.filter(f => !f.full).map(f => detail(f.id)))).map(m => [m.id, m])); return rank(top.map(f => { const m = M.get(f.id); if (!m) return f; const n = eng(m, f.trend); n.full = true; return n; }).filter(f => f.full && (!tv || T.fit(f.tv, b))), b); };
  let R = await full(base); if (R.length < 5) R = [...R, ...(await full({ ...base, time: 'any', ep: 'any' })).filter(x => !R.some(y => y.f.id === x.f.id))];
  const near = (a, b) => 1 - Math.sqrt(a.x.reduce((s, x, i) => s + (x - b.x[i]) ** 2, 0) / a.x.length) / 10, list = [];
  while (R.length && list.length < 45) { let bi = 0, bv = -1e9; R.forEach((x, i) => { const v = x.g - .9 * Math.max(0, ...list.slice(-4).map(y => near(y.f, x.f))); if (v > bv) { bv = v; bi = i; } }); list.push(R.splice(bi, 1)[0]); }
  const over2 = (T, x) => Object.entries(T.ceil).reduce((s, [f, k]) => s + Math.max(0, x[W.FI[f]] - k) / 10, 0);
  return post(`room/${r.id}/pick`, { list: list.map(({ f }) => ({ c: f.card, min: f.min || undefined, vote: f.vote, n: want.get(f.id) || 0, who: who.map(x => [x.n, Math.max(35, Math.min(98, Math.round(100 * (W.moodFit(x.T, f.x) - .5 * over2(x.T, f.x)))))]) })) });
}
function openRoom(id, fresh, sent) {
  let r = null, bad = '', work = '', tm2, last = '';
  const link = () => botLink('g-' + id), on = () => layers[layers.length - 1] === L, call = () => shareTo(link(), r.kind === 'tv' ? tr('Давай выберем сериал вместе. Ответь на несколько вопросов, и WatchMood найдёт то, что понравится всем.') : tr('Давай выберем фильм вместе. Ответь на несколько вопросов, и WatchMood найдёт то, что понравится всем.'));
  const people = () => `<div class="who">${r.members.map(m => `<span class="${m.ready ? 'ok' : ''}">${m.ready ? ic('check') : ic('timer')} ${esc(m.name)}${m.you ? ` (${tr('ты')})` : ''}</span>`).join('')}</div>`;
  const L = { find: i => ((r && r.res || []).find(x => x.c.id === i) || {}).c, draw() {
    if (!r) return paint(`${topBar(tr('Выбрать вместе'))}<p class="load">${bad || tr('Загружаю…')}</p>`);
    const mine = r.members.find(m => m.you) || {}, ready = r.members.filter(m => m.ready), T0 = tonight(), more = `<button class="${r.members.length < 2 ? 'go wide' : 'sec'}" data-call>${ic('send')} ${r.members.length < 2 ? tr('Отправить приглашение') : tr('Позвать ещё')}</button>`;
    let b = '';
    if (work) b = `<p class="load">${work}</p>`;
    else if (!mine.ready) b = `<h3 style="margin-top:22px">${tr('Как ты сейчас и чего хочется?')}</h3><p class="sub">${tr('Пять быстрых вопросов. Другие увидят только то, что ты готов, и насколько фильм тебе подходит.')}</p>${T0 ? `<button class="go wide" style="margin-top:14px" data-same>${tr('Взять мои сегодняшние ответы')}</button><button class="sec wide" style="margin-top:10px" data-quiz>${tr('Ответить заново')}</button>` : `<button class="go wide" style="margin-top:14px" data-quiz>${tr('Ответить на вопросы')}</button>`}`;
    else if (r.res) b = `${r.pick ? '' : `<p class="sub">${tr('Отметь всё, что тебе нравится. Совпадение будет видно сразу.')}</p>`}${r.res.map(x => { const V = r.members.filter(m => m.vote.includes(x.c.id)), my = mine.vote.includes(x.c.id), all = ready.length > 1 && V.length >= ready.length, cho = r.pick === x.c.id;
      return `<article class="pick${cho || all ? ' hit' : ''}"><button data-open="${x.c.id}" style="padding:0" aria-label="${esc(x.c.t)}, ${tr('подробнее')}">${img(x.c.p, x.c.t)}</button><div>${cho ? `<span class="role" style="--h:150">${ic('check')} ${tr('Смотрите сегодня')}</span>` : all ? `<span class="role" style="--h:150">${ic('fullheart', 'full')} ${tr('Совпало у всех')}</span>` : x.n > 1 ? `<span class="role">${tr('Уже есть в ваших списках')}</span>` : ''}<h3>${esc(x.c.t)}</h3><p class="sub">${[x.c.y, x.min && `${x.min} ${tr('мин')}`, x.vote && '★\u00a0' + dec(x.vote.toFixed(1))].filter(Boolean).join(' · ')}</p><div class="fit">${x.who.map(([n, p]) => `<span>${esc(n)}<i><b style="width:${p}%"></b></i>${p}%</span>`).join('')}</div></div><div class="acts two"><button class="${my ? 'seen' : 'sec'}" data-vote="${x.c.id}" aria-pressed="${my}">${ic(my ? 'fullheart' : 'heart', my ? 'full' : '')} ${tr('Нравится')}${V.length ? ' · ' + V.length : ''}</button><button class="${all && !r.pick ? 'go' : 'sec'}" data-cho="${x.c.id}" ${cho ? 'disabled' : ''}>${ic('play')} ${tr('Смотрим это')}</button>${cho ? `<button class="go" style="grid-column:1/-1" data-web="${x.c.id}">${ic('play')} ${tr('Смотреть')}</button>` : ''}</div></article>`; }).join('')}<div class="foot" style="margin-top:14px"><button class="sec" data-pick>${ic('redo')} ${tr('Другие варианты')}</button>${more}</div>`;
    else b = `${ready.length > 1 ? `<button class="go wide" style="margin-top:18px" data-pick>${ready.length < r.members.length ? tr('Не ждать остальных, подобрать') : tr('Подобрать для всех')}</button>` : `<p class="sub" style="margin-top:14px">${r.members.length < 2 ? tr('Твои ответы сохранены. Теперь позови остальных.') : tr('Ждём, пока ответят остальные. Можно закрыть приложение, бот напишет.')}</p>`}<div style="margin-top:14px">${more}</div>`;
    paint(`${topBar(r.kind === 'tv' ? tr('Сериал на всех') : tr('Фильм на всех'))}${people()}${b}`);
  }, keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; }, close() { clearTimeout(tm2); },
  async click(b) { const d = b.dataset;
    if ('call' in d) return call();
    if ('quiz' in d) return roomQuiz(r);
    if (d.web) return web(watchQ(L.find(+d.web)));
    const go = async (f, w) => { work = w || ''; if (w) L.draw(); else b.disabled = true; try { r = await f(); buzz(); } catch (e) { console.error(e); e.message === 'empty' ? toast(tr('Больше ничего подходящего не нашлось')) : oops(e); } work = ''; last = JSON.stringify(r); if (on()) L.keepY(); };
    if ('same' in d) return go(() => roomAnswer(id, { ...tonight().mood, kind: r.kind }));
    if ('pick' in d) return go(() => roomPick(r), tr('Ищу то, что подойдёт всем…'));
    if (d.vote) return go(() => post(`room/${id}/vote`, { film: +d.vote }));
    if (d.cho) return go(async () => { const n = new Date(), late = n.getHours() < 5, due = new Date(n), e = new Date(n); if (r.kind === 'tv') due.setDate(due.getDate() + 3); else if (!late) due.setDate(due.getDate() + 1); due.setHours(late && r.kind !== 'tv' ? 14 : 12, 0, 0, 0); if (late) e.setDate(e.getDate() - 1); const x = await post(`room/${id}/choose`, { film: +d.cho, due: Math.floor(due / 1000), day: dstr(e) }); toast(tr('Приятного просмотра! Остальным бот напишет сам')); return x; });
  } };
  /* Пока страница открыта, раз в несколько секунд смотрим, кто уже ответил */
  async function look() { clearTimeout(tm2); if (!layers.includes(L)) return; if (on() && !document.hidden && !work) try { const x = await api('room/' + id), s = JSON.stringify(x); if (s !== last && !work) { r = x; last = s; if (on()) L.keepY(); } } catch {} tm2 = setTimeout(look, 5000); }
  open(L);
  post(`room/${id}/join`, {}).then(x => { r = x; last = JSON.stringify(x); if (on()) L.draw(); if (sent) toast(tr('Приглашение отправлено')); tm2 = setTimeout(look, 5000); }).catch(e => { bad = e.status === 404 ? tr('Этот вечер уже закончился. Создай новый.') : e.message === 'full' ? tr('Здесь уже восемь человек, больше не поместится.') : tr('Нет связи, попробуй ещё раз'); if (on()) L.draw(); });
}
/* ───────── Друзья ───────── */
const seesWhat = () => `<ul class="sees"><li class="y">${ic('check')} ${tr('Процент совпадения вкусов')}</li><li class="y">${ic('check')} ${tr('Оценки фильмов, которые посмотрели оба')}</li><li class="y">${ic('check')} ${tr('Фильмы с твоей оценкой 8 и выше и любимые')}</li><li class="y">${ic('check')} ${tr('Фильмы, которые хотите посмотреть оба')}</li><li>${ic('x')} ${tr('Отзывы, комментарии и характер не видит никто')}</li></ul>`;
function openFriends() {
  let F = null, bad = false;
  const L = { draw() { paint(`${topBar(tr('Друзья'))}<p class="sub">${tr('Сравни вкусы, смотри, что советует друг, и выбирайте фильмы вместе.')}</p>
    ${F ? F.map(f => `<button class="line" data-f="${f.code}"><i>${esc([...f.name][0] || '?')}</i><span><b>${esc(f.name)}</b><small>${tr('Совпадение и советы')}</small></span></button>`).join('') : `<p class="sub" style="padding:14px 0">${bad ? tr('Нет связи, попробуй ещё раз') : tr('Загружаю…')}</p>`}
    <button class="go wide" style="margin-top:18px" data-inv>${ic('send')} ${tr('Позвать друга')}</button><h3 class="sec3">${tr('Что друг увидит, если согласится')}</h3>${seesWhat()}<p class="sub" style="font-size:14px">${tr('Ты увидишь то же самое о нём. Убрать друга можно в любой момент. Ссылка действует неделю, отправляй её только тем, кому доверяешь.')}</p>`); },
    async click(b) { const d = b.dataset; if (d.f) { L.y = over.scrollTop; return openFriend(d.f, F.find(f => f.code === d.f).name); } if ('inv' in d) { b.disabled = true; try { shareTo(botLink('f-' + (await post('friends/invite', {})).code), tr('Давай сравним наши вкусы в кино в WatchMood')); } catch (e) { oops(e); } b.disabled = false; } } };
  open(L); api('friends').then(r => { F = r.friends; }, () => { bad = true; }).then(() => layers[layers.length - 1] === L && L.draw());
}
function openInvite(code) {
  let x = null, bad = ''; const on = () => layers[layers.length - 1] === L;
  const L = { draw() { paint(`${topBar(tr('Друзья'))}${x ? `<h2 class="ttl" style="margin-top:6px">${esc(x.name)} ${tr('предлагает сравнить вкусы')}</h2><p class="sub">${tr('Если согласишься, вы оба увидите друг о друге:')}</p>${seesWhat()}<button class="go wide" style="margin-top:16px" data-yes>${tr('Согласиться')}</button><button class="sec wide" style="margin-top:10px" data-do="home">${tr('Не сейчас')}</button>` : `<p class="load">${bad || tr('Загружаю…')}</p>`}`); },
    async click(b) { if (!('yes' in b.dataset)) return; b.disabled = true; try { const r = await post(`invite/${code}/accept`, {}); layers.pop(); openFriend(r.code, x.name); buzz('medium'); } catch (e) { oops(e); b.disabled = false; } } };
  open(L);
  api('invite/' + code).then(r => { if (!on()) return; if (r.own) { layers.pop(); return openFriends(); } if (r.code) { layers.pop(); return openFriend(r.code, r.name); } x = r; L.draw(); }).catch(e => { bad = e.status === 404 ? tr('Ссылка устарела. Попроси прислать новую.') : tr('Нет связи, попробуй ещё раз'); if (on()) L.draw(); });
}
/* Совпадение: чем больше общих оценок, тем меньше решают жанры */
function matchOf(x) {
  if (x.na < 3 || x.nb < 3) return null;
  const P = x.both.filter(b => b.a && b.b), n = P.length, near = n ? Math.max(0, 1 - P.reduce((s, b) => s + Math.abs(b.a - b.b), 0) / n / 4.5) : 0, B = new Map(x.gb.map(g => [g.g, g.n]));
  const dot = x.ga.reduce((s, g) => s + g.n * (B.get(g.g) || 0), 0), len = L => Math.sqrt(L.reduce((s, g) => s + g.n * g.n, 0)), cos = dot / (len(x.ga) * len(x.gb) || 1), g = Math.max(0, Math.min(1, (cos - .4) / .6)), k = n / (n + 4);
  return Math.round(100 * Math.max(.05, Math.min(.99, k * near + (1 - k) * g)));
}
function openFriend(code, name) {
  let x = null, bad = '', sure = false; const on = () => layers[layers.length - 1] === L, all = () => x ? [...x.both, ...x.rec, ...x.want].map(r => r.c) : [];
  const L = { find: id => all().find(c => c.id === id), draw() {
    if (!x) return paint(`${topBar(name)}<p class="load">${bad || tr('Сравниваю…')}</p>`);
    const m = matchOf(x), sum = L => L.reduce((s, g) => s + g.n, 0) || 1, B = new Map(x.gb.map(g => [g.g, g.n / sum(x.gb)])), com = x.ga.map(g => [g.g, Math.min(g.n / sum(x.ga), B.get(g.g) || 0)]).filter(g => g[1] > .04 && G[g[0]]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(g => G[g[0]]);
    const good = x.both.filter(b => b.a >= 8 && b.b >= 8), war = x.both.filter(b => b.a && b.b && Math.abs(b.a - b.b) >= 4).sort((a, b) => Math.abs(b.a - b.b) - Math.abs(a.a - a.b)).slice(0, 6), rec = x.rec.filter(r => (films.get(r.id) || {}).status !== 'seen').slice(0, 12), want = x.want.filter(r => (films.get(r.id) || {}).status === 'want');
    paint(`${topBar(name)}<div class="mt">${m == null ? `<p class="sub">${tr('Пока не с чем сравнивать: у каждого в дневнике должно быть хотя бы три просмотра.')}</p>` : `<b>${m}%</b><span>${tr('совпадение вкусов')}<small>${x.both.length ? `${tr('Вы оба посмотрели:')} ${x.both.length}` : tr('Общих фильмов пока нет, сравнил по жанрам')}</small></span>`}</div>${com.length ? `<p class="sub">${tr('Вас объединяет:')} ${com.join(', ')}</p>` : ''}
    <button class="go wide" style="margin-top:16px" data-tog>${ic('duo')} ${tr('Выбрать вместе')}</button>
    ${want.length ? `<h3 class="sec3">${tr('Хотите посмотреть оба')}</h3><div class="grid4">${want.map(r => tile(r.c)).join('')}</div>` : ''}
    ${rec.length ? `<h3 class="sec3">${esc(name)} ${tr('советует')}</h3>${rec.map(r => { const w = (films.get(r.id) || {}).status === 'want'; return `<div class="qr rec">${row({ ...r.c }, r.b || ic('fullheart', 'full'))}<button class="${w ? 'want' : 'sec'}" data-w="${r.id}" aria-pressed="${w}" aria-label="${tr('В очередь')}: ${esc(r.c.t)}">${ic(w ? 'check' : 'plus')}</button></div>`; }).join('')}` : ''}
    ${good.length ? `<h3 class="sec3">${tr('Понравилось обоим')}</h3><div class="grid4">${good.slice(0, 12).map(r => tile(r.c)).join('')}</div>` : ''}
    ${war.length ? `<h3 class="sec3">${tr('Здесь вы поспорите')}</h3>${war.map(r => `<div>${row(r.c, '')}<p class="sub vs">${tr('Ты:')} <b>${r.a}</b> · ${esc(name)}: <b>${r.b}</b></p></div>`).join('')}` : ''}
    <button class="${sure ? 'go' : 'sec bad'}" style="margin-top:34px" data-del>${sure ? tr('Да, убрать из друзей') : tr('Убрать из друзей')}</button>`);
  }, keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
  async click(b) { const d = b.dataset; if (!('del' in d)) sure = false; if ('tog' in d) return openTogether(code);
    if (d.w) { const c = L.find(+d.w), f = films.get(+d.w); put(c, { status: f && f.status === 'want' ? null : 'want', hide: null }); buzz(); return L.keepY(); }
    if ('del' in d) { if (!sure) { sure = true; return L.keepY(); } try { await api('friends/' + code, { method: 'DELETE' }); toast(tr('Готово, больше вы друг друга не видите')); layers.pop(); closeAll(); draw(); openFriends(); } catch (e) { oops(e); } } } };
  open(L); api('friends/' + code).then(r => { x = r; if (!name) name = r.name; }, e => { bad = e.status === 404 ? tr('Вы больше не в друзьях') : tr('Нет связи, попробуй ещё раз'); }).then(() => on() && L.draw());
}
/* Посоветовать: другу в чат с ботом или ссылкой куда угодно */
function openAdvise(c) {
  let F = null; const done = new Set();
  const L = { draw() { paint(`${topBar(tr('Посоветовать'))}<p class="sub">${esc(c.t)}</p>${F && F.length ? `<div style="margin-top:12px">${F.map(f => `<div class="adv"><b>${esc(f.name)}</b><button class="${done.has(f.code) ? 'seen' : 'sec'}" data-to="${f.code}" ${done.has(f.code) ? 'disabled' : ''}>${done.has(f.code) ? `${ic('check')} ${tr('Отправлено')}` : `${ic('send')} ${tr('Отправить')}`}</button></div>`).join('')}</div>` : ''}<button class="${F && F.length ? 'sec' : 'go'} wide" style="margin-top:18px" data-any>${ic('share')} ${tr('Отправить в любой чат')}</button>${F && !F.length ? `<button class="sec wide" style="margin-top:10px" data-fr>${ic('friends')} ${tr('Добавить друга')}</button>` : ''}`); },
    async click(b) { const d = b.dataset; if ('fr' in d) return openFriends(); if ('any' in d) return shareTo(botLink('m-' + (c.id < 0 ? 'n' : '') + Math.abs(c.id)), `${tr('Советую посмотреть:')} «${c.t}»${c.y ? ` (${c.y})` : ''}`);
      if (d.to) { b.disabled = true; const { l, s, id, t, o, y, p, g } = c; try { await post(`friends/${d.to}/send`, { card: { l, s, id, t, o, y, p, g } }); done.add(d.to); buzz(); L.draw(); } catch (e) { oops(e); b.disabled = false; } } } };
  open(L); api('friends').then(r => { F = r.friends; }, () => { F = []; }).then(() => layers[layers.length - 1] === L && L.draw());
}
const openTitle = id => detail(id).then(m => openFilm(known2(id) || card(m))).catch(() => toast(tr('Нет связи, попробуй ещё раз')));
/* ───────── Новинки ─────────
   Что вышло, что выйдет из моего и что можно подождать. Сами напоминания присылает сервер, здесь их выключатели */
function openNews() {
  let got = null, mine = null, next = { film: null, tv: null }, k = 'film'; const on = () => layers[layers.length - 1] === L, rem = () => ({ s: 1, e: 1, f: 1, ...me.rem });
  const what = n => n.k[0] === 's' ? `${tr('Вышел новый сезон:')} ${n.k.slice(1)}` : n.k[0] === 'e' ? `${tr('Вышла серия:')} ${place(n.k.slice(1).split('.'))}` : n.k === 'c' ? tr('Уже в кино') : tr('Можно смотреть онлайн');
  const card0 = n => films.get(n.film) || { id: n.film, t: n.t };
  const L = { find: id => [...(got || []).map(card0), ...(mine || []).map(x => x.f), ...(next.film || []), ...(next.tv || [])].find(f => f.id === id), draw() {
    const R = rem(), day = f => `<small class="dt">${ic('cal')} ${day2(f)}</small>`, N = next[k];
    paint(`${topBar(tr('Новинки'))}${got && got.length ? `<h3 class="sec3" style="margin-top:10px">${tr('Недавно вышло')}</h3>${got.map(n => `<div>${row(card0(n), '')}<p class="sub vs">${what(n)}</p></div>`).join('')}` : ''}
    <h3 class="sec3" ${got && got.length ? '' : 'style="margin-top:10px"'}>${tr('Скоро у тебя')}</h3>${!mine ? `<p class="sub">${tr('Загружаю…')}</p>` : mine.map(x => `<div>${row(x.f, '')}<p class="sub vs">${x.d ? `${day(x.d)} ${x.s ? place(x.s) : x.on ? tr('выйдет онлайн') : tr('премьера')}` : tr('Уже в кино. Напишу, когда можно будет смотреть онлайн.')}</p></div>`).join('') || `<p class="sub">${tr('Из твоих сериалов и списка «Хочу посмотреть» пока ничего не ожидается.')}</p>`}
    <h3 class="sec3">${tr('Чего ждут зрители')}</h3><div class="chips">${[['film', tr('Фильмы')], ['tv', tr('Сериалы')]].map(([v, t]) => `<button class="chip" data-nk="${v}" aria-pressed="${k === v}">${ic(v)} ${t}</button>`).join('')}</div><p class="sub" style="font-size:14px">${tr('Нажми на колокольчик: добавлю в «Хочу посмотреть». О фильме бот напишет, когда он выйдет в кино, и ещё раз, когда его можно будет смотреть онлайн.')}</p>
    ${!N ? `<p class="sub" style="padding:12px 0">${tr('Загружаю…')}</p>` : N.map(f => { const w = (films.get(f.id) || {}).status; return `<div><div class="qr rec">${row(f, '')}<button class="${w === 'want' ? 'want' : 'sec'}" data-bell="${f.id}" aria-pressed="${w === 'want'}" aria-label="${tr('Напомнить')}: ${esc(f.t)}">${ic('bell')}</button></div><p class="sub vs">${day(f.day)}</p></div>`; }).join('') || `<p class="sub">${tr('Здесь пока пусто.')}</p>`}
    <h3 class="sec3">${tr('О чём напоминать')}</h3>${[['s', tr('Новые сезоны моих сериалов')], ['e', tr('Новые серии, если я посмотрел всё до них')], ['f', tr('Выход фильмов из «Хочу посмотреть»')]].map(([x, t]) => `<button class="tog" data-rem="${x}" aria-pressed="${!!R[x]}">${t}</button>`).join('')}<p class="sub" style="font-size:14px;margin-top:10px">${tr('Бот пишет днём и не чаще одного раза в сутки.')} ${tr('Онлайн считается по самой ранней официальной дате в мире. Русская озвучка может появиться позже.')}</p>`);
  }, keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
  click(b) { const d = b.dataset;
    if (d.nk) { k = d.nk; L.keepY(); return loadNext(); }
    if (d.rem) { me.rem = { ...rem(), [d.rem]: rem()[d.rem] ? 0 : 1 }; saveMe(); buzz(); return L.keepY(); }
    if (d.bell) { const { day, ...c } = L.find(+d.bell), f = films.get(c.id); put(c, { status: f && f.status === 'want' ? null : 'want', hide: null }); buzz(); if (!f || f.status !== 'want') { const s = isTv(c) ? 's' : 'f'; if (!rem()[s]) { me.rem = { ...rem(), [s]: 1 }; saveMe(); } const u = tg.initDataUnsafe.user || {}; if (!u.allows_write_to_pm) try { tg.requestWriteAccess(); } catch {} toast(tr('Напомню, когда выйдет')); } return L.keepY(); } } };
  async function loadNext() {
    if (next[k]) return; const x = k, tv = x === 'tv', a = new Date(), z = new Date(); a.setDate(a.getDate() + 1); z.setMonth(z.getMonth() + 9); const F = tv ? 'first_air_date' : 'primary_release_date';
    try { const R = await some([1, 2].map(page => tm(tv ? 'discover/tv' : 'discover/movie', { sort_by: 'popularity.desc', include_adult: false, [F + '.gte']: dstr(a), [F + '.lte']: dstr(z), page, ...(tv ? { without_genres: T.BAN.join(',') } : {}) }))); next[x] = R.flatMap(r => (r.results || []).map(m => tv ? T.norm(m) : m)).filter(m => m.poster_path && !m.ban).map(m => ({ ...card(m), day: m.release_date })).filter((f, i, A) => A.findIndex(g => g.id === f.id) === i).slice(0, 20); } catch { next[x] = []; }
    if (on()) L.keepY();
  }
  async function loadMine() {
    const y = new Date().getFullYear(), A = [...films.values()].filter(f => isTv(f) ? f.status === 'want' || f.status === 'seen' && f.st !== 'drop' : f.status === 'want' && (!f.y || f.y >= y - 1)).sort((a, b) => (b.st === 'now') - (a.st === 'now') || (b.lw || b.added || 0) - (a.lw || a.added || 0)).slice(0, 40), now = today();
    try { const D = await some(A.map(f => detail(f.id))); mine = D.map(m => { const n = m.next_episode_to_air, f = films.get(m.id) || card(m); if (m.id < 0) return { f, d: n && n.air_date, s: n && [n.season_number, n.episode_number] };
        /* Фильм ждём дважды: сначала в кино, потом онлайн. Полгода в кино без даты онлайн уже не показываем */
        const at = T3 => ((m.release_dates || {}).results || []).flatMap(r => r.release_dates || []).filter(r => T3.includes(r.type) && r.release_date).map(r => r.release_date.slice(0, 10)).sort()[0], on = at([4, 5, 6]), c = at([2, 3]) || (on ? '' : m.release_date);
        if (c && c > now && !(on && on <= c)) return { f, d: c }; if (on) return { f, d: on, on: 1 }; return { f, wait: !!c && c > dstr(new Date(Date.now() - 200 * 864e5)) }; }).filter(x => x.d ? x.d >= now : x.wait).sort((a, b) => (a.d || '9').localeCompare(b.d || '9')); } catch { mine = []; }
    if (on()) L.keepY();
  }
  open(L); loadNext(); loadMine(); api('news').then(r => { got = r.news; if (on()) L.keepY(); }).catch(() => {});
}

/* ───────── Киногид: просьба обычными словами. То же самое работает в чате с ботом ───────── */
function openGuide() {
  let q = '', R = null, busy = false, msg = ''; const ex = [tr('Что-то как «Интерстеллар», но легче'), tr('Добрая комедия на вечер'), tr('Корейский триллер после 2015 года'), tr('Сериал про расследования')];
  const on = () => layers[layers.length - 1] === L, ask = async more => { if (!more && !q.trim() || busy) return; busy = true; msg = ''; if (!more) R = null; L.draw();
    try { const r = await post('guide', more ? { more: true } : { q }); if (r.limit) msg = tr('На сегодня вопросы закончились, завтра отвечу снова. Обычный подбор работает без ограничений.'); else if (r.help) msg = tr('Не понял просьбу. Напиши, какой фильм или сериал хочется.'); else if (r.gone || !r.list.length) msg = more ? tr('Больше ничего подходящего не нашлось') : tr('Ничего не нашёл. Попробуй сказать иначе.'); else R = { like: r.like, list: more ? [...R.list, ...r.list] : r.list }; } catch { msg = tr('Нет связи, попробуй ещё раз'); } busy = false; if (on()) { const y = over.scrollTop; L.draw(); if (more) over.scrollTop = y; } };
  const L = { find: id => ((R || {}).list || []).find(f => f.id === id), input(e) { if (e.id === 'lnew') q = e.value; }, enter() { over.querySelector('#lnew').blur(); ask(); }, draw() { paint(`${topBar(tr('Киногид'))}<p class="sub">${tr('Напиши обычными словами, что хочется посмотреть. Уже просмотренное не предложу.')}</p><div class="addl"><input id="lnew" maxlength="300" enterkeyhint="search" value="${esc(q)}" placeholder="${tr('Что хочется посмотреть?')}" aria-label="${tr('Что хочется посмотреть?')}"><button class="go" data-ask aria-label="${tr('Найти')}" ${busy ? 'disabled' : ''}>${ic('search')}</button></div>
    ${busy && !R ? `<p class="load" style="padding:14vh 0">${tr('Думаю и ищу…')}</p>` : ''}${msg ? `<p class="sub" style="margin:12px 0">${msg}</p>` : ''}${R ? `${R.like ? `<p class="sub">${tr('Отталкиваюсь от:')} ${esc(R.like)}</p>` : ''}${R.list.map(f => { const w = (films.get(f.id) || {}).status === 'want'; return `<div class="qr rec">${row(f, f.v ? '★\u00a0' + dec(f.v.toFixed(1)) : '')}<button class="${w ? 'want' : 'sec'}" data-gw="${f.id}" aria-pressed="${w}" aria-label="${tr('В очередь')}: ${esc(f.t)}">${ic(w ? 'check' : 'plus')}</button></div>`; }).join('')}<button class="sec wide" style="margin-top:14px" data-more ${busy ? 'disabled' : ''}>${busy ? tr('Думаю и ищу…') : tr('Показать ещё')}</button>` : busy ? '' : `<div class="opts">${ex.map((t, i) => `<button class="opt" data-ex="${i}">${t}</button>`).join('')}</div>`}
    <button class="sec wide" style="margin-top:14px" data-chat>${ic('bot')} ${tr('Спросить в чате с ботом')}</button>`); },
    click(b) { const d = b.dataset; if ('ask' in d) return ask(); if ('more' in d) return ask(true); if (d.ex) { q = ex[+d.ex]; return ask(); } if ('chat' in d) { try { tg.openTelegramLink('https://t.me/' + info.bot); } catch {} return; }
      if (d.gw) { const { v, d: _, ...c } = L.find(+d.gw), f = films.get(c.id); put(c, { status: f && f.status === 'want' ? null : 'want', hide: null }); buzz(); const y = over.scrollTop; L.draw(); over.scrollTop = y; } } };
  open(L);
}

/* Ссылки из бота: ?n=1 новинки, ?g= общий вечер, ?f= приглашение в друзья, ?p= друг, ?m= фильм */
const DEEP = ['g', 'f', 'p', 'm', 'n'];
function deep(q) { if (q.g) openRoom(q.g); else if (q.f) openInvite(q.f); else if (q.p) openFriend(q.p, ''); else if (+q.m) openTitle(+q.m); else if (q.n) openNews(); }

/* ───────── Свайп дневника ───────── */
function openSwipe() {
  const F = { dec: '', genre: '', country: '', person: null }, added = [], hist = [], inDeck = new Set();
  let deck = [], page = 0, end = false, loading = null, gen = 0, step = 0, tv = false, mode = 'kind', people = null, msg = '';
  /* pool: из чего выбираем, deck: две ближайшие карточки, chains: недосмотренные истории из дневника, story: чей сейчас черёд частей */
  let pool = [], chains = [], shown = [], misses = 0; const why = new Map(), groups = new Map();
  const DEC = [2020, 2010, 2000, 1990, 1980], SW = window.WMSwipe, plainF = () => !F.dec && !F.genre && !F.country && !F.person;
  const okM = m => m.poster_path && !m.adult && !m.ban && (m.release_date || '9') <= today() && !films.has(m.id) && !inDeck.has(m.id);
  /* Вкус: черты характера плюс то, чему научили оценки */
  let wts = null; const taste = m => { if (!known() && !me.log.length) return 0; wts ||= W.posterior(me, {}).w; const f = W.fromTmdb(m); return W.FEATS.reduce((s, k, i) => s + wts[W.K[k]] * (f.x[i] - 5) / 5, 0) + wts[W.K.persona] * W.personaFit(me, f) + .2 * ((m.vote_average || 6.5) - 6.5); };
  const entry = (m, src) => ({ c: { ...card(m), lg: m.original_language }, votes: m.vote_count, taste: taste(m), src, at: step });
  function take(raw, src) { for (const m of tv ? raw.map(T.norm) : raw) if (okM(m)) { inDeck.add(m.id); pool.push(entry(m, src)); } else if (src) { const x = pool.find(x => x.c.id === m.id); if (x && !x.src) { x.src = src; x.at = step; } } }
  /* Похожее на просмотренное. Если выбраны годы или жанр, берём только подходящее, а для страны и актёра это не проверить */
  async function similar(f) {
    if (F.country || F.person) return; const my = gen; try { const r = await tm(`${tv ? 'tv' : 'movie'}/${Math.abs(f.id)}/recommendations`); if (my !== gen) return;
      take((r.results || []).filter(m => m.vote_count > (tv ? 100 : 300) && (!F.genre || (m.genre_ids || []).includes(+F.genre)) && (!F.dec || Math.floor(+(m.release_date || m.first_air_date || '').slice(0, 4) / 10) * 10 === +F.dec)).slice(0, 8), f.t); } catch {}
  }
  /* Все части истории, в которую входит фильм. У сериалов таких связей в базе нет */
  async function story(f) { if (f.id < 0) return null; const c = (await detail(f.id)).belongs_to_collection; if (!c) return null; const r = await tm('collection/' + c.id), ch = { id: c.id, name: SW.title(r.name || c.name), parts: (r.parts || []).filter(m => m.release_date).sort((a, b) => a.release_date.localeCompare(b.release_date)) }; for (const m of ch.parts) groups.set(m.id, ch); groups.set(f.id, ch); return ch; }
  const queued = id => deck.some(x => x.id === id);
  const nth = (ch, id) => { const A = ch.parts.filter(m => m.release_date <= today()), i = A.findIndex(x => x.id === id) + 1; return lang === 'uz' ? `${i}-qism, jami ${A.length}` : `${tr('часть')} ${i} ${tr('из')} ${A.length}`; };
  const partsOf = ch => SW.left(ch, id => films.has(id) || queued(id), today()).map(m => { inDeck.add(m.id); pool = pool.filter(x => x.c.id !== m.id); why.set(m.id, `${esc(ch.name)}: ${nth(ch, m.id)}`); return { ...card(m), ch: ch.id }; });
  /* Начало колоды: похожее на любимое и пропущенные части того, что уже в дневнике */
  async function seeds() {
    if (!plainF()) return; const my = gen, mix = A => A.map(f => [Math.random(), f]).sort((a, b) => a[0] - b[0]).map(x => x[1]), S = list('seen').filter(f => isTv(f) === tv), top = mix(S.filter(f => f.fav || f.rating >= 8));
    await Promise.all([...top.slice(0, 3).map(similar), ...(tv ? [] : [...top, ...mix(S)].filter((f, i, A) => A.indexOf(f) === i).slice(0, 8)).map(f => story(f).then(ch => { if (ch && my === gen && !chains.includes(ch) && SW.left(ch, id => films.has(id), today()).length) chains.push(ch); }).catch(() => {}))]);
  }
  async function more() {
    if (loading || end) return loading;
    const my = gen, p = ++page, q = { sort_by: 'vote_count.desc', include_adult: false, page: p };
    if (F.genre) q.with_genres = F.genre; if (F.country) q.with_origin_country = F.country; if (F.person) q.with_people = F.person.id;
    if (tv) q.without_genres = T.BAN.join(','); const D8 = tv ? 'first_air_date' : 'primary_release_date', ds = F.dec ? [+F.dec] : F.person || F.country ? [0] : DEC;
    loading = some(ds.map(d => tm(tv ? 'discover/tv' : 'discover/movie', d ? { ...q, [D8 + '.gte']: d + '-01-01', [D8 + '.lte']: d + 9 + '-12-31' } : q))).then(R => {
      if (my !== gen) return; const z = R.flatMap(r => r.results || []); take(z); if (!z.length || p > 60) end = true;
    }).catch(() => { if (my === gen) { page--; msg = tr('Нет связи'); } });
    await loading; if (my === gen) loading = null;
  }
  /* Дополняем колоду до двух карточек: следующая нужна сразу, остальные решаем после свайпа, когда знаем больше */
  function deal() {
    while (deck.length < 2) {
      if (chains.length && step % 7 === 2 && !deck.some(c => c.ch)) { const A = partsOf(chains.shift()); if (A.length) { deck.push(...A); continue; } }
      const kind = [...films.values()].filter(f => isTv(f) === tv), i = SW.pick(pool, SW.habits(kind), shown, step + deck.length); if (i < 0) break;
      const [x] = pool.splice(i, 1); if (films.has(x.c.id)) continue; if (x.src) why.set(x.c.id, `${tr('Похоже на')} «${esc(x.src)}»`); else if (x.fit > .8) why.set(x.c.id, tr('Под твой вкус'));
      shown.push({ c: x.c, src: x.src }); deck.push(x.c);
    }
  }
  const enough = n => pool.length + deck.length >= n;
  async function fill() {
    const my = gen, on = () => my === gen && layers[layers.length - 1] === L && mode === 'deck'; msg = ''; const had = deck.length;
    while (!enough(12) && !end && !msg && my === gen) await more(); if (my !== gen) return;
    deal(); if (on() && (!had || msg)) L.draw();
    while (!enough(60) && !end && !msg && my === gen) await more(); msg = deck.length ? '' : msg;
  }
  const reset = () => { gen++; loading = null; deck = []; pool = []; chains = []; shown = []; inDeck.clear(); page = 0; end = false; L.draw(); fill(); };
  /* После свайпа: смотрел, значит следом идут остальные части и похожее. Не смотрел начало истории, значит продолжения убираем */
  function link2(f, k) {
    const my = gen, ch = groups.get(f.id);
    misses = f.ch && k === 'no' ? misses + 1 : 0;
    if (misses >= 2) { deck = deck.filter(c => c.ch !== f.ch); misses = 0; }
    if (k === 'seen') {
      similar(f); if (ch) deck.unshift(...partsOf(ch).filter(c => !queued(c.id)));
      else if (!tv) story(f).then(c => { if (c && my === gen && (films.get(f.id) || {}).status === 'seen') deck.splice(1, 0, ...partsOf(c)); }).catch(() => {});
    } else if (ch) { const off = new Set(SW.later(ch, f.id, id => (films.get(id) || {}).status === 'seen')); deck = deck.filter(c => !off.has(c.id)); pool = pool.filter(x => !off.has(x.c.id)); off.forEach(id => inDeck.add(id)); }
  }
  const face = f => `${img(f.p, f.t, 'w500')}<em></em><div>${why.has(f.id) ? `<span class="why">${why.get(f.id)}</span>` : ''}<h2>${esc(f.t)}</h2><small>${[f.o !== f.t && esc(f.o), f.y].filter(Boolean).join(', ')}</small><small data-cast="${f.id}"></small></div>`;
  function cast(f) { if (f) detail(f.id).then(m => { const el = over.querySelector(`[data-cast="${f.id}"]`); if (el) el.textContent = m.credits.cast.slice(0, 3).map(c => c.name).join(', '); if (m.belongs_to_collection && !groups.has(f.id)) return story(f); }).catch(() => {}); }
  function act(k) {
    const f = deck[0]; if (!f || mode !== 'deck') return; deck.shift(); hist.push([f, films.get(f.id)]); buzz(); const { ch, ...c } = f; step++;
    if (k === 'seen') { put(c, { status: 'seen' }); added.push(f.id); }
    else put(c, { status: k });
    link2(f, k); deal(); L.draw(); if (!enough(40)) fill();
  }
  const L = { draw() {
    if (mode === 'kind') return paint(`${topBar(tr('Что отмечаем?'))}<p class="sub">${tr('Фильмы и сериалы идут отдельно и не смешиваются.')}</p><div class="opts">${[['film', tr('Фильмы')], ['tv', tr('Сериалы')]].map(([k, t]) => { const c = face2('kind', k); return `<button class="${c.cls}" ${c.st} data-deck="${k}">${c.e}<span>${t}</span></button>`; }).join('')}</div>`);
    if (mode === 'help') return paint(`${topBar(tv ? tr('Как отмечать сериалы') : tr('Как отмечать фильмы'))}<p class="sub">${tr('Тяни карточку пальцем в нужную сторону. Или нажимай кнопки внизу, как удобнее.')}</p>
      <div class="cross"><div class="d kw"><b>${ic('up')}</b>${tr('Хочу посмотреть')}<small>${tr('попадёт в список на потом')}</small></div><div class="d kn"><b>${ic('goleft')}</b>${tr('Не смотрел')}<small>${tr('просто пропустим')}</small></div><div class="mini" aria-hidden="true">${ic(tv ? 'tv' : 'film')}</div><div class="d ks"><b>${ic('goright')}</b>${tr('Смотрел')}<small>${tr('попадёт в дневник')}</small></div></div>
      ${tv ? `<p class="sub" style="margin-bottom:12px">${tr('Вправо значит «досмотрел». Поменять на «Смотрю» или «Бросил» можно в карточке сериала.')}</p>` : ''}<p class="sub" style="margin-bottom:16px">${tr('Ошибся? Нажми «Отменить». Оценки и отзывы можно добавить потом.')}</p><button class="go wide" data-do2="gotit">${tr('Понятно, начать')}</button>`);
    if (mode === 'sum') { const A = added.map(i => films.get(i)).filter(Boolean); return paint(`${topBar(A.length ? '+' + (tv ? pl(A.length, 'сериал', 'сериала', 'сериалов') : pl(A.length, 'фильм', 'фильма', 'фильмов')) + ` ${tr('в дневник')}` : tr('Пока ничего не добавлено'), tr('Готово'))}<p class="sub">${A.length ? tr('Можно сразу поставить оценки: по ним я лучше пойму твой вкус. Нажми на название, чтобы добавить отзыв, дату или комментарий.') : ''}</p>${A.map(f => `${row(f)}<div class="stars" style="margin-bottom:12px">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button data-rate="${f.id}" data-n="${n}" aria-pressed="${f.rating === n}" aria-label="${esc(f.t)}: ${n}">${n}</button>`).join('')}</div>`).join('')}`); }
    if (mode === 'filter') return paint(`${topBar(tr('Что показывать'), tr('Готово'))}<label>${tr('Годы')}<select id="s-dec"><option value="">${tr('Любые')}</option>${[...DEC, 1970, 1960, 1950].map(d => `<option value="${d}" ${F.dec === String(d) ? 'selected' : ''}>${decade(d)}</option>`).join('')}</select></label><label>${tr('Жанр')}<select id="s-genre"><option value="">${tr('Любой')}</option>${Object.entries(tv ? TG : G).map(([k, t]) => `<option value="${k}" ${F.genre === k ? 'selected' : ''}>${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}</select></label><label>${tr('Страна')}<select id="s-country"><option value="">${tr('Любая')}</option>${[['US', tr('США')], ['GB', tr('Великобритания')], ['RU', tr('Россия')], ['SU', tr('СССР')], ['UZ', tr('Узбекистан')], ['KZ', tr('Казахстан')], ['TR', tr('Турция')], ['KR', tr('Южная Корея')], ['JP', tr('Япония')], ['IN', tr('Индия')], ['FR', tr('Франция')], ['IT', tr('Италия')], ['ES', tr('Испания')], ['DE', tr('Германия')]].map(([k, t]) => `<option value="${k}" ${F.country === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${tv ? '' : `<label>${tr('Актёр или режиссёр')}<input id="s-person" value="${esc(F.person ? F.person.name : '')}" placeholder="${tr('Например, Кристофер Нолан')}"></label><div id="ppl">${ppl()}</div>`}`);
    const f = deck[0], n = deck[1], tag = [F.dec && decade(F.dec), F.genre && (tv ? TG : G)[F.genre], F.country && tr('страна выбрана'), F.person && F.person.name].filter(Boolean).join(', ');
    paint(`${nav2()}<div class="top" style="margin:0"><button class="sec" data-do2="filter">${ic('sliders')} ${esc(tag) || (tv ? tr('Все сериалы') : tr('Все фильмы'))}</button><button class="go" data-do2="sum">${tr('Готово')}${added.length ? ' · ' + added.length : ''}</button></div><div class="stage">${n ? `<article class="sw" style="transform:scale(.95)">${face(n)}</article>` : ''}${f ? `<article class="sw" id="card">${face(f)}</article>` : `<p class="load">${msg ? msg + `. <button class="txt" data-do2="again">${tr('Повторить')}</button>` : end ? tr('Здесь всё. Попробуй другие годы или жанр') : tr('Загружаю…')}</p>`}</div><div class="keys"><button class="kn" data-k="no" ${f ? '' : 'disabled'}><i>${ic('goleft')}</i>${tr('Не смотрел')}</button><button class="kw" data-k="want" ${f ? '' : 'disabled'}><i>${ic('up')}</i>${tr('Хочу')}</button><button class="ks" data-k="seen" ${f ? '' : 'disabled'}><i>${ic('goright')}</i>${tr('Смотрел')}</button></div><div class="two2" style="margin-top:9px"><button class="sec" data-do2="undo" ${hist.length ? '' : 'disabled'}>${ic('undo')} ${tr('Отменить')}</button><button class="sec" data-do2="help">${ic('help')} ${tr('Подсказка')}</button></div>`, 'deck');
    cast(f); cast(n); drag();
  },
  click(b) { const d = b.dataset;
    if (d.deck) { tv = d.deck === 'tv'; mode = ls.get(tv ? 'swipeHelpTv' : 'swipeHelp') ? 'deck' : 'help'; L.draw(); if (mode === 'deck') seeds(); return fill(); }
    if (d.k) return fly(d.k); if (d.rate) { const f = films.get(+d.rate); setFilm(f, { rating: f.rating === +d.n ? null : +d.n }); const y = over.scrollTop; L.draw(); over.scrollTop = y; return; }
    if (d.person) { F.person = people.find(p => p.id === +d.person); people = null; reset(); L.draw(); return; }
    if (d.do2 === 'help') { mode = 'help'; return L.draw(); } if (d.do2 === 'gotit') { ls.set(tv ? 'swipeHelpTv' : 'swipeHelp', 1); mode = 'deck'; L.draw(); seeds(); return fill(); }
    if (d.do2 === 'filter') { mode = 'filter'; L.draw(); } if (d.do2 === 'sum') { mode = 'sum'; L.draw(); } if (d.do2 === 'again') { msg = ''; L.draw(); fill(); }
    if (d.do2 === 'undo' && hist.length) { const [f, old] = hist.pop(); const i = added.indexOf(f.id); if (i >= 0) added.splice(i, 1); putBack(f.id, old); deck.unshift(f); L.draw(); } },
  back() { if (mode === 'filter') { mode = 'deck'; L.draw(); fill(); return true; } if (mode === 'deck' && added.length) { mode = 'sum'; L.draw(); return true; } },
  change(e) { const k = { 's-dec': 'dec', 's-genre': 'genre', 's-country': 'country' }[e.id]; if (k) { F[k] = e.value; reset(); } },
  input(e) { if (e.id !== 's-person') return; const q = e.value.trim(); clearTimeout(st); if (!q) { people = null; $('ppl').innerHTML = ''; if (F.person) { F.person = null; const my = ++gen; deck = []; pool = []; shown = []; inDeck.clear(); page = 0; end = false; loading = null; } return; }
    st = setTimeout(() => tm('search/person', { query: q }).then(r => { people = r.results.slice(0, 6); if ($('ppl')) $('ppl').innerHTML = ppl(); }).catch(() => toast(tr('Поиск не ответил'))), 400); } };
  const ppl = () => (people || []).map(p => `<button class="row" style="grid-template-columns:1fr auto" data-person="${p.id}"><span><b>${esc(p.name)}</b><small>${(p.known_for || []).map(k => esc(k.title || k.name)).slice(0, 2).join(', ')}</small></span></button>`).join('');
  const TXT = { seen: tr('Смотрел'), no: tr('Не смотрел'), want: tr('Хочу посмотреть') };
  let flying = false;
  function fly(k) { const c = $('card'); if (!c || flying) return; flying = true; c.style.transition = 'transform .2s'; c.style.transform = { seen: 'translateX(130%) rotate(14deg)', no: 'translateX(-130%) rotate(-14deg)', want: 'translateY(-130%)' }[k]; const e = c.querySelector('em'); e.textContent = TXT[k]; e.className = k; e.style.opacity = 1; setTimeout(() => { flying = false; act(k); }, 190); }
  function drag() { const c = $('card'); if (!c) return; let x0, y0, x = 0, y = 0, on = false; const e = c.querySelector('em');
    const dir = () => y < -90 && Math.abs(y) > Math.abs(x) ? 'want' : x > 80 ? 'seen' : x < -80 ? 'no' : '';
    c.onpointerdown = v => { if (flying) return; on = true; x0 = v.clientX; y0 = v.clientY; c.setPointerCapture(v.pointerId); c.style.transition = 'none'; };
    c.onpointermove = v => { if (!on) return; x = v.clientX - x0; y = Math.min(0, v.clientY - y0); c.style.transform = `translate(${x}px,${y}px) rotate(${x / 22}deg)`; const k = dir(); e.textContent = TXT[k] || ''; e.className = k; e.style.opacity = k ? 1 : 0; };
    c.onpointerup = c.onpointercancel = v => { if (!on) return; on = false; const k = v.type === 'pointerup' && dir(); if (k) fly(k); else { c.style.transition = 'transform .2s'; c.style.transform = ''; e.style.opacity = 0; } x = y = 0; }; }
  if (kd) { tv = kd === 'tv'; mode = ls.get(tv ? 'swipeHelpTv' : 'swipeHelp') ? 'deck' : 'help'; }
  open(L); if (mode !== 'kind') { if (mode === 'deck') seeds(); fill(); }
}

/* ───────── Экспорт ───────── */
function openExport() {
  const S = list('seen'), years = [...new Set(S.map(f => (f.date || '').slice(0, 4)).filter(Boolean))].sort().reverse(), gs = [...new Set(S.flatMap(f => f.g || []))].filter(g => G[g]);
  let k = kd; const o = { what: 'all', rating: true, review: false, note: false, top: false }; let work = '';
  const pickL = () => byWhat().filter(f => ofKind(f, k)), byWhat = () => o.what === 'all' ? S : o.what === 'fav' ? S.filter(f => f.fav) : o.what[0] === 'y' ? S.filter(f => (f.date || '').startsWith(o.what.slice(1))) : S.filter(f => (f.g || []).includes(+o.what.slice(1)));
  const opt = () => ({ ...o, link: link(), head: (k === 'tv' ? tr('Мои сериалы') : tr('Мой кинодневник')) + (o.what[0] === 'y' ? ', ' + o.what.slice(1) : o.what === 'fav' ? `: ${tr('любимые')}` : o.what[0] === 'g' ? ': ' + G[o.what.slice(1)] : '') });
  const L = { draw() {
    const A = pickL(), parts = A.length ? X.text(A, opt()) : [], many = parts.length > 1;
    paint(`${topBar(tr('Поделиться дневником'))}${S.some(isTv) ? kinds(k) : ''}<label>${tr('Что взять')}<select id="e-what"><option value="all">${tr('Весь дневник')}</option>${S.some(f => f.fav) ? `<option value="fav">${tr('Только любимые')}</option>` : ''}${years.map(y => `<option value="y${y}">${y} ${tr('год')}</option>`).join('')}${gs.map(g => `<option value="g${g}">${G[g][0].toUpperCase() + G[g].slice(1)}</option>`).join('')}</select></label>
    <div style="margin-top:10px">${[['rating', tr('Оценки')], ['review', tr('Отзывы')], ['note', tr('Комментарии')], ...(A.length > 20 ? [['top', tr('Только 20 лучших (для текста)')]] : [])].map(([k, t]) => `<button class="tog" data-opt="${k}" aria-pressed="${o[k]}">${t}</button>`).join('')}</div>
    ${A.length ? `<label>${tr('Друг увидит это')}${many ? `, ${pl(parts.length, 'сообщение', 'сообщения', 'сообщений')}` : ''}</label><div class="pre">${parts.slice(0, 12).join('\n\n')}</div>
    ${parts.length > 12 ? `<p class="sub">${tr('Для текста слишком много. Выбери год, 20 лучших или PDF.')}</p>` : ''}<button class="go wide" data-send="text" ${work || parts.length > 12 ? 'disabled' : ''}>${work === 'text' ? tr('Отправляю…') : `${ic('msg')} ${tr('Прислать текстом')}`}</button>
    <div class="acts"><button class="sec" data-send="pdf" ${work ? 'disabled' : ''}>${work.startsWith('pdf') ? tr('Собираю PDF') + work.slice(3) : `${ic('pdf')} PDF ${tr('с постерами')}`}</button><button class="sec" data-send="csv" ${work ? 'disabled' : ''}>${ic('chart')} ${tr('Таблица CSV')}</button></div><p class="sub" style="margin-top:14px;font-size:14px">${tr('Бот пришлёт это тебе в чат, оттуда можно переслать кому угодно.')}</p>` : `<p class="sub" style="margin-top:20px">${tr('Здесь пока пусто.')}</p>`}`);
    $('e-what').value = o.what; },
  change(e) { if (e.id === 'e-what') { o.what = e.value; L.keepY(); } },
  keepY() { const y = over.scrollTop; L.draw(); over.scrollTop = y; },
  async click(b) { const d = b.dataset;
    if (d.kd != null) { k = d.kd; return L.keepY(); }
    if (d.opt) { o[d.opt] = !o[d.opt]; return L.keepY(); }
    if (!d.send || work) return;
    work = d.send; L.keepY();
    try {
      if (d.send === 'text') await post('export/text', { parts: X.text(pickL(), opt()) });
      else { const f = d.send === 'csv' ? new Blob([X.csv(pickL(), opt())]) : await X.pdf(pickL(), opt(), p => { const el = over.querySelector('[data-send=pdf]'); if (el) el.textContent = `${tr('Собираю PDF')} ${Math.round(p * 100)}%`; });
        await api('export/file', { method: 'POST', body: f, headers: { 'Content-Type': d.send === 'csv' ? 'text/csv' : 'application/pdf' } }); }
      toast(tr('Готово, смотри чат с ботом')); buzz('medium');
    } catch (e) { if (e.message === 'closed') { toast(tr('Разреши боту писать тебе и повтори')); try { tg.requestWriteAccess(); } catch {} } else { console.error(e); toast(tr('Не отправилось, попробуй ещё раз')); } }
    work = ''; if (layers[layers.length - 1] === L) L.keepY(); } };
  open(L);
}

/* ───────── Нажатия ───────── */
const goBack = () => { const l = layers[layers.length - 1]; if (l) { if (!(l.back && l.back())) back(); } else if (tab === 'pick' && !home && quiz && !result && quiz.undo.length) undoQuiz(); else if (!atHome()) goHome(); };
$('hnav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.dataset.do === 'home' ? goHome() : goBack(); });
document.addEventListener('change', e => { const l = layers[layers.length - 1]; if (l && l.change) l.change(e.target); if (e.target.id === 'city') { me.city = e.target.value; saveMe(); } });
over.addEventListener('input', e => { const l = layers[layers.length - 1]; if (l && l.input) l.input(e.target); });
over.addEventListener('keydown', e => { const l = layers[layers.length - 1]; if (e.key === 'Enter' && l && l.enter && e.target.id === 'lnew') l.enter(); });
over.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.do === 'back') return goBack(); if (b.dataset.do === 'home') return goHome(); const l = layers[layers.length - 1]; if (b.dataset.who) { l.y = over.scrollTop; if (l.keep && $('fdate')) l.keep(); return openPerson(+b.dataset.who); } if (b.dataset.open) { l.y = over.scrollTop; if (l.keep && $('fdate')) l.keep(); return openFilm(known2(+b.dataset.open)); } if (l && l.click) l.click(b); });
$('nav').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.tab; wipe = false; noFind(); draw(); window.scrollTo(0, 0); });
main.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, k = d.do;
  if (d.y != null) { snap(); W.answerTrait(me, W.nextItem(me).id, +d.y, performance.now() - t0); saveMe(); return next(); }
  if (d.v != null) { ev('eve_start'); snap(); quiz.mood.v = +d.v; quiz.mood.a = +d.a; return next(); }
  if (d.fine != null) { snap(); quiz.mood.fine = { ...quiz.mood.fine, [quiz.steps[quiz.i].q.f]: +d.fine }; return next(); }
  if (d.o != null) { snap(); const s = quiz.steps[quiz.i].k; quiz.mood[s] = s === 'fresh' ? +d.o : d.o; if (s === 'kind') { quiz.steps.length = quiz.i + 1; quiz.steps.push(...eve(d.o, false)); } return next(); }
  if (d.veto) { const v = quiz.mood.veto, on = v.includes(d.veto); quiz.mood.veto = on ? v.filter(x => x !== d.veto) : [...v, d.veto]; b.setAttribute('aria-pressed', !on); return; }
  if (d.love) { const id = +d.love; if (loveSet.has(id)) loveSet.delete(id); else loveSet.set(id, 1); b.setAttribute('aria-pressed', loveSet.has(id)); return; }
  if (d.lang) { b.disabled = true; return setLang(d.lang); }
  if (d.gift) {
    b.disabled = true;
    try { const { link } = await post('donate', { amount: +d.gift });
      if (tg.openInvoice) tg.openInvoice(link, s => { if (s === 'paid') { toast(tr('Спасибо за поддержку!')); buzz('medium'); } else if (s === 'failed') toast(tr('Оплата не прошла')); }); else tg.openTelegramLink(link);
    } catch { toast(tr('Нет связи, попробуй ещё раз')); }
    b.disabled = false; return;
  }
  if (d.kd != null) { kd = d.kd; found = null; const y = window.scrollY; draw(); window.scrollTo(0, y); if (sq) $('find').dispatchEvent(new Event('input', { bubbles: true })); return; }
  if (d.seg) { seg = d.seg; qEdit = false; return draw(); }
  if (d.tick) return tickShelf(+d.tick);
  if (d.who) return openPerson(+d.who);
  if (d.open) return openFilm(known2(+d.open));
  if (wantClick(d, kd, () => { const y = window.scrollY; draw(); window.scrollTo(0, y); })) return;
  if (d.self != null) { W.tellType(me, d.self); saveMe(); const y = window.scrollY; draw(); window.scrollTo(0, y); return; }
  if (d.film) return openFilm(result.picks[+d.film].card);
  if (d.watch) return web(watchQ(result.picks[+d.watch].card));
  if (d.choose) { b.disabled = true; return choose(result.picks[+d.choose]).finally(() => { b.disabled = false; }); }
  if (d.want) { ev('want', +d.want); put(result.picks[+d.want].card, { status: 'want', hide: null, st: null, sn: null }); buzz(); return draw(); }
  if (d.seen) { const c = result.picks[+d.seen].card; if ((films.get(c.id) || {}).status !== 'seen') put(c, { status: 'seen' }); return openFilm(c); }
  if (d.not) { ev('not', +d.not); const p = result.picks[+d.not]; W.rate(me, { id: p.card.id, x: p.x }, 'no', { phi: p.phi }, result.mood); saveMe(); const f = films.get(p.card.id); put(p.card, { status: f && f.status === 'seen' ? 'seen' : 'no', hide: true }); toast(tr('Учёл, похожие опустятся ниже')); return draw(); }
  if (k === 'start') return startQuiz('eve');
  if (k === 'wantlist') return openWant();
  if (k === 'together') return openTogether();
  if (k === 'friends') return openFriends();
  if (k === 'news') return openNews();
  if (k === 'shows' || k === 'sched') return openShows(k === 'sched' ? 'cal' : 'my');
  if (k === 'guide') return openGuide();
  if (k === 'about') return openAbout();
  if (k === 'lists') return openLists();
  if (k === 'mylists') return openMyLists();
  if (k === 'fromwant') { if (!known()) toast(tr('Сначала короткое знакомство')); else if (tonight()) return reuse('want', kd); return startQuiz('eve', 'want', kd); }
  if (k === 'resume') { home = false; draw(); return window.scrollTo(0, 0); }
  if (d.reuse) return tonight() ? reuse(undefined, d.reuse) : startQuiz('eve', undefined, d.reuse);
  if (k === 'more') return startQuiz('more');
  if (k === 'undo') return undoQuiz();
  if (k === 'again') { quiz.mood.again = !quiz.mood.again; b.setAttribute('aria-pressed', quiz.mood.again); return; }
  if (k === 'done') { quiz.mood.done = !quiz.mood.done; b.setAttribute('aria-pressed', quiz.mood.done); return; }
  if (k === 'veto') { ev('eve_base'); snap(); return next(); }
  if (k === 'enough') { quiz.enough = true; quiz.i = quiz.steps.length - 1; return next(); }
  if (k === 'retry') { quiz.i = quiz.steps.length - 1; return next(); }
  if (k === 'five') { const my = ++run; show(`<p class="load">${tr('Ищу ещё…')}</p>`); try { await finish(quiz, my); } catch { draw(); toast(tr('Нет связи, попробуй ещё раз')); } return; }
  if (k === 'newday') { const again = result && result.reuse && { s: result.source, k: result.mood.kind }; if (again) { ls.set('last', null); return startQuiz('eve', again.s, again.s ? again.k : undefined); } result = quiz = null; ls.set('last', null); return draw(); }
  if (k === 'loved') {
    b.disabled = true; let D = []; if (loveSet.size) try { D = await some([...loveSet.keys()].map(detail)); } catch { b.disabled = false; return toast(tr('Нет связи, попробуй ещё раз')); }
    snap(); W.love(me, D.map(m => eng(m)), []); me.log.forEach(l => { delete l.t; }); D.forEach(m => put(card(m), { status: 'seen', fav: true })); saveMe(); return next();
  }
  if (k === 'swipe') return openSwipe();
  if (k === 'export') return openExport();
  if (k === 'stats') return openStats();
  if (k === 'copy') { try { await navigator.clipboard.writeText(link()); toast(tr('Скопировал')); } catch { toast(tr('Выдели ссылку и скопируй вручную')); } return; }
  if (k === 'wipe') { if (!wipe) { wipe = true; const y = window.scrollY; draw(); return window.scrollTo(0, y); }
    b.disabled = true; clearTimeout(timer); wiped = true;
    try { await api('me', { method: 'DELETE' }); ['me', 'films', 'dirty', 'last', 'hello'].forEach(x => { try { localStorage.removeItem(KEY + x); } catch {} }); location.reload(); } catch { wiped = false; b.disabled = false; toast(tr('Не удалилось, нет связи')); } }
});

/* ───────── Запуск ───────── */
/* После смены языка названия фильмов в дневнике обновляются понемногу */
async function retitle() {
  const mine = myLists().flatMap(l => l.f).filter(c => c.l !== TL && !films.has(c.id)).slice(0, 60);
  if (mine.length) { for (const m of await some(mine.map(c => detail(c.id)))) for (const l of myLists()) for (const c of l.f) if (c.id === m.id) { c.t = m.title || c.t; c.l = TL; } saveMe(); }
  const old = [...films.values()].filter(f => f.status !== 'no' && (f.l || 'ru') !== TL).slice(0, 80); if (!old.length) return;
  for (const m of await some(old.map(f => detail(f.id)))) { const f = films.get(m.id); if (f) put(f, { t: m.title || f.t, l: TL }); }
  if (!layers.length && tab === 'mine') draw();
}
/* Обновления доходят сразу: телефон держит старую страницу до 10 минут, поэтому сверяем номер версии мимо кэша.
   Метка r не даёт перезагружаться по кругу; хвост адреса (#…) нужен Telegram */
const VER = +(/app\.js\?v=(\d+)/.exec((document.querySelector('script[src*="app.js"]') || {}).src) || [])[1] || 0;
const newer = async () => { try { const n = +(/app\.js\?v=(\d+)/.exec(await (await fetch('index.html?t=' + Date.now(), { cache: 'no-store' })).text()) || [])[1]; return n > VER && +new URLSearchParams(location.search).get('r') !== n ? n : 0; } catch { return 0; } };
const update = n => { if (n) location.replace(location.pathname + '?r=' + n + DEEP.filter(k => link0[k]).map(k => `&${k}=${encodeURIComponent(link0[k])}`).join('') + location.hash); return !!n; };
const calm = n => (!quiz || result) && !layers.length && !sq && update(n);   // посреди вопросов или открытой карточки не дёргаем
document.addEventListener('visibilitychange', () => { if (!document.hidden) newer().then(calm); });
const link0 = Object.fromEntries(new URLSearchParams(location.search));
async function boot() {
  const N = newer();
  if (!tg || !tg.initData) { main.innerHTML = `<div class="hero"><h2>WatchMood ${tr('живёт в Telegram')}</h2><p>${tr('Открой бота и нажми кнопку «WatchMood».')}</p><a class="go" style="text-align:center;text-decoration:none" href="https://t.me/watchmood_app_bot">${tr('Открыть бота')}</a></div>`; return; }
  try { tg.ready(); tg.expand(); tg.setHeaderColor('#0b0b0c'); tg.setBackgroundColor('#0b0b0c'); tg.disableVerticalSwipes && tg.disableVerticalSwipes(); tg.BackButton.onClick(goBack); } catch {}
  if (!API) { main.innerHTML = `<div class="hero"><h2>${tr('Почти готово')}</h2><p>${tr('Осталось подключить сервер.')}</p></div>`; return; }
  const L = ls.get('me'); dirty = ls.get('dirty', dirty); films = new Map(ls.get('films', []).map(f => [f.id, f]));
  let srv = null; try { srv = await api('me'); } catch (e) { console.error(e); if (e.status === 401) { main.innerHTML = `<div class="hero"><h2>${tr('Открой приложение заново')}</h2><p>${tr('Закрой его и нажми кнопку «WatchMood» в чате с ботом.')}</p></div>`; return; } }
  if (update(await Promise.race([N, new Promise(r => setTimeout(r, 1500, 0))]))) return;
  N.then(calm);
  if (srv) {
    const mine = new Map(dirty.films.map(i => [i, films.get(i)])); films = new Map(srv.films.map(f => [f.id, f]));
    for (const [i, f] of mine) f ? films.set(i, f) : films.delete(i);
    info = { code: srv.code, invited: srv.invited, bot: srv.bot }; ls.set('info', info);
  } else { info = ls.get('info', info); $('sync').textContent = tr('Нет связи'); if (!L) { main.innerHTML = `<div class="hero"><h2>${tr('Нет связи с сервером')}</h2><p>${tr('Проверь интернет и открой приложение ещё раз.')}</p></div>`; return; } }
  const useLocal = L && (!srv || (L.at || 0) > (srv.profileAt || 0));
  me = (useLocal ? revive(L.p) : srv && revive(srv.profile)) || W.newProfile(); profileAt = useLocal ? L.at : (srv && srv.profileAt) || 0;
  let ch = useLocal && !!srv;
  for (const a of (srv && srv.answers) || []) if (!dirty.answered.includes(a.film)) { if (a.phi && a.x) { unlearn(a.film); W.rate(me, { id: a.film, x: a.x }, a.kind, { phi: a.phi }, a.mood || {}); } dirty.answered.push(a.film); ch = true; }
  for (const f of films.values()) if (learn(f)) ch = true;
  me.seen = [];
  /* Язык, выбранный на другом устройстве, приходит вместе с профилем */
  if (me.lang && me.lang !== lang && !window.WMI18n.chosen) { window.WMI18n.save(me.lang); return location.reload(); }
  local(); if (ch) saveMe(); else if (dirty.films.length || dirty.profile) later();
  const last = ls.get('last'); if (last && last.day === today()) result = last.result;
  $('nav').hidden = false; draw();
  const go = DEEP.some(k => link0[k]);
  if (go) { try { history.replaceState(null, '', location.pathname + location.hash); } catch {} home = true; draw(); deep(link0); for (const k of DEEP) delete link0[k]; }
  if (!go && !n0() && !films.size && !ls.get('hello')) { ls.set('hello', 1); openAbout(); }   // новичка встречает приветственная страница, один раз
  if (srv) retitle().catch(() => {});
}
boot();
})();
