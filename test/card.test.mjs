/* Карточка с итогами: обложки, вырезанные герои, временная ссылка */
import assert from 'node:assert/strict';
import { start, sign } from './mock.mjs';
const S = start(8714, 'http://localhost:8714'), H = u => ({ Authorization: 'tma ' + sign({ id: u, first_name: 'А' }) });
let r = await S.call('/img/w342/abcdef.jpg'); assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), '*');
for (const p of ['/img/original/abcdef.jpg', '/img/w342/../x.jpg', '/img/w342/a/b.jpg', '/img/w342/https:evil.jpg']) assert.equal((await S.call(p)).status, 404, p);
assert.equal((await S.call('/api/hero/12/0')).status, 401); r = await S.call('/api/hero/12/0', { headers: H(1) }); assert.equal(r.status, 200); const a = new Uint8Array(await r.arrayBuffer());
r = await S.call('/api/hero/12/0', { headers: H(2) }); assert.deepEqual(new Uint8Array(await r.arrayBuffer()), a); assert.equal(S.env.IMAGES.n, 1, 'второй раз из памяти'); assert.equal((await S.call('/api/hero/12/1', { headers: H(1) })).status, 404);
for (let i = 100; i < 123; i++) await S.call(`/api/hero/${i}/0`, { headers: H(1) }); assert.equal((await S.call('/api/hero/200/0', { headers: H(1) })).status, 429, 'дневной предел');
const put = b => S.call('/api/export/share', { method: 'POST', headers: { ...H(1), 'Content-Type': 'image/jpeg' }, body: b }); assert.equal((await put(new Uint8Array([1, 2, 3]))).status, 400, 'только JPEG');
const img = new Uint8Array([0xff, 0xd8, 0xff, 7]), { code } = await (await put(img)).json(); assert.match(code, /^[a-z0-9]{16}$/);
r = await S.call(`/share/${code}.jpg`); assert.deepEqual(new Uint8Array(await r.arrayBuffer()), img); r = await S.call(`/share/${code}.jpg?dl=1`); assert.match(r.headers.get('content-disposition'), /attachment/); assert.match(await (await S.call('/share/' + code)).text(), /navigator\.share/);
S.env.DB.raw.exec('UPDATE shares SET at=at-90000'); assert.equal((await S.call(`/share/${code}.jpg`)).status, 404, 'через сутки ссылки нет'); await S.cron(); assert.equal(S.env.DB.raw.prepare('SELECT COUNT(*) n FROM shares').get().n, 0);
console.log('Карточка: всё проверено'); process.exit(0);
