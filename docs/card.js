/* Картинка с итогами 1080×1920, размер сторис. Важное держим между 170 и 1500: сверху и снизу сторис закрывают кнопки.
   Отзывов и комментариев на ней нет */
(function () {
'use strict';
const { tr, pl, dec, decade } = window.WMI18n, W = 1080, H = 1920, M = 64, API = (window.WM_API || '').replace(/\/$/, '');
const F = (w, z) => `${w} ${z}px Oswald,system-ui,sans-serif`, up = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const get = (src, cors) => new Promise(ok => { if (!src) return ok(null); const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; const t = setTimeout(() => ok(null), 9000), end = v => { clearTimeout(t); ok(v); }; i.onload = () => end(i); i.onerror = () => end(null); i.src = src; });
/* Обложка: сначала через свой сервер, запасной путь напрямую. Метка в адресе не даёт взять из памяти телефона копию без разрешения */
const load = async (p, size) => p ? await get(`${API}/img/${size}${p}`, true) || get(`https://image.tmdb.org/t/p/${size}${p}?cors`, true) : null;
/* Лучшее для картинки: оценка, любимые, потом свежее */
const best = L => [...L].filter(f => f.p && f.st !== 'drop').sort((a, b) => Math.max(b.rating || 0, b.fav ? 8.5 : 0) - Math.max(a.rating || 0, a.fav ? 8.5 : 0) || (b.rating || 0) - (a.rating || 0) || !!b.fav - !!a.fav || (b.added || 0) - (a.added || 0));
/* Факты по дневнику: берём шесть первых, для которых хватает данных */
function facts(L, s, G) {
  const g = s.genres.filter(([k]) => G[k])[0], films = L.filter(f => f.id > 0), old = L.filter(f => f.y).sort((a, b) => a.y - b.y)[0], long = films.filter(f => f.m).sort((a, b) => b.m - a.m)[0], mx = Math.max(...s.months), dated = L.filter(f => f.date).length, ten = L.filter(f => f.rating === 10).length, dc = [...s.dec].sort((a, b) => b[1] - a[1])[0];
  return [g && [tr('Любимый жанр'), `${up(G[g[0]])}, ${Math.round(100 * g[1] / s.n)}%`], s.dir[0] && [tr('Чаще всего режиссёр'), `${s.dir[0][0]} (${s.dir[0][1]})`], s.act[0] && [tr('Чаще всего на экране'), `${s.act[0][0]} (${s.act[0][1]})`],
    s.n > 2 && dc && [tr('Любимая эпоха'), up(decade(dc[0]))], s.n > 2 && long && [`${tr('Самый длинный фильм')}, ${long.m} ${tr('мин')}`, long.t], s.n > 2 && old && [`${tr('Самое старое кино')}, ${old.y}`, old.t],
    dated > 4 && [tr('Самый киношный месяц'), `${window.WMExport.month(`2000-${String(s.months.indexOf(mx) + 1).padStart(2, '0')}-01`).replace(/ 2000$/, '')} (${mx})`], ten && [tr('Оценка 10 из 10'), pl(ten, 'раз', 'раза', 'раз')], s.rated > 4 && [tr('Ты как критик'), s.avg >= 8 ? tr('Щедрый') : s.avg <= 6 ? tr('Строгий') : tr('Справедливый')]].filter(Boolean).slice(0, 6);
}
/* Вырезанный герой. На плакате фигур бывает несколько, и они висят в разных местах. Берём самую крупную цельную:
   на сетке 96 клеток стираем тонкие перемычки, находим куски, лучший возвращаем к полному размеру. score говорит, насколько он годится */
function figure(im) {
  const w = Math.min(640, im.width), h = Math.round(im.height * w / im.width), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0, w, h);
  const D = c.getImageData(0, 0, w, h), d = D.data, q = Math.max(1, w / 96), GW = Math.ceil(w / q), GH = Math.ceil(h / q), m = new Uint8Array(GW * GH), lab = new Int32Array(GW * GH);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) m[y * GW + x] = d[(Math.min(h - 1, (y + .5) * q | 0) * w + Math.min(w - 1, (x + .5) * q | 0)) * 4 + 3] > 120 ? 1 : 0;
  const near = (i, f) => { const x = i % GW, y = i / GW | 0; return (!x || f(i - 1)) && (x === GW - 1 || f(i + 1)) && (!y || f(i - GW)) && (y === GH - 1 || f(i + GW)); }, core = m.map((v, i) => v && near(i, k => m[k]) ? 1 : 0);
  const size = [0]; for (let s0 = 0; s0 < core.length; s0++) if (core[s0] && !lab[s0]) { const id = size.length, st = [s0]; lab[s0] = id; let n = 0; while (st.length) { const i = st.pop(); n++; near(i, k => { if (core[k] && !lab[k]) { lab[k] = id; st.push(k); } return true; }); } size.push(n); }
  if (size.length < 2) return null; const id = size.indexOf(Math.max(...size.slice(1)), 1), total = size.reduce((a, b) => a + b, 0);
  let mine = new Set(); lab.forEach((v, i) => v === id && mine.add(i)); for (let t = 0; t < 2; t++) for (const i of [...mine]) near(i, k => { if (m[k] && (!lab[k] || lab[k] === id)) mine.add(k); return true; });
  let x0 = GW, x1 = 0, y0 = GH, y1 = 0, top = 0, l = 0, r = 0; for (const i of mine) { const x = i % GW, y = i / GW | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (!y) top++; if (!x) l++; if (x === GW - 1) r++; }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, fill = mine.size / (bw * bh), cl = l > bh * .2, cr = r > bh * .2; if (mine.size < GW * GH * .03 || bh < 16 || fill > .93 || cl && cr) return null;
  for (const i of [...mine]) near(i, k => { if (!lab[k] && !m[k]) mine.add(k); return true; });   // полупрозрачная кромка, чтобы край был гладким
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!mine.has((y / q | 0) * GW + (x / q | 0))) d[(y * w + x) * 4 + 3] = 0; c.putImageData(D, 0, 0);
  const X = Math.max(0, (x0 - 1) * q | 0), Y = Math.max(0, (y0 - 1) * q | 0), ow = Math.min(w - X, Math.ceil((bw + 2) * q)), oh = Math.min(h - Y, Math.ceil((bh + 1) * q)), o = document.createElement('canvas'); o.width = ow; o.height = oh; o.getContext('2d').drawImage(cv, X, Y, ow, oh, 0, 0, ow, oh);
  /* Макушка обрезана краем плаката, фигура лежит или от неё остался кусок: такое берём, только если лучше нет */
  return { im: o, side: cl ? 'l' : cr ? 'r' : '', score: Math.min(1, fill * 1.5) * (top > bw * .12 ? .3 : 1) * (cl || cr ? .6 : 1) * Math.min(1, bh / bw / .9) * Math.sqrt(size[id] / total) };
}
/* o = {word, year, G, bot, back(f) кадр фильма, hero(f, n) вырезанный герой} */
async function draw(L, s, o) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'); c.textBaseline = 'top';
  const B = best(L), top = B.slice(0, 9), stars = [...B.filter(f => (f.rating || 0) >= 8 || f.fav), ...B].filter((f, i, A) => A.indexOf(f) === i).slice(0, 6);
  await Promise.all(['Aa', 'Яя'].map(t => document.fonts.load(F(600, 40), t).catch(() => {})));
  const heroes = (async () => { const R = []; for (let i = 0; i < stars.length && R.length < 3; i += 3) R.push(...(await Promise.all(stars.slice(i, i + 3).map(async f => { let top = null; for (const n of [0, 1, 2, 3, 4]) { const im = await o.hero(f, n).catch(() => null); if (im === false) break; const x = im && figure(im); if (x && (!top || x.score > top.score)) top = x; if (top && top.score > .55) break; } return top && top.score > .2 ? top : null; }))).filter(Boolean)); return R.slice(0, 3); })();
  const [P, bg, low, Z] = await Promise.all([Promise.all(top.map((f, i) => load(f.p, i ? 'w342' : 'w500'))), o.back(stars[0]).then(p => load(p, 'w1280')).catch(() => null), o.back(stars[1] || stars[0]).then(p => load(p, 'w1280')).catch(() => null), Promise.race([heroes, new Promise(r => setTimeout(r, 25000, []))])]);
  const cover = (im, x, y, w, h, fy = .3) => { const k = Math.max(w / im.width, h / im.height), sw = w / k, sh = h / k; c.drawImage(im, (im.width - sw) / 2, (im.height - sh) * fy, sw, sh, x, y, w, h); };
  const shade = (y0, y1, S) => { const g = c.createLinearGradient(0, y0, 0, y1); S.forEach(([p, a]) => g.addColorStop(p, `rgba(11,11,12,${a})`)); c.fillStyle = g; c.fillRect(0, y0, W, y1 - y0); };
  c.fillStyle = '#0b0b0c'; c.fillRect(0, 0, W, H);
  if (bg) { cover(bg, 0, 0, W, 900); shade(0, 901, [[0, .5], [.12, .74], [.6, .84], [.85, .95], [1, 1]]); }
  const deep = low || bg; if (deep) { cover(deep, 0, 1270, W, 650); shade(1269, H, Z.length ? [[0, 1], [.35, .6], [1, .35]] : [[0, 1], [.4, .3], [1, .25]]); }
  /* Герои стоят внизу, как наклейки: светлый контур отделяет их от фона */
  const days = s.hours >= 48 ? pl(Math.round(s.hours / 24), 'сутки', 'суток', 'суток') : '', Y = days ? 590 : 550, fy = Y + 500, K = facts(L, s, o.G), room = Math.min(720, H - 12 - fy - Math.ceil(K.length / 2) * 112);   // герои не закрывают факты
  const at = {}, flip = im => { const v = document.createElement('canvas'); v.width = im.width; v.height = im.height; const q = v.getContext('2d'); q.translate(im.width, 0); q.scale(-1, 1); q.drawImage(im, 0, 0); return v; };
  for (const z of Z.filter(z => z.side)) { const o2 = z.side === 'l' ? 'r' : 'l'; if (!at[z.side]) at[z.side] = z; else if (!at[o2]) at[o2] = { im: flip(z.im), side: o2 }; }
  for (const z of Z.filter(z => !z.side)) { const s2 = (Z.length === 1 || at.l && at.r ? ['c'] : ['l', 'r', 'c']).find(k => !at[k]); if (s2) at[s2] = z; }
  const put = ({ im, side }, cx, hh, ww) => { const k = Math.min(hh / im.height, ww / im.width), w = im.width * k, h = im.height * k, x = side === 'l' ? 0 : side === 'r' ? W - w : Math.max(-w * .12, Math.min(W - w * .88, cx * W - w / 2)), y = H - h; c.save(); c.shadowColor = '#fff'; c.shadowBlur = 0; for (let i = 0; i < 12; i++) { c.shadowOffsetX = 5 * Math.cos(i * Math.PI / 6); c.shadowOffsetY = 5 * Math.sin(i * Math.PI / 6); c.drawImage(im, x, y, w, h); } c.shadowColor = 'transparent'; c.drawImage(im, x, y, w, h); c.restore(); };
  const cnt = Object.keys(at).length, ww = cnt > 2 ? 440 : cnt > 1 ? 560 : 900; for (const [k, cx, h] of [['c', .5, 1], ['l', cnt > 2 ? .2 : .26, cnt > 2 ? .87 : 1], ['r', cnt > 2 ? .81 : .75, cnt > 2 ? .87 : .94]]) if (at[k]) put(at[k], cx, room * h, ww);
  const fit = (t, w, z, x, y, wt = 600) => { t = String(t); do c.font = F(wt, z); while (c.measureText(t).width > w && (z -= 1) > 22); while (c.measureText(t).width > w && t.length > 4) t = t.slice(0, -2).trimEnd() + '…'; c.fillText(t, x, y); };
  c.font = F(600, 40); c.fillStyle = '#fff'; c.fillText('WATCH', M, 150); const lw = c.measureText('WATCH').width; c.fillStyle = '#ff3b45'; c.fillText('MOOD', M + lw, 150);
  c.textAlign = 'right'; c.fillStyle = '#ffffffa6'; c.font = F(400, 22); c.fillText(tr('Кадры и постеры: TMDB'), W - M, 122); c.textAlign = 'left';
  c.textAlign = 'right'; c.fillStyle = '#ffffffd9'; fit(o.bot, 520, 32, W - M, 156, 500); c.textAlign = 'left';
  c.fillStyle = '#fff'; fit(tr('Мои киноитоги') + (o.year ? ' ' + o.year : ''), W - 2 * M, 104, M, 212);
  /* Числа */
  const N = [[s.n, o.word], [s.hours, tr('часов у экрана')], s.avg && [dec(s.avg.toFixed(1)), tr('средняя оценка')], s.fav && [s.fav, tr('любимых')]].filter(Boolean), nw = (W - 2 * M) / N.length;
  N.forEach(([v, t], i) => { const x = M + i * nw; c.fillStyle = '#fff'; fit(v, nw - 24, 92, x, 362); c.fillStyle = '#d6d3da'; fit(t, nw - 24, 30, x, 474, 400); });
  if (days) { c.fillStyle = '#ffc94d'; fit(`${tr('Это')} ${days} ${tr('кино без перерыва')}`, W - 2 * M, 32, M, 522, 500); }
  /* Постеры: первый большой, остальные рядом */
  const pic = (i, x, y, w, h) => { const f = top[i], im = P[i], r = Math.round(w * .07); c.save(); c.beginPath(); c.roundRect(x, y, w, h, r); c.clip(); if (im) cover(im, x, y, w, h, .5); else { c.fillStyle = '#2b2b30'; c.fillRect(x, y, w, h); c.fillStyle = '#fff'; const z = Math.max(20, w * .1); c.font = F(500, z); let l = '', yy = y + 14; for (const wd of (f.t + ' ').split(' ')) { if (c.measureText(l + wd).width > w - 24 && l) { c.fillText(l, x + 12, yy); yy += z * 1.25; l = ''; } l += wd + ' '; if (yy > y + h - 60) break; } c.fillText(l, x + 12, yy); }
    if (f.rating) { const z = Math.round(Math.max(26, w * .13)); c.font = F(600, z); const bw = c.measureText(String(f.rating)).width + z * .8, bh = z * 1.4; c.fillStyle = '#0b0b0ce0'; c.beginPath(); c.roundRect(x + w - bw - 8, y + 8, bw, bh, 10); c.fill(); c.fillStyle = '#ffc94d'; c.fillText(String(f.rating), x + w - bw - 8 + z * .4, y + 8 + z * .12); } c.restore(); };
  const A = W - 2 * M, g = 14, n = top.length;
  if (n && n < 4) { const w = Math.min(308, (A - g * (n - 1)) / n), h = w * 1.5; top.forEach((_, i) => pic(i, M + i * (w + g), Y, w, h)); }
  else if (n) { const bw = 308, bh = 462, R = n - 1, cols = R > 6 ? 4 : R > 4 ? 3 : 2, w = (A - bw - g * cols) / cols, h = Math.min((bh - g) / 2, w * 1.5); pic(0, M, Y, bw, bh); for (let i = 0; i < R && i < cols * 2; i++) pic(i + 1, M + bw + g + i % cols * (w + g), Y + (i / cols | 0) * (h + g), w, h); }
  /* Факты в две колонки */
  const two = (v, w, x, y) => { c.font = F(600, 44); if (c.measureText(v).width <= w * 1.25) return fit(v, w, 44, x, y); const W2 = v.split(' '); let a = ''; c.font = F(600, 30); while (W2.length > 1 && c.measureText(a + W2[0]).width <= w) a += W2.shift() + ' '; if (!a) return fit(v, w, 44, x, y); fit(a.trim(), w, 30, x, y); fit(W2.join(' '), w, 30, x, y + 36); };
  const fw = (A - 30) / 2; K.forEach(([t, v], i) => { const x = M + i % 2 * (fw + 30), y = fy + (i >> 1) * 112; c.fillStyle = '#ff3b45'; c.fillRect(x, y + 6, 5, 78); c.fillStyle = '#c3bfc8'; fit(t, fw - 24, 28, x + 22, y, 400); c.fillStyle = '#fff'; two(v, fw - 24, x + 22, y + 34); });
  const blob = q => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(Error('card')), 'image/jpeg', q));
  let b = await blob(.9); for (const q of [.8, .65]) if (b.size > 1.7e6) b = await blob(q);
  return b;
}
window.WMCard = { draw, load, facts, figure, best };
})();
