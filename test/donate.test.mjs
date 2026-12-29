/* Донаты: сумма, подтверждение, запись, возврат только своего и только один раз */
import assert from 'node:assert/strict'; import { createHmac } from 'node:crypto'; import { start, sign, sent, TOKEN } from './mock.mjs';
const S = start(8795, 'http://localhost:8795'), db = S.env.DB.raw, secret = createHmac('sha256', TOKEN).update('webhook').digest('hex');
const bot = b => S.call('/bot', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: JSON.stringify(b) }), u = { id: 5, language_code: 'ru' };
const give = amount => S.call('/api/donate', { method: 'POST', headers: { Authorization: 'tma ' + sign(u) }, body: JSON.stringify({ amount }) });
assert.equal((await give(1)).status, 400); assert.equal((await give(50)).status, 200);
const inv = sent.at(-1); assert.equal(inv.currency, 'XTR'); assert.equal(inv.prices[0].amount, 50); assert.equal(inv.payload, 'donate:5:50');
const pre = async (o, from = u) => { await bot({ pre_checkout_query: { id: 'q', from, currency: 'XTR', total_amount: 50, invoice_payload: 'donate:5:50', ...o } }); return sent.at(-1).ok; };
assert.equal(await pre({}), true); assert.equal(await pre({ total_amount: 1 }), false); assert.equal(await pre({}, { id: 6 }), false);
const chat = { id: 5, type: 'private' }, paid = { message: { chat, from: u, successful_payment: { currency: 'XTR', total_amount: 50, invoice_payload: 'donate:5:50', telegram_payment_charge_id: 'c1' } } };
await bot(paid); await bot(paid); assert.match(sent.at(-1).text, /50 ⭐/); assert.equal(db.prepare('SELECT COUNT(*) n FROM donations').get().n, 1);
await bot({ message: { chat, from: u, text: '/terms' } }); assert.match(sent.at(-1).text, /21 дня/);
await bot({ message: { chat, from: u, text: '/paysupport' } }); const data = sent.at(-1).reply_markup.inline_keyboard[0][0].callback_data;
const press = from => bot({ callback_query: { id: '1', from, data, message: { message_id: 1, chat } } }), refunds = () => sent.filter(x => x.method === 'refundStarPayment').length;
await press({ id: 6 }); assert.equal(refunds(), 0, 'чужой не вернёт'); await press(u); await press(u); assert.equal(refunds(), 1); assert.equal(db.prepare('SELECT state FROM donations').get().state, 'refunded');
await bot({ message: { chat, from: u, text: '/paysupport' } }); assert.match(sent.at(-1).text, /не нашёл/);
console.log('Донаты: всё проверено'); process.exit(0);
