/* Подборки: сотня ровно сто, разные десятилетия и языки; у остальных нет повторов и лишних разделов */
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import vm from 'node:vm';
const w = { localStorage: { getItem: () => 'ru' } }, box = { window: w, localStorage: w.localStorage, navigator: { language: 'ru' }, document: { documentElement: {} } };
for (const f of ['i18n.js', 'lists.js']) vm.runInNewContext(readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8'), box); const { ALL, load } = w.WMLists;
let id = 0; const asked = [], get = async (path, q) => { asked.push([path, q]); const y = +(q['primary_release_date.gte'] || '1994').slice(0, 4), l = q.with_original_language || 'en';
  return { results: Array.from({ length: 20 }, (_, i) => ({ id: ++id, original_language: l, release_date: (l === 'en' ? Math.max(y, 1930) + i % 9 : 1950 + (i * 7 + l.charCodeAt(0)) % 70) + '-01-01', vote_average: 9 - i / 20, genre_ids: [18] })) }; };
const A = await load(ALL.find(c => c.id === 'f100'), get, x => x, []); assert.equal(A.length, 100); assert.equal(new Set(A.map(m => m.id)).size, 100);
const by = {}; for (const m of A) { const d = m.release_date.slice(0, 3); by[d] = (by[d] || 0) + 1; } assert.ok(Object.keys(by).length >= 8); assert.ok(Math.max(...Object.values(by)) <= 18); assert.ok(A.filter(m => m.original_language !== 'en').length >= 25);
assert.equal(new Set(ALL.map(c => c.id)).size, ALL.length); assert.equal(new Set(ALL.map(c => c.t)).size, ALL.length);
for (const c of ALL.slice(1)) { asked.length = 0; const L = await load(c, get, m => ({ ...m, id: -m.id }), [10763]); assert.equal(L.length, c.n, c.id); assert.ok(asked.every(([p, q]) => p === (c.tv ? 'discover/tv' : 'discover/movie') && (!c.tv || q.without_genres === '10763'))); }
console.log('Подборки: всё проверено,', ALL.length); process.exit(0);
