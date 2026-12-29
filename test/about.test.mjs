/* Узбекское описание: переводится один раз, плохой перевод и сбой не показываются */
import assert from 'node:assert/strict'; import { start, sign } from './mock.mjs'; import { check } from '../server/translate.js';
const S = start(8796, 'http://localhost:8796'), A = S.env.AI, get = async id => (await S.call('/api/about/' + id, { headers: { Authorization: 'tma ' + sign({ id: 5 }) } })).json();
assert.deepEqual(await get(1), { text: 'O‘zbekcha tavsif', auto: 1 }); await get(1); assert.equal(A.n, 1, 'второй раз из базы');
A.say = 'Описание осталось русским'; assert.equal((await get(2)).text, ''); A.fail = true; assert.equal((await get(3)).text, '');
assert.equal((await S.call('/api/about/1')).status, 401); assert.equal(check('a'.repeat(100), 'qisqa'), null);
console.log('Описания: всё проверено'); process.exit(0);
