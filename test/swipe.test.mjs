/* Умные свайпы: порядок колоды и части одной истории */
import a from 'node:assert/strict'; import '../docs/swipe.js'; const S = globalThis.WMSwipe;
const f = (status, g, y = 2005) => ({ status, g: [g], y }), H = S.habits([...Array(12).fill(f('seen', 878)), ...Array(12).fill(f('no', 10749)), f('want', 10749)]);
a.ok(S.affinity(H, { g: [878], y: 2005 }) > .5); a.ok(S.affinity(H, { g: [10749], y: 2005 }) < -.5); a.equal(S.affinity(H, { g: [99], y: 1950 }), 0);
const P = [...Array.from({ length: 18 }, (_, i) => ({ c: { id: 100 + i, g: [99], y: 1950 }, votes: 3000 + i * 800 })), { c: { id: 1, g: [10749], y: 2005 }, votes: 9000 }, { c: { id: 2, g: [878], y: 2005 }, votes: 8000 }, { c: { id: 3, g: [99], y: 1950 }, votes: 20000 }];
a.equal(P[S.pick(P, H, [], 0)].c.id, 2, 'похожее на просмотренное раньше'); a.equal(P[S.pick(P, H, [], 5)].c.id, 3, 'каждый шестой: самый известный'); a.equal(S.pick([], H, [], 0), -1);
const Q = [1, 2, 3].map(i => ({ c: { id: i, g: [18], y: 2000 }, votes: 5000, ...(i === 3 ? { src: 'X', at: 0 } : {}) })); a.equal(Q[S.pick(Q, H, [], 1)].c.id, 3, 'совет после «смотрел» вперёд');
a.equal(Q[S.pick([{ ...Q[0], taste: 1 }, Q[1]], H, [], 1)].c.id, 1, 'вкус');
const D = [28, 35].map((g, i) => ({ c: { id: i, g: [g], y: 2000 }, votes: 5000 })); a.equal(S.pick(D, H, Array(4).fill({ c: { g: [28] } }), 1), 1, 'не один жанр подряд');
const ch = { parts: [[10, '2001-01-01'], [11, '2003-01-01'], [12, '2005-01-01'], [13, '2999-01-01']].map(([id, release_date]) => ({ id, release_date, poster_path: '/x' })) };
a.deepEqual(S.left(ch, i => i === 11, '2030-01-01').map(m => m.id), [10, 12]); a.deepEqual(S.later(ch, 11, () => false), [12, 13]); a.deepEqual(S.later(ch, 11, i => i === 10), []);
a.equal(S.title('Гарри Поттер (Коллекция)'), 'Гарри Поттер'); a.equal(S.title('The Matrix Collection'), 'The Matrix'); a.equal(S.title('Коллекционер'), 'Коллекционер');
console.log('Умные свайпы: всё сошлось');
