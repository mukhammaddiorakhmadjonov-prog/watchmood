/* Общие вечера и друзья. Чужие отзывы, комментарии и ответы на вопросы о характере отсюда не уходят никогда */
import { TEXT, langOf } from './texts.js';
const DAY = 86400, HOUR = 3600, MAXROOM = 8;
export const SOCIAL = [
  `CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, owner INTEGER, at INTEGER, kind TEXT, kids INTEGER, res TEXT, shown TEXT, pick INTEGER) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS members(room TEXT, user INTEGER, name TEXT, at INTEGER, data TEXT, vote TEXT, PRIMARY KEY(room, user)) WITHOUT ROWID`,
  `CREATE INDEX IF NOT EXISTS members_user ON members(user)`,
  `CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY, user INTEGER, at INTEGER) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS friends(user INTEGER, friend INTEGER, code TEXT UNIQUE, at INTEGER, PRIMARY KEY(user, friend)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS limits(k TEXT PRIMARY KEY, n INTEGER, at INTEGER) WITHOUT ROWID`
];
const now = () => Math.floor(Date.now() / 1000);
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map(x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
export const appUrl = (env, q = {}) => { const u = new URL(env.APP_URL); for (const k in q) u.searchParams.set(k, q[k]); return u.href; };
export const openTo = (env, text, q) => ({ inline_keyboard: [[{ text, web_app: { url: appUrl(env, q) } }]] });
/* Дневной предел на действие: true, пока можно */
export async function allow(db, key, max) {
  const day = Math.floor(now() / DAY), r = await db.prepare('INSERT INTO limits(k,n,at) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n').bind(`${key}:${day}`, now()).first();
  return r.n <= max;
}
export async function wipeSocial(db, id) {
  await db.batch([['DELETE FROM friends WHERE user=? OR friend=?', id, id], ['DELETE FROM invites WHERE user=?', id], ['DELETE FROM members WHERE user=?', id], ['DELETE FROM rooms WHERE owner=?', id]].map(([s, ...a]) => db.prepare(s).bind(...a)));
}
export const sweep = db => db.batch([['DELETE FROM members WHERE room IN (SELECT id FROM rooms WHERE at<?)', now() - 2 * DAY], ['DELETE FROM rooms WHERE at<?', now() - 2 * DAY], ['DELETE FROM invites WHERE at<?', now() - 7 * DAY], ['DELETE FROM limits WHERE at<?', now() - 2 * DAY]].map(([s, a]) => db.prepare(s).bind(a)));
const nameOf = u => String(u.first_name || 'WatchMood').slice(0, 40);
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const textOf = async (db, id) => { const r = await db.prepare('SELECT lang FROM users WHERE id=?').bind(id).first(); return TEXT[langOf(r && r.lang)]; };
/* Карточка приходит с телефона, поэтому берём из неё только известные поля */
const clean = c => c && Number.isSafeInteger(c.id) ? { id: c.id, t: String(c.t || '').slice(0, 200), o: String(c.o || '').slice(0, 200), y: Number(c.y) || undefined, p: /^\/[\w.-]+$/.test(c.p || '') ? c.p : undefined, g: (Array.isArray(c.g) ? c.g : []).filter(Number.isFinite).slice(0, 8), s: Number(c.s) || undefined, l: c.l === 'en' ? 'en' : 'ru' } : null;

export async function social(req, env, u, path, { json, tg, bump }) {
  const db = env.DB, id = u.id, body = async () => (await req.json().catch(() => null)) || {}, P = req.method === 'POST';
  const say = async (to, f, q) => { const T = await textOf(db, to); const [text, btn] = f(T); return tg(env, 'sendMessage', { chat_id: to, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: openTo(env, btn, q) }).catch(() => ({})); };

  /* ── Подбор вместе ── */
  if (path === 'room' && P) {
    const b = await body(); if (!await allow(db, 'room' + id, 30)) return json({ error: 'limit' }, 429);
    const code = newCode(), fr = (Array.isArray(b.friends) ? b.friends : []).filter(x => typeof x === 'string').slice(0, MAXROOM - 1);
    await db.batch([db.prepare('INSERT INTO rooms(id,owner,at,kind,kids) VALUES(?,?,?,?,?)').bind(code, id, now(), b.kind === 'tv' ? 'tv' : 'film', b.kids ? 1 : 0), db.prepare('INSERT INTO members(room,user,name,at) VALUES(?,?,?,?)').bind(code, id, nameOf(u), now())]);
    let sent = 0; for (const c of fr) { const f = await db.prepare('SELECT friend FROM friends WHERE user=? AND code=?').bind(id, c).first(); if (f && (await say(f.friend, T => [T.roomCall(esc(nameOf(u))), T.join], { g: code })).ok) sent++; }
    await bump(db, 'room', now());
    return json({ id: code, sent });
  }
  if (path === 'rooms' && req.method === 'GET') {
    const { results } = await db.prepare(`SELECT r.id,r.kind,r.at,r.res IS NOT NULL done,(SELECT GROUP_CONCAT(name,', ') FROM members WHERE room=r.id AND user<>?) names FROM members m JOIN rooms r ON r.id=m.room WHERE m.user=? AND r.at>? ORDER BY r.at DESC LIMIT 5`).bind(id, id, now() - DAY).all();
    return json({ rooms: results });
  }
  const rm = /^room\/([a-z0-9]{8})(?:\/(join|answer|data|pick|vote|choose|leave))?$/.exec(path);
  if (rm) {
    const [, code, act] = rm, room = await db.prepare('SELECT * FROM rooms WHERE id=? AND at>?').bind(code, now() - DAY).first(); if (!room) return json({ error: 'gone' }, 404);
    const all = async () => (await db.prepare('SELECT * FROM members WHERE room=? ORDER BY at').bind(code).all()).results;
    let M = await all(), mine = M.find(m => m.user === id);
    const state = async () => { M = await all(); const r = await db.prepare('SELECT * FROM rooms WHERE id=?').bind(code).first(), res = r.res && JSON.parse(r.res);
      return json({ id: code, kind: r.kind, kids: !!r.kids, own: r.owner === id, host: (M.find(m => m.user === r.owner) || {}).name || '', pick: r.pick || null, members: M.map(m => ({ name: m.name, ready: !!m.data, you: m.user === id, vote: JSON.parse(m.vote || '[]') })), res }); };
    if (act === 'join' && P) {
      if (!mine) { if (M.length >= MAXROOM) return json({ error: 'full' }, 409); await db.prepare('INSERT INTO members(room,user,name,at) VALUES(?,?,?,?) ON CONFLICT DO NOTHING').bind(code, id, nameOf(u), now()).run(); }
      return state();
    }
    if (!mine) return json({ error: 'join' }, 403);
    if (!act && req.method === 'GET') return state();
    if (act === 'leave' && P) { await db.prepare('DELETE FROM members WHERE room=? AND user=?').bind(code, id).run(); return json({ ok: true }); }
    if (act === 'answer' && P) {
      const s = JSON.stringify(await body()); if (s.length > 6000) return json({ error: 'size' }, 413);
      const first = !mine.data; await db.prepare('UPDATE members SET data=? WHERE room=? AND user=?').bind(s, code, id).run();
      M = await all(); const wait = M.filter(m => !m.data).length;
      if (first && !wait && M.length > 1 && room.owner !== id && !room.res) await say(room.owner, T => [T.roomReady(M.length), T.look], { g: code });
      return state();
    }
    /* Ответы участников нужны телефону, который считает общий подбор. На экран они не попадают */
    if (act === 'data' && req.method === 'GET') {
      const R = M.filter(m => m.data); if (R.length < 2) return json({ error: 'few' }, 409);
      const ids = R.map(m => m.user), q = ids.map(() => '?').join(',');
      const { results } = await db.prepare(`SELECT film,MAX(data) data,COUNT(*) n FROM films WHERE status='want' AND user IN (${q}) AND film ${room.kind === 'tv' ? '<' : '>'} 0 GROUP BY film HAVING n>1 ORDER BY n DESC LIMIT 20`).bind(...ids).all();
      return json({ members: R.map(m => ({ name: m.name, ...JSON.parse(m.data) })), wants: results.map(r => { const c = clean({ ...JSON.parse(r.data), id: r.film }); return { ...c, n: r.n }; }), shown: JSON.parse(room.shown || '[]') });
    }
    /* Телефон присылает длинный список по порядку, сервер убирает то, что кто-то уже видел, и не говорит, кто именно */
    if (act === 'pick' && P) {
      const b = await body(), old = JSON.parse(room.shown || '[]'), C = (Array.isArray(b.list) ? b.list : []).slice(0, 60).map(x => ({ c: clean(x.c), who: (Array.isArray(x.who) ? x.who : []).slice(0, MAXROOM).map(w => [String(w[0]).slice(0, 40), Math.max(0, Math.min(99, Number(w[1]) || 0))]), n: Number(x.n) || 0, min: Number(x.min) || undefined, vote: Number(x.vote) || undefined })).filter(x => x.c && !old.includes(x.c.id));
      const ids = M.map(m => m.user), { results } = await db.prepare(`SELECT DISTINCT film FROM films WHERE user IN (${ids.map(() => '?').join(',')}) AND (status IN ('seen','no') AND (status='seen' OR json_extract(data,'$.hide'))) AND film IN (SELECT value FROM json_each(?))`).bind(...ids, JSON.stringify(C.map(x => x.c.id))).all();
      const bad = new Set(results.map(r => r.film)), res = C.filter(x => !bad.has(x.c.id)).slice(0, 5); if (!res.length) return json({ error: 'empty' }, 409);
      await db.batch([db.prepare('UPDATE rooms SET res=?,shown=?,pick=NULL WHERE id=?').bind(JSON.stringify(res), JSON.stringify([...old, ...res.map(x => x.c.id)].slice(-200)), code), db.prepare('UPDATE members SET vote=NULL WHERE room=?').bind(code)]);
      if (!room.res) for (const m of M) if (m.user !== id && m.data) await say(m.user, T => [T.roomPicked, T.look], { g: code });
      return state();
    }
    if (act === 'vote' && P) {
      const { film } = await body(), res = JSON.parse(room.res || '[]'); if (!res.some(x => x.c.id === film)) return json({ error: 'bad' }, 400);
      const v = JSON.parse(mine.vote || '[]'), n = v.includes(film) ? v.filter(x => x !== film) : [...v, film]; await db.prepare('UPDATE members SET vote=? WHERE room=? AND user=?').bind(JSON.stringify(n), code, id).run(); return state();
    }
    if (act === 'choose' && P) {
      const b = await body(), x = JSON.parse(room.res || '[]').find(x => x.c.id === b.film); if (!x) return json({ error: 'bad' }, 400);
      const due = Math.min(Math.max(Number(b.due) || 0, now() + HOUR), now() + 4 * DAY), W = M.filter(m => m.data), day = /^\d{4}-\d\d-\d\d$/.test(b.day) ? b.day : new Date().toISOString().slice(0, 10);
      if (room.pick && room.pick !== x.c.id) await db.batch(W.map(m => db.prepare(`DELETE FROM asks WHERE user=? AND film=? AND state='wait'`).bind(m.user, room.pick)));
      await db.batch([db.prepare('UPDATE rooms SET pick=? WHERE id=?').bind(x.c.id, code), ...W.map(m => { const { id: _, ...c } = x.c; return db.prepare(`INSERT INTO asks(user,film,title,day,due,state,payload) VALUES(?,?,?,?,?,'wait',?) ON CONFLICT(user,film) DO UPDATE SET day=excluded.day,due=excluded.due,state='wait',payload=excluded.payload`)
        .bind(m.user, x.c.id, x.c.t, day, due, JSON.stringify({ card: { ...c, with: W.filter(y => y.user !== m.user).map(y => y.name).join(', ').slice(0, 100), added: Date.now() } })); })]);
      if (room.pick !== x.c.id) for (const m of W) if (m.user !== id) await say(m.user, T => [T.roomChosen(esc(x.c.t)), T.look], { g: code });
      return state();
    }
    return json({ error: 'not found' }, 404);
  }

  /* ── Друзья: дружба появляется, только когда один дал ссылку, а второй согласился ── */
  if (path === 'friends' && req.method === 'GET') {
    const { results } = await db.prepare('SELECT f.code,u.name,f.at FROM friends f JOIN users u ON u.id=f.friend WHERE f.user=? ORDER BY f.at DESC').bind(id).all(); return json({ friends: results });
  }
  if (path === 'friends/invite' && P) {
    const old = await db.prepare('SELECT code FROM invites WHERE user=? AND at>? ORDER BY at DESC').bind(id, now() - 5 * DAY).first(); if (old) { await db.prepare('UPDATE invites SET at=? WHERE code=?').bind(now(), old.code).run(); return json(old); }
    const code = newCode(); await db.prepare('INSERT INTO invites(code,user,at) VALUES(?,?,?)').bind(code, id, now()).run(); return json({ code });
  }
  const iv = /^invite\/([a-z0-9]{8})(\/accept)?$/.exec(path);
  if (iv) {
    const x = await db.prepare('SELECT i.user,u.name FROM invites i JOIN users u ON u.id=i.user WHERE i.code=? AND i.at>?').bind(iv[1], now() - 7 * DAY).first(); if (!x) return json({ error: 'gone' }, 404);
    const have = await db.prepare('SELECT code FROM friends WHERE user=? AND friend=?').bind(id, x.user).first();
    if (!iv[2]) return json({ name: x.name, own: x.user === id, code: have && have.code });
    if (!P || x.user === id) return json({ error: 'bad' }, 400);
    if (have) return json(have);
    if ((await db.prepare('SELECT COUNT(*) n FROM friends WHERE user=?').bind(id).first()).n >= 100) return json({ error: 'limit' }, 429);
    const a = newCode(), b = newCode();
    await db.batch([[id, x.user, a], [x.user, id, b]].map(([p, q, c]) => db.prepare('INSERT INTO friends(user,friend,code,at) VALUES(?,?,?,?) ON CONFLICT(user,friend) DO NOTHING').bind(p, q, c, now())));
    await say(x.user, T => [T.friendNew(esc(nameOf(u))), T.match], { p: b }); await bump(db, 'friend', now());
    return json({ code: a });
  }
  const fr = /^friends\/([a-z0-9]{8})(?:\/(send))?$/.exec(path);
  if (fr) {
    const f = await db.prepare('SELECT f.friend id,u.name FROM friends f JOIN users u ON u.id=f.friend WHERE f.user=? AND f.code=?').bind(id, fr[1]).first(); if (!f) return json({ error: 'gone' }, 404);
    if (req.method === 'DELETE') { await db.prepare('DELETE FROM friends WHERE (user=? AND friend=?) OR (user=? AND friend=?)').bind(id, f.id, f.id, id).run(); await db.prepare('DELETE FROM invites WHERE user=?').bind(id).run(); return json({ ok: true }); }   // иначе по старой ссылке можно вернуться без согласия
    if (fr[2] === 'send' && P) {
      const c = clean((await body()).card); if (!c || !c.t) return json({ error: 'bad' }, 400);
      if (!await allow(db, 'send' + id, 20)) return json({ error: 'limit' }, 429);
      const r = await say(f.id, T => [T.advice(esc(nameOf(u)), esc(c.t) + (c.y ? ` (${c.y})` : '')), T.openFilm], { m: c.id }); return r.ok ? json({ ok: true }) : json({ error: 'telegram' }, 502);
    }
    const R = `CAST(json_extract(%.data,'$.rating') AS INTEGER)`, ra = R.replace('%', 'a'), rb = R.replace('%', 'b'), F = `'t',json_extract(@.data,'$.t'),'o',json_extract(@.data,'$.o'),'y',json_extract(@.data,'$.y'),'p',json_extract(@.data,'$.p'),'g',json(COALESCE(json_extract(@.data,'$.g'),'[]')),'l',json_extract(@.data,'$.l')`.replaceAll('@', 'b');
    const [both, rec, want, ga, gb, na, nb] = await db.batch([
      db.prepare(`SELECT a.film id,json_object(${F}) c,${ra} a,${rb} b FROM films a JOIN films b ON b.film=a.film AND b.user=? AND b.status='seen' WHERE a.user=? AND a.status='seen' LIMIT 1500`).bind(f.id, id),
      db.prepare(`SELECT b.film id,json_object(${F}) c,${rb} b,json_extract(b.data,'$.fav') fav,(SELECT status FROM films WHERE user=? AND film=b.film) mine FROM films b WHERE b.user=? AND b.status='seen' AND (${rb}>=8 OR json_extract(b.data,'$.fav')) AND NOT EXISTS(SELECT 1 FROM films a WHERE a.user=? AND a.film=b.film AND a.status IN ('seen','no')) ORDER BY COALESCE(${rb},8) DESC,b.updated DESC LIMIT 30`).bind(id, f.id, id),
      db.prepare(`SELECT b.film id,json_object(${F}) c FROM films a JOIN films b ON b.film=a.film AND b.user=? AND b.status='want' WHERE a.user=? AND a.status='want' LIMIT 40`).bind(f.id, id),
      ...[id, f.id].map(x => db.prepare(`SELECT j.value g,COUNT(*) n FROM films b,json_each(b.data,'$.g') j WHERE b.user=? AND b.status='seen' AND (${rb}>=7 OR ${rb} IS NULL) GROUP BY 1`).bind(x)),
      ...[id, f.id].map(x => db.prepare(`SELECT COUNT(*) n FROM films WHERE user=? AND status='seen'`).bind(x))]);
    const cards = r => r.results.map(({ c, ...x }) => ({ ...x, c: { id: x.id, ...JSON.parse(c) } }));
    return json({ name: f.name, both: cards(both), rec: cards(rec), want: cards(want), ga: ga.results, gb: gb.results, na: na.results[0].n, nb: nb.results[0].n });
  }
  return null;
}
