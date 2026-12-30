/* Каждая надпись должна быть переведена, лишних и двойных ключей нет */
import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import vm from 'node:vm';
const rd = f => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8');
const get = l => { const w = { localStorage: { getItem: () => l } }; const c = { window: w, localStorage: w.localStorage, navigator: { language: l }, document: { documentElement: {} } }; vm.runInNewContext(rd('i18n.js'), c); return w.WMI18n; };
const { D } = get('ru'), have = new Set(D.map(r => r[0])), need = new Set();
for (const f of ['app.js', 'export.js', 'card.js', 'series.js', 'lists.js']) for (const m of rd(f).matchAll(/\btr\('([^']*)'\)/g)) need.add(m[1]);
const box = { module: { exports: {} } }; vm.runInNewContext(rd('engine.js'), box); const W = box.module.exports;
for (const i of W.ITEMS) need.add(i.a).add(i.b); for (const t of W.TRAITS) need.add(t.name).add(t.lo).add(t.hi);
for (const o of [W.GOALS, W.VETO]) for (const [k, v] of Object.entries(o)) if (k !== 'none') need.add(v.name);
Object.values(W.COMPANY).forEach(x => need.add(x)); Object.values(W.FINE).flat().forEach(x => need.add(x)); W.FNAMES.forEach(x => need.add(x));
W.archetypes({}).forEach(a => need.add(a.name)); W.temperament(W.newProfile()).forEach(t => need.add(t.name));
for (const m of rd('engine.js').matchAll(/take\('([^']+)', '([^']+)'/g)) need.add(m[1]).add(m[2]);
const bad = [...need].filter(k => !have.has(k)), extra = [...have].filter(k => !need.has(k)), dup = D.map(r => r[0]).filter((k, i, a) => a.indexOf(k) !== i);
for (const f of ['app.js', 'export.js', 'card.js']) for (const m of rd(f).matchAll(/\bpl\([^']*'([^']+)', '/g)) for (const l of ['uz', 'en']) if (/undefined/.test(get(l).pl(2, m[1], '', ''))) throw Error('нет счётного слова: ' + m[1]);
const holes = D.filter(r => r.length !== 3 || !r[1] || !r[2] || /[А-Яа-яЁё]/.test(r[1] + r[2])), loose = ['app.js', 'export.js', 'card.js'].flatMap(f => rd(f).split('\n').filter(l => /[А-Яа-яЁё]/.test(l.replace(/\/\*.*?(\*\/|$)|\/\/ .*$|tr\('[^']*'\)|pl\([^)]*\)/g, ''))).map(l => f + ': ' + l.trim().slice(0, 100)));
console.log('надписей', need.size, 'нет перевода', bad, 'лишние', extra, 'двойные', dup, 'пустые', holes); if (process.argv[2]) console.log(loose);
if (bad.length || dup.length || holes.length) process.exit(1);
for (const [l, a, b] of [['ru', '1 фильм', '3 фильма'], ['uz', '1 ta film', '3 ta film'], ['en', '1 film', '3 films']]) { const g = get(l); if (g.pl(1, 'фильм', 'фильма', 'фильмов') !== a || g.pl(3, 'фильм', 'фильма', 'фильмов') !== b) throw Error('число ' + l); }
console.log('Переводы: всё на месте');
