/* Напоминания о новинках: новые сезоны и серии, премьеры и выход онлайн того, что человек ждёт.
   Проверяем понемногу каждые 10 минут, чтобы уложиться в бесплатный предел запросов; человеку приходит не больше одного сообщения в день */
import { TEXT, langOf } from './texts.js';
import { appUrl } from './social.js';
const DAY = 86400, HOUR = 3600, now = () => Math.floor(Date.now() / 1000), iso = t => new Date(t * 1000).toISOString().slice(0, 10);
export const NEWS = [
  `CREATE TABLE IF NOT EXISTS rel(film INTEGER PRIMARY KEY, next INTEGER, info TEXT)`,
  `CREATE TABLE IF NOT EXISTS notices(user INTEGER, film INTEGER, k TEXT, t TEXT, at INTEGER, sent INTEGER, PRIMARY KEY(user, film, k)) WITHOUT ROWID`
];
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
/* Что известно о фильме или сериале сейчас и когда спросить снова */
export function facts(m, tv, t) {
  const day = iso(t);
  if (tv) { const L = m.last_episode_to_air || {}, end = ['Ended', 'Canceled'].includes(m.status); return { info: { s: L.season_number || 0, e: L.episode_number || 0 }, next: t + (end ? 30 * DAY : 20 * HOUR) }; }
  const R = ((m.release_dates || {}).results || []).flatMap(r => r.release_dates || []).filter(r => [4, 5, 6].includes(r.type) && r.release_date).map(r => r.release_date.slice(0, 10)).sort();
  /* Показ на фестивале ещё не прокат: если даты проката известны, смотрим на них */
  const K = ((m.release_dates || {}).results || []).flatMap(r => r.release_dates || []).filter(r => [2, 3].includes(r.type) && r.release_date).map(r => r.release_date.slice(0, 10)).sort()[0] || (R.length ? '' : m.release_date);
  const c = !!K && K <= day, d = !!R[0] && R[0] <= day; return { info: { c, d }, next: t + (d ? 3650 * DAY : 20 * HOUR) };
}
/* Что изменилось с прошлой проверки. Первая проверка только запоминает */
export function changes(old, x, tv) {
  if (!old) return [];
  if (tv) return x.s > old.s && x.s > 1 ? ['s' + x.s] : old.s === 0 && x.s === 1 ? ['s1'] : x.s === old.s && x.e > old.e ? [`e${x.s}.${x.e}`] : [];
  return x.d && !old.d ? ['d'] : x.c && !old.c ? ['c'] : [];
}
const want = (k, col) => `COALESCE(json_extract(u.profile,'$.rem.${k}'),1)=1`;
export async function checkNews(env, budget) {
  const db = env.DB, t = now(), y = new Date().getUTCFullYear() - 1, X = `json_extract(f.data,'$.%')`;
  const { results } = await db.prepare(`SELECT f.film,r.info,r.next FROM films f LEFT JOIN rel r ON r.film=f.film WHERE (r.next IS NULL OR r.next<=?) AND ((f.film<0 AND (f.status='want' OR (f.status='seen' AND COALESCE(${X.replace('%', 'st')},'')<>'drop'))) OR (f.film>0 AND f.status='want' AND COALESCE(${X.replace('%', 'y')},9999)>=?)) GROUP BY f.film ORDER BY COALESCE(r.next,0) LIMIT ?`).bind(t, y, budget).all();
  const Q = [];
  await Promise.all(results.map(async r => {
    const tv = r.film < 0, a = await fetch(`https://api.themoviedb.org/3/${tv ? 'tv' : 'movie'}/${Math.abs(r.film)}?language=ru-RU${tv ? '' : '&append_to_response=release_dates'}`, { headers: { Authorization: `Bearer ${env.TMDB_TOKEN}`, Accept: 'application/json' } }).catch(() => null);
    if (!a || !a.ok) { if (a && a.status === 404) Q.push(db.prepare('INSERT INTO rel(film,next,info) VALUES(?,?,NULL) ON CONFLICT(film) DO UPDATE SET next=excluded.next').bind(r.film, t + 60 * DAY)); return; }
    const x = facts(await a.json(), tv, t); Q.push(db.prepare('INSERT INTO rel(film,next,info) VALUES(?,?,?) ON CONFLICT(film) DO UPDATE SET next=excluded.next,info=excluded.info').bind(r.film, x.next, JSON.stringify(x.info)));
    /* За чем давно никто не следил, то проверяем как впервые: иначе старый выход сойдёт за новость */
    for (const k of changes(r.info && r.next > t - 7 * DAY && JSON.parse(r.info), x.info, tv)) {
      /* О каждой серии пишем только тем, кто посмотрел всё, что вышло раньше */
      const who = !tv ? `f.status='want' AND ${want('f')}` : k[0] === 'e' ? `f.status='seen' AND json_extract(f.data,'$.st')='now' AND json_extract(f.data,'$.en') IS NOT NULL AND json_extract(f.data,'$.nx') IS NULL AND NOT EXISTS(SELECT 1 FROM notices p WHERE p.user=f.user AND p.film=f.film AND p.at*1000>COALESCE(json_extract(f.data,'$.lw'),0)) AND ${want('e')}` : `f.status IN ('seen','want') AND COALESCE(json_extract(f.data,'$.st'),'')<>'drop' AND ${want('s')}`;
      Q.push(db.prepare(`INSERT INTO notices(user,film,k,t,at) SELECT f.user,f.film,?,json_extract(f.data,'$.t'),? FROM films f JOIN users u ON u.id=f.user WHERE f.film=? AND ${who} ON CONFLICT(user,film,k) DO NOTHING`).bind(k, t, r.film));
    }
  }));
  if (Q.length) await db.batch(Q);
  return results.length;
}
export const line = (T, n) => n.k[0] === 's' ? T.newSeason(esc(n.t), n.k.slice(1)) : n.k[0] === 'e' ? T.newEp(esc(n.t), ...n.k.slice(1).split('.')) : n.k === 'c' ? T.inCinema(esc(n.t)) : T.online(esc(n.t));
export async function sendNews(env, budget, tg) {
  const db = env.DB, t = now(), h = new Date().getUTCHours();
  if (!env.ANYTIME && (h < 5 || h >= 16)) return 0;   // с 10 утра до 9 вечера по Ташкенту
  /* Пока сообщение ждало утра, человек мог посмотреть фильм или убрать его из списка */
  await db.prepare(`DELETE FROM notices WHERE sent IS NULL AND NOT EXISTS(SELECT 1 FROM films f WHERE f.user=notices.user AND f.film=notices.film AND (f.status='want' OR f.film<0 AND f.status='seen' AND COALESCE(json_extract(f.data,'$.st'),'')<>'drop'))`).run();
  const { results } = await db.prepare(`SELECT DISTINCT n.user,u.lang FROM notices n JOIN users u ON u.id=n.user WHERE n.sent IS NULL AND NOT EXISTS(SELECT 1 FROM notices p WHERE p.user=n.user AND p.sent>?) LIMIT ?`).bind(t - 20 * HOUR, budget).all();
  for (const u of results) {
    const T = TEXT[langOf(u.lang)], { results: L } = await db.prepare('SELECT * FROM notices WHERE user=? AND sent IS NULL ORDER BY at LIMIT 10').bind(u.user).all(); if (!L.length) continue;
    const r = await tg(env, 'sendMessage', { chat_id: u.user, parse_mode: 'HTML', text: `<b>${T.newsHead}</b>\n\n${L.map(n => '• ' + line(T, n)).join('\n')}`, reply_markup: { inline_keyboard: [...L.slice(0, 5).map(n => [{ text: String(n.t || '').slice(0, 50) || T.openFilm, web_app: { url: appUrl(env, { m: n.film }) } }]), [{ text: T.newsAll, web_app: { url: appUrl(env, { n: 1 }) } }]] } });
    if (r.ok || [400, 403].includes(r.error_code)) await db.batch(L.map(n => db.prepare('UPDATE notices SET sent=? WHERE user=? AND film=? AND k=?').bind(t, n.user, n.film, n.k))); else break;   // сбой Telegram: попробуем через 10 минут
  }
  await db.prepare('DELETE FROM notices WHERE at<?').bind(t - 45 * DAY).run();
  return results.length;
}
export const recent = async (db, id) => (await db.prepare(`SELECT film,k,t,at FROM notices WHERE user=? AND at>? ORDER BY at DESC LIMIT 30`).bind(id, now() - 30 * DAY).all()).results;
