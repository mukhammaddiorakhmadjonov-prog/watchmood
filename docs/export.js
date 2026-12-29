/* Экспорт дневника: текст для Telegram, CSV и PDF. Отзывы и комментарии добавляются только по отдельному согласию */
(function () {
'use strict';
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const pl = (n, a, b, c) => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c);
const MON = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const month = d => d ? MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4) : 'Когда-то';
const order = L => [...L].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.added || 0) - (a.added || 0));
const cut = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
/* o = {rating, review, note, top, head, link} */
function head(L, o) {
  const r = L.filter(f => f.rating), avg = r.length ? (r.reduce((s, f) => s + f.rating, 0) / r.length).toFixed(1).replace('.', ',') : '';
  return pl(L.length, 'фильм', 'фильма', 'фильмов') + (o.rating && avg ? ', средняя оценка ' + avg : '');
}
const pickTop = (L, n) => [...L].sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.fav ? 1 : 0) - (a.fav ? 1 : 0)).slice(0, n);
function text(all, o) {
  const L = o.top ? pickTop(all, 20) : order(all), out = [`🎬 <b>${esc(o.head)}</b>\n${o.top ? 'Лучшие ' + L.length + ' из: ' : ''}${head(all, o)}`];
  let m = null;
  for (const f of L) {
    let s = '';
    if (!o.top && month(f.date) !== m) { m = month(f.date); s += `\n<b>${m}</b>\n`; } else if (o.top && m === null) { m = ''; s += '\n'; }
    s += `• ${esc(f.t)}${f.y ? ` (${f.y})` : ''}${o.rating && f.rating ? `, ${f.rating}/10` : ''}`;
    if (o.review && f.review) s += `\n<i>«${esc(cut(f.review, 700))}»</i>`;
    if (o.note && f.note) s += `\n${esc(cut(f.note, 500))}`;
    out.push(s);
  }
  const tail = `\nПодбери фильм под своё настроение: ${o.link}`, parts = [];
  let cur = '';
  for (const s of [...out, tail]) { if (cur && cur.length + s.length > 3900) { parts.push(cur); cur = s.trimStart(); } else cur += (cur ? '\n' : '') + s; }
  parts.push(cur);
  return parts;
}
function csv(all, o) {
  const q = v => { v = String(v ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const cols = [['tmdbID', f => f.id], ['Title', f => f.o || f.t], ['TitleRu', f => f.t], ['Year', f => f.y], ['WatchedDate', f => f.date], ['Rewatch', f => f.re ? 'true' : '']];
  if (o.rating) cols.push(['Rating10', f => f.rating]);
  if (o.review) cols.push(['Review', f => f.review]);
  if (o.note) cols.push(['Comment', f => f.note], ['With', f => f.with]);
  return '\ufeff' + [cols.map(c => c[0]).join(','), ...order(all).map(f => cols.map(c => q(c[1](f))).join(','))].join('\r\n');
}
/* PDF: страницы рисуются на холсте и складываются в файл как картинки, поэтому кириллица видна везде */
const load = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.crossOrigin = 'anonymous'; const t = setTimeout(() => ok(null), 8000); i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); ok(null); }; i.src = src; });
function wrap(c, s, w, max) {
  const out = [];
  for (const line of String(s).split('\n')) { let cur = ''; for (const word of line.split(/\s+/)) { const n = cur ? cur + ' ' + word : word; if (c.measureText(n).width > w && cur) { out.push(cur); cur = word; } else cur = n; } out.push(cur); }
  if (out.length > max) { out.length = max; out[max - 1] += '…'; }
  return out.map(x => { while (c.measureText(x).width > w) x = x.slice(0, -2) + '…'; return x; });
}
async function pdf(all, o, onStep) {
  const L = order(all), W = 1000, H = 1414, M = 70, pages = [];
  let cv, c, y;
  const blob = () => new Promise(r => cv.toBlob(async b => r(new Uint8Array(await b.arrayBuffer())), 'image/jpeg', .84));
  const page = async () => { if (cv) pages.push(await blob()); cv = document.createElement('canvas'); cv.width = W; cv.height = H; c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.textBaseline = 'top'; y = M;
    c.fillStyle = '#8a8a90'; c.font = '20px system-ui,sans-serif'; c.fillText(o.link, M, H - 48); };
  await page();
  c.fillStyle = '#e50914'; c.fillRect(0, 0, W, 16); c.fillStyle = '#111'; c.font = '600 50px Oswald,system-ui,sans-serif'; c.fillText(o.head, M, y); y += 74;
  c.fillStyle = '#55555c'; c.font = '26px system-ui,sans-serif'; c.fillText(head(all, o), M, y); y += 62;
  let m = null;
  for (let i = 0; i < L.length; i += 8) {
    const part = L.slice(i, i + 8), im = await Promise.all(part.map(f => load(f.p && 'https://image.tmdb.org/t/p/w185' + f.p)));
    for (let k = 0; k < part.length; k++) {
      const f = part[k], tx = M + 110, tw = W - tx - M - 90, lines = [];
      const add = (font, color, s, max, lh) => { c.font = font; wrap(c, s, tw, max).forEach(t => lines.push([font, color, t, lh])); };
      add('600 28px system-ui,sans-serif', '#111', f.t, 2, 36);
      add('22px system-ui,sans-serif', '#66666d', [f.o !== f.t && f.o, f.y].filter(Boolean).join(', '), 1, 30);
      if (o.review && f.review) add('italic 23px system-ui,sans-serif', '#222', '«' + f.review + '»', 14, 32);
      if (o.note && f.note) add('22px system-ui,sans-serif', '#55555c', f.note, 8, 30);
      const h = Math.max(126, lines.reduce((s, l) => s + l[3], 0)) + 24, nm = month(f.date), title = nm !== m ? 62 : 0;
      if (y + h + title > H - 80) await page();
      if (title) { m = nm; c.fillStyle = '#e50914'; c.font = '600 32px Oswald,system-ui,sans-serif'; c.fillText(nm, M, y + 6); y += 62; }
      if (im[k]) c.drawImage(im[k], M, y, 84, 126); else { c.fillStyle = '#e6e6ea'; c.fillRect(M, y, 84, 126); }
      let ly = y; for (const [font, color, t, lh] of lines) { c.font = font; c.fillStyle = color; c.fillText(t, tx, ly); ly += lh; }
      if (o.rating && f.rating) { c.font = '600 40px Oswald,system-ui,sans-serif'; c.fillStyle = '#e50914'; c.textAlign = 'right'; c.fillText(String(f.rating), W - M, y); c.textAlign = 'left'; }
      y += h;
    }
    onStep && onStep(Math.min(1, (i + 8) / L.length));
  }
  pages.push(await blob());
  const te = new TextEncoder(), out = [], pos = []; let len = 0;
  const put = x => { const b = typeof x === 'string' ? te.encode(x) : x; out.push(b); len += b.length; };
  const obj = (n, f) => { pos[n] = len; put(n + ' 0 obj\n'); f(); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  obj(1, () => put('<</Type/Catalog/Pages 2 0 R>>'));
  obj(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}]>>`));
  pages.forEach((b, i) => { const n = 3 + i * 3, s = 'q 595 0 0 842 0 0 cm /I Do Q';
    obj(n, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`));
    obj(n + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${b.length}>>stream\n`); put(b); put('\nendstream'); });
    obj(n + 2, () => put(`<</Length ${s.length}>>stream\n${s}\nendstream`)); });
  const x = len, N = 3 + pages.length * 3;
  put(`xref\n0 ${N}\n0000000000 65535 f \n` + Array.from({ length: N - 1 }, (_, i) => String(pos[i + 1]).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<</Size ${N}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(out, { type: 'application/pdf' });
}
window.WMExport = { text, csv, pdf, month, order, pl };
})();
