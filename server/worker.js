/* Сервер WatchMood (Cloudflare Workers + D1).
   Секреты: BOT_TOKEN (от @BotFather), TMDB_TOKEN (API Read Access Token).
   Алгоритм считается на телефоне, здесь только вход, хранение, TMDB и бот. */
import { LANGS, TEXT, langOf } from './texts.js';
import { sagaCheck } from './sagacheck.js';
import { bump, EVENTS, report, gifts, person } from './stats.js';
import { about, samples } from './translate.js';
import { GUIDE, guide, guideChat, guideDemo } from './guide.js';
import { NEWS, checkNews, sendNews, recent } from './news.js';
import { ART, poster, hero, putShare, sweepShares, shared, heroDemo } from './art.js';
import { social, SOCIAL, wipeSocial, sweep, openTo, newCode } from './social.js';
const enc = new TextEncoder();
const hmac = async (key, text) => {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
};
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const same = (a, b) => { if (typeof a !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const now = () => Math.floor(Date.now() / 1000);
const DAY = 86400;

/* ── База ── */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, created INTEGER, code TEXT UNIQUE, ref TEXT, profile TEXT, profile_at INTEGER DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS users_ref ON users(ref)`,
  `CREATE TABLE IF NOT EXISTS films(user INTEGER, film INTEGER, status TEXT, data TEXT, updated INTEGER, PRIMARY KEY(user, film)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS asks(user INTEGER, film INTEGER, title TEXT, day TEXT, due INTEGER, state TEXT, payload TEXT, PRIMARY KEY(user, film)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS asks_due ON asks(state, due)`,
  `CREATE TABLE IF NOT EXISTS donations(id INTEGER PRIMARY KEY, charge TEXT UNIQUE, user INTEGER, amount INTEGER, at INTEGER, state TEXT)`,
  `CREATE TABLE IF NOT EXISTS texts(film INTEGER, lang TEXT, text TEXT, auto INTEGER, at INTEGER, PRIMARY KEY(film, lang)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS counts(day TEXT, k TEXT, n INTEGER, PRIMARY KEY(day, k)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v INTEGER) WITHOUT ROWID`,
  ...SOCIAL, ...NEWS, ...GUIDE, ...ART
];
let ready = null;
/* Эти колонки добавлены позже: в старой базе их ещё нет. Владелец: самый первый человек в базе, запоминается навсегда */
const upgrade = async db => {
  for (const [c, t] of [['lang', 'TEXT'], ['last', 'INTEGER']]) try { await db.prepare(`SELECT ${c} FROM users LIMIT 1`).first(); } catch { await db.prepare(`ALTER TABLE users ADD COLUMN ${c} ${t}`).run(); }
  await db.prepare(`INSERT OR IGNORE INTO meta(k,v) SELECT 'owner',id FROM users WHERE created IS NOT NULL ORDER BY created LIMIT 1`).run();
};
const schema = db => ready ||= db.batch(SCHEMA.map(s => db.prepare(s))).then(() => upgrade(db)).catch(e => { ready = null; throw e; });
async function ensureUser(db, u, ref) {
  await db.prepare('INSERT INTO users(id,name,created,code,ref) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING')
    .bind(u.id, String(u.first_name || '').slice(0, 80), now(), newCode(), ref || null).run();
}

/* ── Вход: подпись Telegram, https://core.telegram.org/bots/webapps ── */
async function auth(req, env) {
  const raw = (req.headers.get('Authorization') || '').replace(/^tma /, '');
  if (!raw || raw.length > 8192) return null;
  const p = new URLSearchParams(raw), hash = p.get('hash'); p.delete('hash');
  const text = [...p].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  if (!same(hash, hex(await hmac(await hmac('WebAppData', env.BOT_TOKEN), text)))) return null;
  const age = now() - Number(p.get('auth_date'));
  if (!(age < DAY)) return null;
  try { const u = JSON.parse(p.get('user')); return Number.isSafeInteger(u.id) ? u : null; } catch { return null; }
}

/* ── Бот ── */
const tg = async (env, method, body) => {
  const form = body instanceof FormData;
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: form ? {} : { 'Content-Type': 'application/json' }, body: form ? body : JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, error_code: r.status }));
};
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const openBtn = (env, text) => ({ inline_keyboard: [[{ text, web_app: { url: env.APP_URL } }]] });
const hookSecret = async env => hex(await hmac(env.BOT_TOKEN, 'webhook'));
const ASK = (f, T) => ({ inline_keyboard: [
  [{ text: T.hit, callback_data: `a:hit:${f}` }, { text: T.no, callback_data: `a:no:${f}` }],
  [{ text: T.later, callback_data: `a:later:${f}` }],
  [{ text: T.skip, callback_data: `a:skip:${f}` }]] });
const userText = async (db, u) => { const r = await db.prepare('SELECT lang FROM users WHERE id=?').bind(u.id).first(); return TEXT[langOf(r && r.lang, u.language_code)]; };
/* Сериал хранится с отрицательным номером. Через три дня спрашиваем не «как», а «затянуло ли» */
const ASKTV = (f, T) => ({ inline_keyboard: [
  [{ text: T.go, callback_data: `a:go:${f}` }, { text: T.drop, callback_data: `a:drop:${f}` }],
  [{ text: T.notyet, callback_data: `a:skip:${f}` }]] });
const STARS = f => ({ inline_keyboard: [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10]].map(r => r.map(n => ({ text: String(n), callback_data: `r:${n}:${f}` }))) });

async function putSeen(db, user, film, patch, base = {}) {
  const row = await db.prepare('SELECT data FROM films WHERE user=? AND film=?').bind(user, film).first();
  const data = { ...base, ...(row ? JSON.parse(row.data) : {}), ...patch };
  await db.prepare(`INSERT INTO films(user,film,status,data,updated) VALUES(?,?,'seen',?,?) ON CONFLICT(user,film) DO UPDATE SET status='seen',data=excluded.data,updated=excluded.updated`)
    .bind(user, film, JSON.stringify(data), now()).run();
}
/* Донаты звёздами Telegram (валюта XTR). Ничего не открывают. Вернуть можно самому через /paysupport, пока звёзды не вышли из удержания */
const GIFTS = [25, 50, 100, 250, 500], REFUND_DAYS = 21;
const giftOk = (p, user) => { const [k, id, n] = String(p.invoice_payload).split(':'); return k === 'donate' && Number(id) === user && p.currency === 'XTR' && Number(n) === p.total_amount && GIFTS.includes(p.total_amount); };
const ownerId = async db => (await db.prepare(`SELECT v FROM meta WHERE k='owner'`).first() || {}).v;
/* Сообщение владельцу о деньгах. Если не дошло, донат всё равно записан и виден в /donations */
const tellOwner = async (env, text) => { try { const id = await ownerId(env.DB); if (id) await tg(env, 'sendMessage', { chat_id: id, text, parse_mode: 'HTML' }); } catch (e) { console.error('owner', e); } };
async function paySupport(env, u) {
  const T = await userText(env.DB, u), { results } = await env.DB.prepare(`SELECT id,amount,at FROM donations WHERE user=? AND state='paid' AND at>? ORDER BY at DESC LIMIT 5`).bind(u.id, now() - REFUND_DAYS * DAY).all();
  return tg(env, 'sendMessage', { chat_id: u.id, text: results.length ? T.refundPick : T.refundNone, ...(results.length ? { reply_markup: { inline_keyboard: results.map(d => [{ text: `↩ ${d.amount} ⭐, ${new Date(d.at * 1000).toISOString().slice(0, 10)}`, callback_data: `p:back:${d.id}` }]) } } : {}) });
}
async function refund(env, q, id) {
  const db = env.DB, T = await userText(db, q.from), at = { chat_id: q.message.chat.id, message_id: q.message.message_id };
  /* Сначала помечаем, потом возвращаем: двойное нажатие не вернёт дважды */
  const d = await db.prepare(`UPDATE donations SET state='refunding' WHERE id=? AND user=? AND state='paid' AND at>? RETURNING charge,amount`).bind(id, q.from.id, now() - REFUND_DAYS * DAY).first();
  if (!d) return;
  const r = await tg(env, 'refundStarPayment', { user_id: q.from.id, telegram_payment_charge_id: d.charge }).catch(() => ({})), ok = r.ok || /ALREADY_REFUNDED/i.test(r.description || '');
  await db.prepare('UPDATE donations SET state=? WHERE id=?').bind(ok ? 'refunded' : 'paid', id).run();
  if (ok) await tellOwner(env, `↩ ${person(q.from.id, q.from.first_name)} вернул свой донат: ${d.amount} ⭐`);
  return tg(env, 'editMessageText', { ...at, text: ok ? T.refunded(d.amount) : T.refundFail });
}
async function onUpdate(env, up) {
  const db = env.DB, m = up.message, q = up.callback_query, pre = up.pre_checkout_query;
  if (pre) { const ok = giftOk(pre, pre.from.id); return tg(env, 'answerPreCheckoutQuery', { pre_checkout_query_id: pre.id, ok, ...(ok ? {} : { error_message: TEXT[langOf(null, pre.from.language_code)].payBad }) }); }
  if (m && m.successful_payment) {
    const p = m.successful_payment;
    const fresh = await db.prepare(`INSERT INTO donations(charge,user,amount,at,state) VALUES(?,?,?,?,'paid') ON CONFLICT(charge) DO NOTHING RETURNING id`).bind(p.telegram_payment_charge_id, m.from.id, p.total_amount, now()).first();
    if (fresh) await tellOwner(env, `⭐ Новый донат: <b>${p.total_amount} ⭐</b>\nОт: ${person(m.from.id, [m.from.first_name, m.from.last_name].filter(Boolean).join(' '))}${m.from.username ? ` (@${m.from.username})` : ''}\n\nВсе донаты: /donations`);
    return tg(env, 'sendMessage', { chat_id: m.chat.id, text: (await userText(db, m.from)).thanks(p.total_amount) });
  }
  if (m && m.refunded_payment) return db.prepare(`UPDATE donations SET state='refunded' WHERE charge=?`).bind(m.refunded_payment.telegram_payment_charge_id).run();
  if (m && m.chat.type === 'private' && /^\/stats\b/.test(m.text || '') && await ownerId(db) === m.from.id)
    return tg(env, 'sendMessage', { chat_id: m.chat.id, text: await report(db, now()), parse_mode: 'HTML' });
  if (m && m.chat.type === 'private' && /^\/donations\b/.test(m.text || '') && await ownerId(db) === m.from.id) {
    const b = await tg(env, 'getMyStarBalance', {}).catch(() => ({}));
    return tg(env, 'sendMessage', { chat_id: m.chat.id, text: await gifts(db, now(), b.ok && b.result ? b.result.amount : null), parse_mode: 'HTML' });
  }
  if (m && m.chat.type === 'private' && /^\/paysupport\b/.test(m.text || '')) return paySupport(env, m.from);
  if (m && m.chat.type === 'private' && /^\/terms\b/.test(m.text || '')) return tg(env, 'sendMessage', { chat_id: m.chat.id, text: (await userText(db, m.from)).terms });
  if (m && m.chat.type === 'private') {
    const mv = /^\/start m-(n?)(\d{1,9})$/.exec(m.text || ''); if (mv) { await ensureUser(db, m.from); const T = await userText(db, m.from); return tg(env, 'sendMessage', { chat_id: m.chat.id, text: T.adviceOpen, reply_markup: openTo(env, T.openFilm, { m: (mv[1] ? '-' : '') + mv[2] }) }); }
    const ref = /^\/start (?:([gf])-)?([a-z0-9]{8})$/.exec(m.text || ''), call = ref && ref[1];
    /* Приглашение на общий вечер (g-…) или в друзья (f-…) */
    const host = call ? await db.prepare(call === 'g' ? 'SELECT u.code,u.name FROM rooms r JOIN users u ON u.id=r.owner WHERE r.id=? AND r.at>?' : 'SELECT u.code,u.name FROM invites i JOIN users u ON u.id=i.user WHERE i.code=? AND i.at>?').bind(ref[2], now() - (call === 'g' ? 1 : 7) * DAY).first() : null;
    await ensureUser(db, m.from, call ? host && host.code : ref && ref[2]);
    const T = await userText(db, m.from);
    if (call) return tg(env, 'sendMessage', { chat_id: m.chat.id, parse_mode: 'HTML', text: !host ? T.oldLink : call === 'g' ? T.roomCall(esc(host.name)) : T.friendCall(esc(host.name)), reply_markup: host ? openTo(env, call === 'g' ? T.join : T.look, { [call]: ref[2] }) : openBtn(env, T.open) });
    if (m.text && m.text[0] !== '/') { const r = await db.prepare('SELECT lang FROM users WHERE id=?').bind(m.from.id).first(); await bump(db, 'guide', now()); return guideChat(env, m.from, langOf(r && r.lang, m.from.language_code), m.text, false, tg); }
    await tg(env, 'sendMessage', { chat_id: m.chat.id, reply_markup: openBtn(env, T.open), text: /^\/start/.test(m.text || '') ? T.hi : T.guideHelp });
  }
  if (!q || !q.message) return;
  if (q.data === 'g:more') { await tg(env, 'answerCallbackQuery', { callback_query_id: q.id }); const r = await db.prepare('SELECT lang FROM users WHERE id=?').bind(q.from.id).first(); return guideChat(env, q.from, langOf(r && r.lang, q.from.language_code), '', true, tg); }
  const [kind, val, id] = String(q.data).split(':'), film = Number(id), user = q.from.id;
  const at = { chat_id: q.message.chat.id, message_id: q.message.message_id };
  const ask = await db.prepare('SELECT * FROM asks WHERE user=? AND film=?').bind(user, film).first();
  await tg(env, 'answerCallbackQuery', { callback_query_id: q.id });
  if (kind === 'p') return refund(env, q, film);
  if (!ask) return;
  const t = esc(ask.title), T = await userText(db, q.from);
  if (kind === 'a' && ask.state === 'sent') {
    if ((film < 0 ? ['go', 'drop', 'skip'] : ['hit', 'no', 'later', 'skip']).includes(val)) await bump(db, (film < 0 ? 'tv_' : 'bot_') + val, now()); else return;
    if (val === 'skip') {
      await db.prepare('DELETE FROM asks WHERE user=? AND film=?').bind(user, film).run();
      return tg(env, 'editMessageText', { ...at, text: T.skipped(t), parse_mode: 'HTML', reply_markup: openBtn(env, T.other) });
    }
    if (film < 0) {
      await db.prepare('UPDATE asks SET state=? WHERE user=? AND film=?').bind(val === 'go' ? 'hit' : 'no', user, film).run();
      const row = await db.prepare(`SELECT status,json_extract(data,'$.st') st FROM films WHERE user=? AND film=?`).bind(user, film).first(), over = val === 'go' && row && row.status === 'seen' && !row.st;   // уже досмотрел: обратно в «смотрю» не возвращаем
      if (!over) await putSeen(db, user, film, { st: val === 'go' ? 'now' : 'drop' }, JSON.parse(ask.payload).card);
      return tg(env, 'editMessageText', { ...at, text: val === 'go' ? T.going(t) : T.dropped(t), parse_mode: 'HTML', reply_markup: openBtn(env, val === 'go' ? T.diary : T.other) });
    }
    await db.prepare('UPDATE asks SET state=? WHERE user=? AND film=?').bind(val, user, film).run();
    await putSeen(db, user, film, { date: ask.day }, JSON.parse(ask.payload).card);
    return tg(env, 'editMessageText', { ...at, text: T.saved(t), parse_mode: 'HTML', reply_markup: STARS(film) });
  }
  if (kind === 'r' && Number(val) >= 1 && Number(val) <= 10) {
    await putSeen(db, user, film, { rating: Number(val) }, { t: ask.title, added: Date.now() });
    return tg(env, 'editMessageText', { ...at, text: T.rated(t, Number(val)), parse_mode: 'HTML', reply_markup: openBtn(env, T.diary) });
  }
}
/* Каждые 10 минут: «Как фильм?» тем, у кого подошло время */
async function sendAsks(env) {
  await schema(env.DB);
  const { results } = await env.DB.prepare(`SELECT user,film,title,(SELECT lang FROM users WHERE id=asks.user) lang FROM asks WHERE state='wait' AND due<=? ORDER BY due LIMIT 40`).bind(now()).all();
  const done = []; let n = 0;
  for (const a of results) {
    n++;
    const T = TEXT[langOf(a.lang)], r = await tg(env, 'sendMessage', { chat_id: a.user, text: (a.film < 0 ? T.asktv : T.ask)(esc(a.title)), parse_mode: 'HTML', reply_markup: (a.film < 0 ? ASKTV : ASK)(a.film, T) });
    if (r.ok) done.push(env.DB.prepare(`UPDATE asks SET state='sent' WHERE user=? AND film=?`).bind(a.user, a.film));
    else if ([400, 403].includes(r.error_code)) done.push(env.DB.prepare('DELETE FROM asks WHERE user=? AND film=?').bind(a.user, a.film));
    else break;   // лимит Telegram или сбой: попробуем через 10 минут
  }
  done.push(env.DB.prepare(`DELETE FROM asks WHERE state IN ('done','sent') AND due<?`).bind(now() - 30 * DAY));
  await env.DB.batch(done);
  return n;
}
/* За один запуск бесплатный сервер разрешает 50 внешних запросов: сначала вопросы, потом новинки, остаток на проверку новинок */
async function tick(env) {
  let left = 45 - (await sendAsks(env) || 0);
  if (left > 0) left -= await sendNews(env, Math.min(left, 20), tg);
  if (left > 0) await checkNews(env, left);
  await sweep(env.DB); await sweepShares(env.DB);
}

/* ── TMDB: только нужные адреса, ключ остаётся здесь ── */
const TMDB_OK = /^(discover\/(movie|tv)|trending\/(movie|tv)\/(day|week)|search\/(movie|tv|person)|(movie|tv)\/\d{1,9}(\/recommendations)?|collection\/\d{1,9}|person\/\d{1,9}|tv\/\d{1,9}\/season\/\d{1,3})$/;
async function tmdb(env, path, search) {
  if (!TMDB_OK.test(path)) return json({ error: 'path' }, 404);
  const r = await fetch(`https://api.themoviedb.org/3/${path}${search}`, { headers: { Authorization: `Bearer ${env.TMDB_TOKEN}`, Accept: 'application/json' },
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': /^(movie|collection)\//.test(path) ? 7 * DAY : /^(tv|person)\//.test(path) ? DAY / 2 : 3600, '400-599': 0 } } });
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': r.ok ? 'private, max-age=3600' : 'no-store' } });
}
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/* ── API приложения ── */
const STATUS = ['seen', 'want', 'no'];
async function api(req, env, u, path) {
  const db = env.DB, id = u.id;
  if (path === 'me' && req.method === 'GET') {
    await ensureUser(db, u);
    await db.prepare('UPDATE users SET last=? WHERE id=?').bind(now(), id).run();
    const [me, films, asks] = await db.batch([
      db.prepare('SELECT code,profile,profile_at,(SELECT COUNT(*) FROM users r WHERE r.ref=users.code) invited FROM users WHERE id=?').bind(id),
      db.prepare('SELECT film,status,data FROM films WHERE user=?').bind(id),
      db.prepare(`SELECT film,state,payload FROM asks WHERE user=? AND state IN ('hit','no','later')`).bind(id)]);
    const x = me.results[0];
    return json({ code: x.code, invited: x.invited, profile: x.profile && JSON.parse(x.profile), profileAt: x.profile_at, bot: env.BOT_NAME,
      films: films.results.map(f => ({ id: f.film, status: f.status, ...JSON.parse(f.data) })), answers: asks.results.map(a => ({ film: a.film, kind: a.state, ...JSON.parse(a.payload) })) });
  }
  if (path === 'me' && req.method === 'DELETE') {
    await wipeSocial(db, id);
    await db.batch(['DELETE FROM notices WHERE user=?', 'DELETE FROM guide WHERE user=?', 'DELETE FROM shares WHERE user=?', 'DELETE FROM films WHERE user=?', 'DELETE FROM asks WHERE user=?', 'DELETE FROM users WHERE id=?'].map(s => db.prepare(s).bind(id)));
    return json({ ok: true });
  }
  if (path === 'sync' && req.method === 'POST') {
    const b = await req.json(), q = [];
    await ensureUser(db, u);
    if (b.profile) {
      const s = JSON.stringify(b.profile); if (s.length > 300000) return json({ error: 'size' }, 413);
      q.push(db.prepare('UPDATE users SET profile=?,profile_at=? WHERE id=? AND profile_at<=?').bind(s, Number(b.profileAt) || 0, id, Number(b.profileAt) || 0));
    }
    if (LANGS.includes(b.lang)) q.push(db.prepare('UPDATE users SET lang=? WHERE id=? AND lang IS NOT ?').bind(b.lang, id, b.lang));
    for (const f of (b.films || []).slice(0, 60)) {
      if (!Number.isSafeInteger(f.id)) continue;
      if (!STATUS.includes(f.status)) { q.push(db.prepare('DELETE FROM films WHERE user=? AND film=?').bind(id, f.id)); continue; }
      const { id: film, status, ...data } = f, s = JSON.stringify(data);
      if (s.length > 12000) continue;
      q.push(db.prepare('INSERT INTO films(user,film,status,data,updated) VALUES(?,?,?,?,?) ON CONFLICT(user,film) DO UPDATE SET status=excluded.status,data=excluded.data,updated=excluded.updated').bind(id, film, status, s, now()));
      /* Уже оценил, бросил или отмечает серии: спрашивать об этом в чате незачем */
      if (status === 'seen' && (film > 0 ? data.rating : data.st === 'drop' || data.lw && (data.wn || !data.st))) q.push(db.prepare(`DELETE FROM asks WHERE user=? AND film=? AND state='wait'`).bind(id, film));
    }
    for (const f of (b.answered || []).slice(0, 60)) q.push(db.prepare(`UPDATE asks SET state='done',payload='{}' WHERE user=? AND film=? AND state IN ('hit','no','later')`).bind(id, Number(f)));
    if (q.length) await db.batch(q);
    return json({ ok: true });
  }
  if (path === 'guide' && req.method === 'POST') { const b = await req.json(), r = await db.prepare('SELECT lang FROM users WHERE id=?').bind(id).first(); if (!b.more && !String(b.q || '').trim()) return json({ error: 'bad' }, 400); await bump(db, 'guide', now()); return json(await guide(env, id, langOf(r && r.lang, u.language_code), String(b.q || ''), !!b.more)); }
  if (path === 'news' && req.method === 'GET') return json({ news: await recent(db, id) });
  if (path === 'event' && req.method === 'POST') { const { k } = await req.json(); if (!EVENTS.includes(k)) return json({ error: 'bad' }, 400); await bump(db, k, now()); return json({ ok: true }); }
  if (path === 'ask' && req.method === 'POST') {
    const b = await req.json(), payload = JSON.stringify(b.payload || {});
    if (!Number.isSafeInteger(b.film) || payload.length > 8000) return json({ error: 'bad' }, 400);
    const due = Math.min(Math.max(Number(b.due) || 0, now() + 3600), now() + 4 * DAY);
    await db.prepare(`INSERT INTO asks(user,film,title,day,due,state,payload) VALUES(?,?,?,?,?,'wait',?) ON CONFLICT(user,film) DO UPDATE SET title=excluded.title,day=excluded.day,due=excluded.due,state='wait',payload=excluded.payload`)
      .bind(id, b.film, String(b.title).slice(0, 200), String(b.day).slice(0, 10), due, payload).run();
    await bump(db, 'choose', now());
    return json({ ok: true });
  }
  if (path === 'ask/cancel' && req.method === 'POST') {
    const b = await req.json();
    await db.prepare('DELETE FROM asks WHERE user=? AND film=?').bind(id, Number(b.film)).run();
    return json({ ok: true });
  }
  const ab = /^about\/(tv\/)?(\d{1,9})$/.exec(path);
  if (ab && req.method === 'GET') return json(await about(env, Number(ab[2]), now(), !!ab[1]) || { text: '' });
  if (path === 'donate' && req.method === 'POST') {
    const { amount } = await req.json(); if (!GIFTS.includes(amount)) return json({ error: 'bad' }, 400);
    await ensureUser(db, u);
    const T = await userText(db, u), r = await tg(env, 'createInvoiceLink', { title: T.payTitle, description: T.payAbout, payload: `donate:${id}:${amount}`, provider_token: '', currency: 'XTR', prices: [{ label: T.payTitle, amount }] });
    return r.ok ? json({ link: r.result }) : json({ error: 'telegram' }, 502);
  }
  /* Экспорт уходит только самому человеку, в его чат с ботом */
  if (path === 'export/text' && req.method === 'POST') {
    const { parts } = await req.json();
    for (const text of (Array.isArray(parts) ? parts : []).slice(0, 12)) {
      const r = await tg(env, 'sendMessage', { chat_id: id, text: String(text), parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
      if (!r.ok) return json({ error: r.error_code === 403 ? 'closed' : 'telegram' }, 502);
    }
    return json({ ok: true });
  }
  const hr = /^hero\/(-?\d{1,9})\/([0-4])$/.exec(path); if (hr && req.method === 'GET') return hero(env, id, Number(hr[1]), Number(hr[2]));
  if (path === 'export/share' && req.method === 'POST') { const r = await db.prepare('SELECT lang FROM users WHERE id=?').bind(id).first(), x = await putShare(env, req, id, r && r.lang); return json(x, x.error ? x.error === 'limit' ? 429 : 400 : 200); }
  if (path === 'export/card' && req.method === 'POST') {
    if (Number(req.headers.get('Content-Length')) > 5e6) return json({ error: 'bad' }, 400);
    const T = await userText(db, u), { code } = await db.prepare('SELECT code FROM users WHERE id=?').bind(id).first() || {}, f = new FormData();
    f.set('chat_id', String(id)); f.set('photo', new Blob([await req.arrayBuffer()], { type: 'image/jpeg' }), 'watchmood.jpg'); f.set('caption', `${T.card} https://t.me/${env.BOT_NAME}${code ? '?start=' + code : ''}`);
    const r = await tg(env, 'sendPhoto', f);
    return r.ok ? json({ ok: true }) : json({ error: r.error_code === 403 ? 'closed' : 'telegram' }, 502);
  }
  if (path === 'export/file' && req.method === 'POST') {
    const type = req.headers.get('Content-Type'), ext = { 'application/pdf': 'pdf', 'text/csv': 'csv' }[type];
    if (!ext || Number(req.headers.get('Content-Length')) > 20e6) return json({ error: 'bad' }, 400);
    const f = new FormData(); f.set('chat_id', String(id)); f.set('document', new Blob([await req.arrayBuffer()], { type }), `watchmood-diary.${ext}`);
    const r = await tg(env, 'sendDocument', f);
    return r.ok ? json({ ok: true }) : json({ error: r.error_code === 403 ? 'closed' : 'telegram' }, 502);
  }
  return await social(req, env, u, path, { json, tg, bump }) || json({ error: 'not found' }, 404);
}

/* Связь бота с сервером. У нового адреса workers.dev Telegram иногда не находит IP, тогда подсказываем его сами */
const UPDATES = ['message', 'callback_query', 'pre_checkout_query'];
async function hook(env, origin) {
  const q = { url: origin + '/bot', secret_token: await hookSecret(env), allowed_updates: UPDATES };
  const a = await tg(env, 'setWebhook', q);
  if (a.ok || !/resolve host/i.test(a.description || '')) return a;
  const d = await fetch(`https://cloudflare-dns.com/dns-query?type=A&name=${new URL(origin).hostname}`, { headers: { Accept: 'application/dns-json' } }).then(r => r.json()).catch(() => ({}));
  const ip = ((d.Answer || []).find(x => x.type === 1) || {}).data;
  if (!ip) return a;
  await new Promise(r => setTimeout(r, 2500));   // Telegram не принимает две настройки подряд
  return tg(env, 'setWebhook', { ...q, ip_address: ip });
}
/* Если связь пропала или сбоит, сервер восстанавливает её сам */
async function healHook(env) {
  const i = await tg(env, 'getWebhookInfo', {}), r = i.result || {};
  if (i.ok && (r.url !== env.SELF_URL + '/bot' || !UPDATES.every(x => (r.allowed_updates || []).includes(x)) || now() - (r.last_error_date || 0) < 1200)) await hook(env, env.SELF_URL);
}

/* Открой /setup в браузере после загрузки: проверит ключи и сам настроит бота. Повторять безопасно */
async function setup(env, origin, uz, demo, cut, saga) {
  if (/^\d$/.test(saga || '')) return new Response((await sagaCheck(env, +saga)).join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const L = [], ok = (n, v, h) => { L.push(`${v ? 'ГОТОВО ' : 'ОШИБКА '} ${n}${v ? '' : ': ' + h}`); return v; };
  /* Сбой одной проверки не роняет страницу; ключи из текста ошибки вырезаем */
  const hide = e => [env.BOT_TOKEN, env.TMDB_TOKEN].filter(Boolean).reduce((t, k) => t.split(k).join('***'), String(e && e.message || e)).replace(/\d{6,}:[\w-]{20,}|eyJ[\w.-]+/g, '***').slice(0, 200);
  const step = async (n, f) => { try { return await f(); } catch (e) { ok(n, false, 'сбой: ' + hide(e)); } };
  await step('База данных', async () => { await schema(env.DB); ok('База данных', true); });
  /* Проверяем вид ключа до запроса: чаще всего подводит вставка */
  const looks = (n, name, v, re, h) => !v ? ok(n, false, `добавь секрет ${name} в настройках Cloudflare`) : re.test(v) || ok(n, false, `${h}. Сейчас в ${name} знаков: ${v.length}${/\s/.test(v) ? ', внутри есть пробел или перенос строки' : ''}${/[^\x20-\x7e\s]/.test(v) ? ', есть посторонние символы' : ''}`);
  if (looks('Ключ TMDB', 'TMDB_TOKEN', env.TMDB_TOKEN, /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/, 'нужен длинный API Read Access Token, он начинается с eyJ')) await step('Ключ TMDB', async () => {
    const r = await fetch('https://api.themoviedb.org/3/configuration', { headers: { Authorization: `Bearer ${env.TMDB_TOKEN}` } });
    ok('Ключ TMDB', r.ok, `TMDB ответил ${r.status}, скопируй API Read Access Token заново`);
  });
  if (looks('Токен бота', 'BOT_TOKEN', env.BOT_TOKEN, /^\d+:[\w-]{30,}$/, 'он должен выглядеть как цифры, двоеточие и длинный набор букв')) await step('Токен бота', async () => {
    const me = await tg(env, 'getMe', {});
    if (!ok('Токен бота', me.ok, 'не подошёл, скопируй его из BotFather заново')) return;
    ok('Имя бота', me.result.username === env.BOT_NAME, `токен от другого бота: @${me.result.username}`);
    const a = await hook(env, origin);
    ok('Связь бота с сервером', a.ok, a.description);
    const b = await tg(env, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'WatchMood', web_app: { url: env.APP_URL } } });
    ok('Кнопка приложения', b.ok, b.description);
    await tg(env, 'setMyDescription', { description: TEXT.ru.about });
    for (const l of ['uz', 'en']) await tg(env, 'setMyDescription', { description: TEXT[l].about, language_code: l });
    for (const l of LANGS) await tg(env, 'setMyCommands', { commands: Object.entries(TEXT[l].cmd).map(([command, description]) => ({ command, description })), ...(l === 'ru' ? {} : { language_code: l }) });
    /* Команды владельца видны в меню только ему */
    const own = await ownerId(env.DB); if (own) await tg(env, 'setMyCommands', { scope: { type: 'chat', chat_id: own }, commands: Object.entries({ ...TEXT.ru.cmd, donations: 'Донаты: кто, когда и сколько', stats: 'Статистика приложения' }).map(([command, description]) => ({ command, description })) });
  });
  if (uz) await step('Перевод', async () => { L.push(...await samples(env, now())); });
  if (cut) await step('Герои', async () => { await schema(env.DB); L.push(...await heroDemo(env)); });
  if (demo) { await schema(env.DB); L.push(...await guideDemo(env)); }
  /* Подсказка при ошибке: какие имена видит сервер. Значения не показываем, а имя, похожее на сам ключ, скрываем */
  if (!env.BOT_TOKEN || !env.TMDB_TOKEN) L.push('', 'Сервер видит имена: ' + Object.keys(env).map(k => /^[A-Za-z_ ]{1,30}$/.test(k) ? `[${k}]` : '[скрыто: в имени лишние символы]').join(' '));
  return new Response(L.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}

/* Лишний пробел или перенос строки при вставке ключа не должен ничего ломать */
const DEFAULTS = { APP_URL: 'https://mukhammaddiorakhmadjonov-prog.github.io/watchmood/?v=8', BOT_NAME: 'watchmood_app_bot', SELF_URL: 'https://watchmood.mukhammaddiorakhmadjonov.workers.dev' };   // если переменные случайно удалили в панели
const clean = env => { const e = { ...env }; for (const k in DEFAULTS) e[k] ||= DEFAULTS[k]; for (const k of ['BOT_TOKEN', 'TMDB_TOKEN']) if (typeof e[k] === 'string') e[k] = e[k].trim(); return e; };

export default {
  async fetch(req, env0) {
    const env = clean(env0), url = new URL(req.url), origin = new URL(env.APP_URL).origin;
    if (url.pathname === '/setup') return setup(env, url.origin, url.searchParams.has('uz'), url.searchParams.has('guide'), url.searchParams.has('hero'), url.searchParams.get('saga'));
    if (url.pathname === '/bot' && req.method === 'POST') {
      if (!env.BOT_TOKEN || !same(req.headers.get('X-Telegram-Bot-Api-Secret-Token'), await hookSecret(env))) return new Response('no', { status: 403 });
      let up = {};
      try { up = await req.json(); await schema(env.DB); await onUpdate(env, up); }
      catch (e) { console.error('bot', e); if (up.message && up.message.successful_payment) return new Response('retry', { status: 500 }); }   // платёж не теряем: Telegram пришлёт его ещё раз
      return new Response('ok');
    }
    if (url.pathname.startsWith('/img/')) return poster(url.pathname);
    if (url.pathname.startsWith('/share/')) { await schema(env.DB); return shared(env, url); }
    if (!url.pathname.startsWith('/api/')) return new Response('WatchMood');
    let res;
    if (req.method === 'OPTIONS') res = new Response(null, { status: 204 });
    else try {
      const u = env.BOT_TOKEN && await auth(req, env), path = url.pathname.slice(5);
      if (!u) res = json({ error: 'auth' }, 401);
      else if (path.startsWith('tmdb/')) res = req.method === 'GET' ? await tmdb(env, path.slice(5), url.search) : json({ error: 'method' }, 405);
      else { await schema(env.DB); res = await api(req, env, u, path); }
    } catch (e) { console.error('api', e); res = json({ error: 'server' }, 500); }
    res = new Response(res.body, res);
    res.headers.set('Access-Control-Allow-Origin', origin); res.headers.set('Vary', 'Origin');
    res.headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type'); res.headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE');
    res.headers.set('Access-Control-Max-Age', '86400');
    return res;
  },
  async scheduled(_, env, c) { const e = clean(env); c.waitUntil(healHook(e).catch(x => console.error('hook', x)).then(() => tick(e))); }
};
