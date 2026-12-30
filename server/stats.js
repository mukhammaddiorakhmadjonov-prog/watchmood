/* Счётчики для владельца: только общие числа по дням, без имён и без привязки действий к человеку */
export const EVENTS = ['eve_start', 'eve_base', 'eve_done', 'not', 'want'];
const DAY = 86400, day = t => new Date((t + 5 * 3600) * 1000).toISOString().slice(0, 10);   // сутки по Ташкенту
export const bump = (db, k, t) => db.prepare('INSERT INTO counts(day,k,n) VALUES(?,?,1) ON CONFLICT(day,k) DO UPDATE SET n=n+1').bind(day(t), k).run();
/* Список донатов для владельца: кто, когда, сколько. Имя берём из таблицы людей; если человек удалил свои данные, его имени уже нет */
const when = t => new Date((t + 5 * 3600) * 1000).toISOString().replace(/^\d\d(\d\d)-(\d\d)-(\d\d)T(\d\d:\d\d).*/, '$3.$2.$1 $4');
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
export const person = (id, name) => `<a href="tg://user?id=${id}">${esc(name || 'Без имени')}</a>`;
export async function gifts(db, t, balance) {
  const s = await db.prepare(`SELECT COUNT(*) n, COUNT(DISTINCT user) u, COALESCE(SUM(amount),0) s, COALESCE(SUM(CASE WHEN at>=? THEN amount END),0) m FROM donations WHERE state='paid'`).bind(t - 30 * DAY).first();
  const { results: L } = await db.prepare(`SELECT d.user,d.amount,d.at,d.state,u.id known,u.name FROM donations d LEFT JOIN users u ON u.id=d.user ORDER BY d.at DESC,d.id DESC LIMIT 30`).all();
  if (!L.length) return '⭐ <b>Донаты</b>\n\nПока ни одного. Как только кто-то отправит звёзды, я сразу напишу тебе.';
  return ['⭐ <b>Донаты</b>', '', `Всего: ${s.s} ⭐, донатов: ${s.n}, людей: ${s.u}`, `За 30 дней: ${s.m} ⭐`, ...(balance == null ? [] : [`Сейчас на балансе бота: ${balance} ⭐`]), '', `<b>${L.length === 30 ? 'Последние 30' : 'Все донаты'}</b>`,
    ...L.map(d => `${when(d.at)}, ${d.amount} ⭐, ${d.known ? person(d.user, d.name) : 'удалил свои данные'}${d.state === 'paid' ? '' : ' (возвращён)'}`)].join('\n');
}
export async function report(db, t) {
  const start = Math.floor((t + 5 * 3600) / DAY) * DAY - 5 * 3600, week = start - 6 * DAY, one = (s, ...a) => db.prepare(s).bind(...a).first();
  const A = `(SELECT COUNT(*) FROM json_each(profile,'$.asked'))`, L = `json_extract(profile,'$.loved') IS NOT NULL`;
  const u = await one(`SELECT COUNT(*) n, COALESCE(SUM(created>=?),0) d, COALESCE(SUM(created>=?),0) w, COALESCE(SUM(last>=?),0) ad, COALESCE(SUM(last>=?),0) aw, COALESCE(SUM(ref IS NOT NULL),0) r FROM users`, start, week, start, week);
  const p = await one(`SELECT COALESCE(SUM(done),0) done, COALESCE(SUM(NOT done AND a=0),0) a0, COALESCE(SUM(NOT done AND a BETWEEN 1 AND 8),0) a1, COALESCE(SUM(NOT done AND a BETWEEN 9 AND 16),0) a2, COALESCE(SUM(NOT done AND a BETWEEN 17 AND 24),0) a3, COALESCE(SUM(NOT done AND a>=25),0) a4
    FROM (SELECT CASE WHEN profile IS NULL THEN 0 ELSE ${L} END done, CASE WHEN profile IS NULL THEN 0 ELSE ${A} END a FROM users)`);
  const f = await one(`SELECT COALESCE(SUM(status='seen'),0) s, COALESCE(SUM(status='want'),0) w, COUNT(DISTINCT CASE WHEN status='seen' THEN user END) u FROM films`);
  const g = await one(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM donations WHERE state='paid'`);
  const { results: C } = await db.prepare('SELECT k,SUM(n) n,SUM(CASE WHEN day>=? THEN n ELSE 0 END) w FROM counts GROUP BY k').bind(day(week)).all();
  const { results: G } = await db.prepare(`SELECT COALESCE(lang,'не выбран') l,COUNT(*) n FROM users GROUP BY 1 ORDER BY 2 DESC`).all();
  const c = k => (C.find(x => x.k === k) || { n: 0, w: 0 }), pc = (a, b) => b ? ` (${Math.round(100 * a / b)}%)` : '', row = (n, k, of) => `${n}: ${c(k).n}${of ? pc(c(k).n, c(of).n) : ''}, за 7 дней ${c(k).w}`;
  const ans = ['hit', 'later', 'no', 'skip'].reduce((s, k) => s + c('bot_' + k).n, 0), b = (n, k) => `${n}: ${c('bot_' + k).n}${pc(c('bot_' + k).n, ans)}`;
  return ['📊 <b>WatchMood</b>', '', '<b>Люди</b>', `Всего: ${u.n}`, `Новых сегодня: ${u.d}, за 7 дней: ${u.w}`, `Заходили сегодня: ${u.ad}, за 7 дней: ${u.aw}`, `Пришли по ссылке друга: ${u.r}`, 'Языки: ' + G.map(x => `${x.l} ${x.n}`).join(', '),
    '', '<b>Знакомство</b>', `Закончили: ${p.done}${pc(p.done, u.n)}`, `Не начали: ${p.a0}`, `Остановились на вопросах 1–8: ${p.a1}, 9–16: ${p.a2}, 17–24: ${p.a3}`, `Остановились на любимых фильмах: ${p.a4}`,
    '', '<b>Подбор</b>', row('Начали', 'eve_start'), row('Ответили на основные вопросы', 'eve_base', 'eve_start'), row('Увидели фильмы', 'eve_done', 'eve_start'), row('Выбрали «Смотрю сегодня»', 'choose', 'eve_done'), row('Нажали «Хочу позже»', 'want'), row('Нажали «Не моё»', 'not'),
    '', '<b>Вместе и киногид</b>', row('Общих вечеров', 'room'), row('Новых друзей', 'friend'), row('Вопросов киногиду', 'guide'),
    '', `<b>Как фильм на следующий день</b> (ответов: ${ans})`, b('В точку', 'hit'), b('Хороший, но не под настроение', 'later'), b('Не моё', 'no'), b('Не посмотрел', 'skip'),
    '', '<b>Сериалы, через 3 дня</b>', `Смотрю дальше: ${c('tv_go').n}, бросили: ${c('tv_drop').n}, ещё не начали: ${c('tv_skip').n}`,
    '', '<b>Дневник</b>', `Просмотров: ${f.s}, людей с дневником: ${f.u}`, `В списках «Хочу посмотреть»: ${f.w}`, '', `<b>Донаты:</b> ${g.n}, всего ${g.s} ⭐. Список: /donations`].join('\n');
}
