/* Картинка с итогами: обложки через наш адрес, вырезанные герои с плакатов и временная ссылка, чтобы отправить картинку в сторис */
import { TEXT, langOf } from './texts.js';
import { allow, newCode } from './social.js';
const DAY = 86400, now = () => Math.floor(Date.now() / 1000), KEEP = DAY;
export const ART = [
  `CREATE TABLE IF NOT EXISTS cuts(path TEXT PRIMARY KEY, img BLOB, at INTEGER) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS shares(code TEXT PRIMARY KEY, user INTEGER, lang TEXT, img BLOB, at INTEGER)`
];
const IMG = /^\/img\/(w185|w342|w500|w780|w1280)(\/[\w-]{5,60}\.(?:jpg|png))$/, SITE = 'https://image.tmdb.org/t/p/';
/* Телефон не даёт сохранить рисунок с чужими картинками без особого разрешения в заголовке. Поэтому отдаём их сами */
export async function poster(path) {
  const m = IMG.exec(path); if (!m) return new Response('no', { status: 404 });
  const r = await fetch(SITE + m[1] + m[2], { cf: { cacheEverything: true, cacheTtl: 30 * DAY } });
  if (!r.ok) return new Response('no', { status: 502, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
  return new Response(r.body, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'public, max-age=2592000', 'Access-Control-Allow-Origin': '*' } });
}
/* Герой с плаката без надписей. Вырезает Cloudflare Images, бесплатно 5000 картинок в месяц, поэтому готовое храним, а новое ограничиваем */
const PER_USER = 24, PER_DAY = 150, bytes = x => x instanceof ArrayBuffer ? new Uint8Array(x) : Uint8Array.from(x);
export async function hero(env, user, film, n) {
  const no = (why, status = 404) => new Response(JSON.stringify({ error: why }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  const r = await fetch(`https://api.themoviedb.org/3/${film < 0 ? 'tv' : 'movie'}/${Math.abs(film)}/images?include_image_language=null`, { headers: { Authorization: `Bearer ${env.TMDB_TOKEN}`, Accept: 'application/json' }, cf: { cacheEverything: true, cacheTtl: 7 * DAY } });
  if (!r.ok) return no('tmdb', 502);
  const j = await r.json(), by = L => (L || []).filter(x => !x.iso_639_1 && IMG.test('/img/w780' + x.file_path)).sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0) || (b.vote_average || 0) - (a.vote_average || 0));
  const L = [...by(j.posters).slice(0, 2), ...by(j.backdrops).slice(0, 1)], x = L[n]; if (!x) return no('none');
  const out = b => new Response(b, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=604800' } });
  const old = await env.DB.prepare('SELECT img FROM cuts WHERE path=?').bind(x.file_path).first(); if (old) return old.img ? out(bytes(old.img)) : no('bad');
  if (!env.IMAGES || !await allow(env.DB, 'cut' + user, PER_USER) || !await allow(env.DB, 'cut-all', PER_DAY)) return no('limit', 429);
  const src = await fetch(SITE + 'w780' + x.file_path); if (!src.ok) return no('tmdb', 502);
  try {
    const b = await (await env.IMAGES.input(src.body).transform({ width: 640, segment: 'foreground' }).output({ format: 'image/webp', quality: 82 })).response().arrayBuffer();
    if (b.byteLength > 9e5) return no('size');
    await env.DB.prepare('INSERT INTO cuts(path,img,at) VALUES(?,?,?) ON CONFLICT(path) DO NOTHING').bind(x.file_path, new Uint8Array(b), now()).run();
    return out(b);
  } catch (e) { console.error('герой', String(e && e.message).slice(0, 160)); return no('cut', 502); }
}
/* Ссылка на готовую картинку: длинный случайный код, живёт сутки */
export async function putShare(env, req, user, lang) {
  if (!await allow(env.DB, 'share' + user, 30)) return { error: 'limit' };
  const b = await req.arrayBuffer(), h = new Uint8Array(b.slice(0, 3)); if (b.byteLength > 1.8e6 || h[0] !== 0xff || h[1] !== 0xd8) return { error: 'bad' };
  const code = newCode() + newCode(); await env.DB.prepare('INSERT INTO shares(code,user,lang,img,at) VALUES(?,?,?,?,?)').bind(code, user, langOf(lang), new Uint8Array(b), now()).run(); return { code };
}
export const sweepShares = db => db.prepare('DELETE FROM shares WHERE at<?').bind(now() - KEEP).run();
export async function shared(env, url) {
  const m = /^\/share\/([a-z0-9]{16})(\.jpg)?$/.exec(url.pathname), r = m && await env.DB.prepare('SELECT * FROM shares WHERE code=? AND at>?').bind(m[1], now() - KEEP).first(), H = { 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, max-age=3600' };
  if (!r) return new Response('404', { status: 404 });
  if (m[2]) return new Response(bytes(r.img), { headers: { ...H, 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*', ...(url.searchParams.has('dl') ? { 'Content-Disposition': 'attachment; filename="watchmood.jpg"' } : {}) } });
  const T = TEXT[r.lang];
  return new Response(`<!DOCTYPE html><html lang="${r.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>WatchMood</title><style>body{margin:0;background:#0b0b0c;color:#fff;font:17px/1.45 system-ui,sans-serif;text-align:center;padding:16px}img{display:block;width:min(100%,46vh);margin:0 auto 16px;border-radius:18px}button,a{display:block;box-sizing:border-box;width:min(100%,420px);margin:0 auto 10px;padding:15px;border:0;border-radius:15px;font:600 17px system-ui,sans-serif;color:#fff;background:#e50914;text-decoration:none}a{background:#26262b}p{color:#b9b6bf;max-width:420px;margin:8px auto}</style></head><body><img src="/share/${m[1]}.jpg" alt="WatchMood"><button id="s" hidden>${T.shShare}</button><a href="/share/${m[1]}.jpg?dl=1" download="watchmood.jpg">${T.shSave}</a><p id="h">${T.shHint}</p><script>
fetch('/share/${m[1]}.jpg').then(r=>r.blob()).then(b=>{const f=new File([b],'watchmood.jpg',{type:'image/jpeg'}),s=document.getElementById('s');if(navigator.canShare&&navigator.canShare({files:[f]})){s.hidden=false;s.onclick=()=>navigator.share({files:[f]}).catch(()=>{})}else document.getElementById('h').textContent=${JSON.stringify(T.shNo)}});
</script></body></html>`, { headers: { ...H, 'Content-Type': 'text/html; charset=utf-8' } });
}
/* Проверка глазами: /setup?hero=1. Фильмы постоянные, результат хранится, поэтому запас страницей не потратить */
const SHOW = [522627, 10191, 157336];
export async function heroDemo(env) {
  const L = []; for (const f of SHOW) for (const n of [0, 1]) { const r = await hero(env, 0, f, n), t = r.ok ? `${(await r.arrayBuffer()).byteLength} байт` : await r.text(); if (!r.ok) { L.push(`Герой ${f}/${n}: ${r.status} ${await r.text()}`); continue; }
    /* Силуэт знаками: # фигура, точка пустота */
    const b = await r.arrayBuffer(), W = 48, x = new Uint8Array(await (await env.IMAGES.input(new Response(b).body).transform({ width: W }).output({ format: 'rgba' })).response().arrayBuffer()), H = x.length / 4 / W | 0; L.push('', `Герой ${f}/${n}: ${b.byteLength} байт`);
    for (let y = 0; y < H; y += 2) L.push(Array.from({ length: W }, (_, i) => { const a = x[(y * W + i) * 4 + 3]; return a > 170 ? '#' : a > 60 ? '+' : '.'; }).join(''));
  }
  const i = await (await fetch('https://api.themoviedb.org/3/movie/10191', { headers: { Authorization: `Bearer ${env.TMDB_TOKEN}` } })).json(), q = await poster('/img/w342' + i.poster_path); L.push('', `Обложка через сервер: ${q.status} ${q.headers.get('Content-Type')} ${(await q.arrayBuffer()).byteLength} байт`);
  return L;
}
