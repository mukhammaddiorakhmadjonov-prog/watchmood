/* WatchMood engine v3. Без зависимостей: браузер (window.WatchMood) и Node (require).
   Слои: память → темперамент+характер → настроение → контекст → тренды → ранжирование → обучение.
   [И] = число взято из исследования, [Г] = рабочая гипотеза, её надо калибровать на своих пользователях. */
(function (root) {
'use strict';

/* ───────── 1. Линейная алгебра ───────── */
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const mv = (M, v) => M.map(r => dot(r, v));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function chol(A) {
  const n = A.length, L = A.map(() => Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) { if (s <= 0) throw Error('матрица не положительно определена'); L[i][i] = Math.sqrt(s); }
    else L[i][j] = s / L[j][j];
  }
  return L;
}
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());
/* Одно наблюдение y = a·θ + шум(r): обновляет среднее m и ковариацию P */
function observe(m, P, a, y, r) {
  const Pa = mv(P, a), S = dot(a, Pa) + r, e = y - dot(a, m);
  return { m: m.map((x, i) => x + Pa[i] * e / S), P: P.map((row, i) => row.map((x, j) => x - Pa[i] * Pa[j] / S)) };
}

/* ───────── 2. Кто ты: 4 оси темперамента + 5 черт характера ───────── */
const TRAITS = [
  { id: 'tempo',  kind: 'temper', name: 'Темп',               lo: 'размеренный', hi: 'быстрый' },
  { id: 'react',  kind: 'temper', name: 'Чувствительность',   lo: 'толстокожий', hi: 'всё через себя' },
  { id: 'focus',  kind: 'temper', name: 'Выдержка внимания',  lo: 'переключаюсь', hi: 'держу до конца' },
  { id: 'stim',   kind: 'temper', name: 'Тяга к острому',     lo: 'берегу нервы', hi: 'дайте драйва' },
  { id: 'O', kind: 'char', name: 'Открытость новому',   lo: 'проверенное', hi: 'неизведанное' },
  { id: 'C', kind: 'char', name: 'Собранность',         lo: 'как пойдёт', hi: 'по плану' },
  { id: 'E', kind: 'char', name: 'Общительность',       lo: 'в себе', hi: 'на людях' },
  { id: 'A', kind: 'char', name: 'Доброжелательность',  lo: 'прямой', hi: 'мягкий' },
  { id: 'N', kind: 'char', name: 'Тревожность',         lo: 'ровный', hi: 'переживаю' }
];
const TI = Object.fromEntries(TRAITS.map((t, i) => [t.id, i]));
/* Черты связаны, поэтому ответ про одну уточняет соседние и вопросов нужно меньше.
   Направления связей [И]: валидизация ATQ. Величины [Г]. */
const CORR = [['tempo','E',.55],['react','N',.65],['focus','C',.6],['stim','O',.25],['stim','E',.3],['tempo','stim',.25],
  ['focus','N',-.3],['react','focus',-.2],['C','N',-.25],['A','N',-.2],['E','N',-.25],['A','C',.15],['focus','A',.15],['O','E',.2],['react','tempo',-.1]];
function priorCov() {
  const P = TRAITS.map((_, i) => TRAITS.map((_, j) => i === j ? 1 : 0));
  for (const [a, b, r] of CORR) P[TI[a]][TI[b]] = P[TI[b]][TI[a]] = r;
  return P;
}
/* Ответ «a» = плюс к черте. Формулировки свои, не копия BFI-2 (он под авторским правом). Нагрузки [Г]. */
const ITEMS = [
  ['t1',{tempo:.7},'Хожу и говорю быстро','Никуда не тороплюсь'],
  ['t2',{tempo:.6,focus:-.2},'Два дела сразу','Одно, потом другое'],
  ['t3',{tempo:.65},'Свободный вечер: чем-то займусь','Свободный вечер: полежу'],
  ['r1',{react:.7,N:.15},'Критику кручу в голове весь день','Критику забываю через пять минут'],
  ['r2',{react:.4,A:.35},'В грустной сцене ком в горле','Грустные сцены смотрю спокойно'],
  ['r3',{react:.65},'От резкого звука вздрагиваю','На резкий звук не обернусь'],
  ['f1',{focus:.7},'Во время фильма телефон в стороне','Во время фильма листаю ленту'],
  ['f2',{focus:.6,C:.25},'Скучное дело доделаю','Скучное дело брошу'],
  ['f3',{focus:.6,tempo:-.15},'Подумаю, потом скажу','Скажу, потом подумаю'],
  ['s1',{stim:.75},'Американские горки: ещё раз!','Горки? Постою внизу'],
  ['s2',{stim:.55,C:-.3},'Поездка без плана','Поездка по маршруту'],
  ['s3',{stim:.6,react:-.15},'Громкая музыка заряжает','Громкая музыка утомляет'],
  ['o1',{O:.7},'Странный, зато необычный фильм','Понятный и проверенный фильм'],
  ['o2',{O:.55,stim:.15},'Незнакомое блюдо','Любимое блюдо, как всегда'],
  ['o3',{O:.65},'Финал, где думаешь сам','Финал, где всё объяснили'],
  ['o4',{O:.65},'В музее могу зависнуть','Музей за 20 минут'],
  ['c1',{C:.7},'Вещи на своих местах','Творческий беспорядок'],
  ['c2',{C:.65},'Прихожу заранее','Вбегаю в последнюю минуту'],
  ['c3',{C:.65},'Список дел','Дела держу в голове'],
  ['e1',{E:.75},'На вечеринке знакомлюсь','На вечеринке держусь своих'],
  ['e2',{E:.7},'После компании заряжен','После компании нужна тишина'],
  ['e3',{E:.6},'Позвоню','Напишу'],
  ['a1',{A:.65},'В споре уступлю','В споре дожму'],
  ['a2',{A:.65},'Людям сначала верю','К людям сначала присматриваюсь'],
  ['a3',{A:.65},'Друг в беде: бросаю всё','Другу помогу, когда освобожусь'],
  ['n1',{N:.7},'Перед важным днём плохо сплю','Перед важным днём сплю как обычно'],
  ['n2',{N:.65,react:.15},'Настроение скачет за день','Настроение ровное'],
  ['n3',{N:.65},'Сразу вижу, что пойдёт не так','Уверен, что всё получится'],
  ['m1',{tempo:.4,E:.45,N:-.2},'Обычно я бодрый и лёгкий на подъём','Обычно я тихий и задумчивый'],
  ['m2',{react:.5,N:.4},'После ссоры отхожу долго','После ссоры отхожу быстро'],
  ['m3',{E:.6,tempo:.25},'Легко завожу разговор первым','Жду, пока заговорят со мной'],
  ['t4',{tempo:.65},'Ем быстро','Ем не спеша'],
  ['t5',{tempo:.6,E:.15},'Решаю на ходу','Мне нужно время подумать'],
  ['r4',{react:.65,N:.15},'Резкое слово задевает надолго','Резкое слово пролетает мимо'],
  ['r5',{react:.6},'Ожидание меня изводит','Жду спокойно'],
  ['f4',{focus:.65},'Могу час читать не отвлекаясь','Через десять минут отвлекусь'],
  ['f5',{focus:.6,C:.15},'Досмотрю, даже если затянуто','Выключу, если затянуто'],
  ['s4',{stim:.65},'Ужастик на ночь: давай','Ужастик на ночь: ни за что'],
  ['s5',{stim:.6,O:.15},'Прыгнул бы с парашютом','Мне и на балконе хорошо'],
  ['o5',{O:.6},'Спорить об идеях интересно','Интереснее говорить о делах'],
  ['c4',{C:.6,focus:.15},'Делаю сразу','Откладываю до последнего'],
  ['e4',{E:.65},'Большая компания','Один близкий друг'],
  ['a4',{A:.6},'Промолчу, чтобы не обидеть','Скажу прямо, как есть'],
  ['n4',{N:.65},'Часто прокручиваю разговоры в голове','Поговорил и забыл'],
  ['n5',{N:.6,react:.15},'Мелочь может испортить день','Мелочи меня не трогают']
].map(([id, load, a, b]) => ({ id, a, b, load: TRAITS.map(t => load[t.id] || 0) }));
/* Ответ «или-или» несёт меньше информации, чем шкала: нагрузка ослабляется множителем √(2/π) */
const BIN = Math.sqrt(2 / Math.PI), eff = it => it.load.map(x => x * BIN);
/* Насколько каждая черта важна для выбора кино: спрашиваем то, что меняет рекомендацию.
   O и A важнее всех, потому что у них самые сильные связи с жанрами [И: Rentfrow 2011]. */
const NEED = [.7, .9, .9, 1.1, 1.3, .7, .7, 1.1, .7];
const DAY = 864e5;
const FIRST_RUN = 25;       // вопросов при знакомстве
const DRIFT = 0.12 / 365;   // рост неопределённости в день: через год память чуть «мягче» [Г]

function newProfile(now = Date.now()) {
  return { v: 3, created: now, touched: now, m: TRAITS.map(() => 0), P: priorCov(), asked: {}, goals: {}, bank: BANK, self: null, log: [], seen: [], habits: {} };
}
/* Память стареет медленно: черты личности устойчивы, но не вечны [И: Bleidorn 2022] */
function age(p, now = Date.now()) {
  const d = Math.max(0, (now - p.touched) / DAY);
  if (d >= 1) { p.P = p.P.map((r, i) => r.map((x, j) => i === j ? Math.min(1, x + DRIFT * d) : x)); p.touched = now; }
  return p;
}
function gain(p, it) {
  const a = eff(it), Pa = mv(p.P, a), S = dot(a, Pa) + noise(it);
  return Pa.reduce((s, x, i) => s + NEED[i] * x * x, 0) / S;
}
const noise = it => 1 - dot(eff(it), eff(it));
/* Две оси темперамента: активность и возбудимость. На каждую нужно несколько прямых вопросов,
   иначе тип выводится из одного случайного ответа. */
const AXES = [['t1','t2','t3','t4','t5','e1','e2','e3','e4','m1','m3'], ['r1','r3','r4','r5','n1','n2','n3','n4','n5','m2']], CORE = 7;
/* Следующий вопрос = тот, чей ответ сильнее всего уточнит профиль; сначала добираем оси темперамента */
function nextItem(p) {
  const count = AXES.map(x => x.filter(i => i in p.asked).length), n = Object.keys(p.asked).length;
  const need = count.map(c => Math.max(0, CORE - c)), rest = FIRST_RUN - n;
  const must = need[0] + need[1] > 0 && (n % 3 !== 2 || rest <= need[0] + need[1]);
  const only = must ? new Set(AXES.flatMap((x, i) => need[i] === Math.max(...need) ? x : [])) : null;
  let best = null, g = -1;
  for (const it of ITEMS) if (!(it.id in p.asked) && (!only || only.has(it.id))) { const x = gain(p, it); if (x > g) { g = x; best = it; } }
  return best;
}
/* y: 1 = левый вариант, -1 = правый, 0 = «и то и то». ms = время ответа.
   Ответ быстрее 450 мс (не успел прочитать) весит втрое меньше [Г]. Ответ не выбрасывается. */
function answerTrait(p, id, y, ms = 3000) {
  const it = ITEMS.find(x => x.id === id), r = noise(it) * (ms < 450 ? 3 : 1);
  const s = observe(p.m, p.P, eff(it), y, r);
  p.m = s.m; p.P = s.P; p.asked[id] = y;
  return p;
}
const sure = p => 1 - dot(NEED, p.P.map((r, i) => Math.min(1, r[i]))) / NEED.reduce((a, b) => a + b);
/* Сколько вопросов про личность осталось до конца знакомства. Потом 0: дальше только по желанию человека */
function traitQuota(p) {
  const n = Object.keys(p.asked).length;
  return Math.max(0, FIRST_RUN - n);
}
/* Знакомые названия темпераментов: комбинации двух осей, а не четыре отдельных типа.
   Доля = вероятность с учётом неуверенности: мало ответов, значит доли ближе к 25%. */
const cdf = x => { const t = 1 / (1 + .2316419 * Math.abs(x)), q = .3989423 * Math.exp(-x * x / 2) * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - q : q; };
const AX = [['tempo', 'E'], ['react', 'N']].map(k => TRAITS.map(t => k.includes(t.id) ? 1 : 0));
function temperament(p) {
  const [e, n] = AX.map(a => cdf(dot(a, p.m) / Math.sqrt(dot(a, mv(p.P, a)))));
  return [['Сангвиник', e * (1 - n)], ['Холерик', e * n], ['Флегматик', (1 - e) * (1 - n)], ['Меланхолик', (1 - e) * n]]
    .map(([name, share]) => ({ name, share })).sort((a, b) => b.share - a.share);
}
/* Человек сам назвал свой темперамент (например, по прошлым тестам): сильное, но не абсолютное свидетельство.
   Новый выбор заменяет старый, поэтому профиль пересчитывается из ответов. */
const TYPES = { 'Сангвиник': [1, -1], 'Холерик': [1, 1], 'Флегматик': [-1, -1], 'Меланхолик': [-1, 1] };
function tellType(p, name) { p.self = TYPES[name] ? name : null; return refit(p); }
function refit(p) {
  p.m = TRAITS.map(() => 0); p.P = priorCov(); p.bank = BANK;
  for (const it of ITEMS) if (it.id in p.asked) { const o = observe(p.m, p.P, eff(it), p.asked[it.id], noise(it)); p.m = o.m; p.P = o.P; }
  if (p.self) AX.forEach((a, i) => { const o = observe(p.m, p.P, a, 1.8 * TYPES[p.self][i], .35); p.m = o.m; p.P = o.P; });
  return p;
}
const BANK = 3;   // версия банка вопросов: при смене профиль пересчитывается из сохранённых ответов

/* ───────── 3. Каким бывает фильм: 10 осей, 0…10 ───────── */
const FEATS = ['light','energy','tension','complex','depth','warmth','humor','dark','novelty','spectacle'];
const FNAMES = ['светлый','динамичный','напряжённый','сложный','глубокий','тёплый','смешной','мрачный','необычный','зрелищный'];
const FI = Object.fromEntries(FEATS.map((f, i) => [f, i]));

/* ───────── 4. Настроение сегодня ───────── */
/* Цель вечера: что человек хочет получить. Настроение НЕ превращается в жанр автоматически:
   правило «грустно → веселое» экспериментально не подтвердилось [И: Gong 2023]. */
const GOALS = {
  exhale: { name: 'Выдохнуть',               t: { light: 8, energy: 3, tension: 1, complex: 2, warmth: 7, dark: 1 } },
  laugh:  { name: 'Посмеяться',              t: { humor: 9, light: 8, energy: 6, dark: 1 } },
  feel:   { name: 'Прочувствовать',          t: { warmth: 8, depth: 8, humor: 3, energy: 3 } },
  drive:  { name: 'Получить драйв',          t: { energy: 9, tension: 7, spectacle: 8 } },
  nerve:  { name: 'Понервничать',            t: { tension: 9, dark: 8, light: 2 } },
  think:  { name: 'Подумать',                t: { complex: 8, depth: 9, novelty: 7 } },
  escape: { name: 'Улететь в другой мир',    t: { spectacle: 9, novelty: 7, energy: 6 } },
  none:   { name: 'Не знаю',                 t: {} }
};
const COMPANY = { solo: 'Один', duo: 'Вдвоём', friends: 'С друзьями', kids: 'С детьми' };
const HEAD = { fresh: 1, ok: .5, mush: 0 };
const VETO = {
  blood:  { name: 'Кровь и жесть',   bad: f => f.x[FI.dark] >= 8 },
  sad:    { name: 'Грусть',          bad: f => f.x[FI.light] <= 3 },
  scary:  { name: 'Страшное',        bad: f => f.g.includes('horror') || (f.x[FI.tension] >= 8 && f.x[FI.dark] >= 7) },
  brainy: { name: 'Сложный сюжет',   bad: f => f.x[FI.complex] >= 7 },
  old:    { name: 'Старое кино',     bad: f => f.year < 1990 },
  anim:   { name: 'Мультфильмы',     bad: f => f.g.includes('animation') }
};
/* mood = {v:-1..1 приятно, a:-1..1 энергия, head, goal, company, time, fresh:-1..1, veto:[]}
   ctx  = {hour, weekend, temp, rain, daylight} */
function target(p, mood, ctx = {}) {
  const g = GOALS[mood.goal] || GOALS.none, own = p.goals[mood.goal] || {}, t = {}, w = {};
  for (const f of FEATS) if (f in g.t) { t[f] = clamp(g.t[f] + (own[f] || 0), 0, 10); w[f] = 1; }
  const nudge = (f, val, wt) => { if ((mood.fine || {})[f]) return; if (f in t) t[f] = clamp(t[f] + (val - t[f]) * wt * .35, 0, 10); else { t[f] = val; w[f] = wt; } };
  if (mood.goal === 'none' || !g.t) {
    // Не знает, чего хочет: идём от энергии и темперамента, а полярные варианты разводим по слотам выдачи
    nudge('energy', 5 + 2.5 * mood.a + p.m[TI.stim], .7);
    nudge('light', 6, .5);
    nudge('novelty', 5 + 1.5 * p.m[TI.O], .4);
  } else nudge('energy', 5 + 3 * mood.a, .3);
  /* Уточняющие ответы вечера точнее общей цели, поэтому заменяют её значение */
  for (const f in mood.fine || {}) if (mood.fine[f]) { t[f] = mood.fine[f] > 0 ? 8.5 : 1.5; w[f] = 1; }
  if (mood.company === 'friends') { nudge('humor', 7, .3); nudge('energy', 7, .3); }
  if (mood.company === 'duo') nudge('warmth', 7, .3);
  if (mood.company === 'solo') nudge('depth', 6, .15);
  if (mood.company === 'kids') { nudge('light', 8, .5); nudge('warmth', 7, .3); }
  /* Потолки: превышение штрафуется, недобор нет. Уставшая голова не потянет сложное. */
  const head = HEAD[mood.head] ?? .5, strain = clamp((mood.a - mood.v) / 2, 0, 1), late = ctx.hour >= 23 || ctx.hour < 4;
  const edge = mood.goal === 'nerve' || mood.goal === 'drive', soft = Math.max(0, p.m[TI.react]);
  const ceil = {
    complex: clamp(3.5 + 6.5 * head + .6 * p.m[TI.focus] - (late ? 1 : 0), 2, 10),
    tension: edge ? 10 : clamp(9.5 - 4 * strain - 1.5 * soft, 3, 10),
    dark: mood.goal === 'nerve' ? 10 : clamp(9 - 3 * strain - 1.5 * soft, 3, 10)
  };
  for (const f in ceil) if (f in t) t[f] = Math.min(t[f], ceil[f]);
  return { t, w, ceil, head, strain, late };
}
function moodFit(T, x) {
  let s = 0, n = 0;
  for (const f in T.t) { const d = (T.t[f] - x[FI[f]]) / 10; s += T.w[f] * d * d; n += T.w[f]; }
  return n ? 1 - Math.sqrt(s / n) : .5;
}
const over = (T, x) => Object.entries(T.ceil).reduce((s, [f, c]) => s + Math.max(0, x[FI[f]] - c) / 10, 0);

/* 9 профилей вечера: только понятное имя для экрана результата, на подбор не влияют */
const ARCH = {
  burnout: ['Перезагрузка', m => 1.2 * (m.a < 0) * -m.a + (1 - (HEAD[m.head] ?? .5)) + .4 * (m.v < 0)],
  hype:    ['Разгон',       m => Math.max(0, m.a) + 1.4 * (m.goal === 'drive')],
  edge:    ['На грани',     m => 1.9 * (m.goal === 'nerve') + .4 * Math.max(0, (m.a - m.v) / 2)],
  social:  ['Компания',     m => 1.1 * (m.company === 'friends') + .9 * (m.goal === 'laugh') + .3 * (m.company === 'kids')],
  cozy:    ['Плед и чай',   m => 1.5 * (m.goal === 'exhale') + .4 * Math.max(0, m.v) + .4 * Math.max(0, -m.a)],
  deep:    ['На глубине',   m => 1.6 * (m.goal === 'think') + .4 * (m.head === 'fresh')],
  drama:   ['Всерьёз',      m => 1.7 * (m.goal === 'feel') + .4 * Math.max(0, -m.v)],
  mystery: ['Другой мир',   m => 1.7 * (m.goal === 'escape')],
  balanced:['Равновесие',   m => .8 + .7 * (m.goal === 'none') - Math.abs(m.v) * .5 - Math.abs(m.a) * .5]
};
function archetypes(m) {
  const s = Object.entries(ARCH).map(([id, [name, f]]) => ({ id, name, z: Math.exp(2.4 * f(m)) }));
  const sum = s.reduce((a, b) => a + b.z, 0);
  return s.map(o => ({ id: o.id, name: o.name, share: o.z / sum })).sort((a, b) => b.share - a.share);
}

/* ───────── 5. Характер → вкус ───────── */
/* [И] Корреляции черт с пятью факторами вкуса, среднее двух выборок (N=503 и N=449), Rentfrow et al. 2011.
   Порядок: общинное, эстетическое, тёмное, остросюжетное, интеллектуальное. N = минус эмоц. стабильность. */
const FACTORS = ['communal','aesthetic','dark','thrilling','cerebral'];
const TASTE = { E:[.095,.07,.11,-.02,.125], A:[.375,.18,-.17,-.015,-.005], C:[.075,0,-.165,.02,.125], N:[.115,-.045,-.015,-.05,-.10], O:[-.085,.38,.165,-.04,.17] };
/* [И] Нагрузки жанров на факторы оттуда же. У comedy, fantasy, mystery, adventure, crime взяты нагрузки ТВ-аналогов. */
const LOAD = { romance:[.71,0,0,0,0], family:[.54,0,0,0,0], drama:[.46,0,0,0,0], music:[.43,.45,0,0,0], comedy:[.47,0,0,0,0],
  documentary:[0,.42,0,0,.44], horror:[0,0,.61,0,0], action:[0,0,0,.62,0], scifi:[0,0,0,.57,0], fantasy:[0,0,0,.57,0], western:[0,0,0,.54,0],
  war:[0,0,0,.51,0], thriller:[0,0,0,.50,0], mystery:[0,0,0,.51,0], adventure:[0,0,0,.66,0], crime:[0,0,0,.41,0],
  foreign:[0,.59,0,0,0], indie:[0,.51,0,0,0], classic:[0,.51,0,0,0], cult:[0,0,.54,0,0] };
function filmFactors(f) {
  const gs = f.g.filter(g => LOAD[g]), out = [0, 0, 0, 0, 0];
  gs.forEach(g => LOAD[g].forEach((x, i) => { out[i] += x; }));
  return out.map(x => x / Math.sqrt(Math.max(1, gs.length)));
}
function personaFit(p, f) {
  const F = filmFactors(f);
  let s = 0;
  for (const t in TASTE) s += p.m[TI[t]] * dot(TASTE[t], F);
  return clamp(s, -1, 1);
}

/* ───────── 6. Тренды ───────── */
/* f.trend = {day: место за день, week: место за неделю, size: длина чарта} */
function trendScore(f, now = Date.now()) {
  const t = f.trend; if (!t) return 0;
  const r = k => k ? 1 - (k - 1) / (t.size || 20) : 0, d = r(t.day), w = r(t.week ?? t.day);
  const rise = clamp(d - w, -.3, .3);
  const days = f.date ? Math.max(0, (now - Date.parse(f.date)) / DAY) : 365;
  return clamp(.45 * d + .3 * w + .5 * rise + .25 * Math.exp(-days / 90), 0, 1);
}
/* Климат недели: какие качества сейчас чаще в топе, чем обычно в каталоге */
function trendClimate(films) {
  const top = films.filter(f => f.trend), mean = L => FEATS.map((_, i) => L.reduce((s, f) => s + f.x[i], 0) / (L.length || 1));
  if (!top.length) return FEATS.map(() => 0);
  const a = mean(top), b = mean(films);
  return a.map((x, i) => (x - b[i]) / 10);
}
/* Качество: байесовское среднее, чтобы 10,0 по трём голосам не обгоняло 8,4 по миллиону */
const quality = f => { const v = f.votes || 0, m = 500; return clamp(((v * (f.vote || 6.5) + m * 6.5) / (v + m) - 5) / 4, 0, 1); };

/* ───────── 7. Формула и обучение ───────── */
const PHI = [...FEATS, 'persona', 'mood', 'trend', 'climate', 'quality', 'over', 'rain_warm', 'late_long', 'weekend_energy', 'dim_light'];
const K = Object.fromEntries(PHI.map((k, i) => [k, i]));
function phi(p, f, mood, ctx, T, climate) {
  const c = f.x.map(x => (x - 5) / 5), fit = moodFit(T, f.x);
  const dim = ctx.daylight != null ? clamp((12 - ctx.daylight) / 5, 0, 1) : 0;
  return [...c, personaFit(p, f), fit, trendScore(f, ctx.now) * fit, dot(climate, c), quality(f), over(T, f.x),
    (ctx.rain ? 1 : 0) * c[FI.warmth], (T.late ? 1 : 0) * clamp(((f.min || 110) - 100) / 60, -1, 1), (ctx.weekend ? 1 : 0) * c[FI.energy], dim * c[FI.light]];
}
/* Стартовые веса. Настроение и цель главные, характер второй, тренд сдержанный, погода почти ноль:
   её средний эффект мал и у всех разный [И: Denissen 2008, Klimstra 2011], поэтому система выучит её лично. */
function priorW(p, mood = {}) {
  const z = id => p.m[TI[id]], w = PHI.map(() => 0), s = PHI.map(() => .12);
  w[K.energy] = .05 * z('stim') + .03 * z('tempo');
  w[K.tension] = .05 * z('stim') - .05 * z('react');
  w[K.dark] = -.05 * z('react') - .03 * z('A');
  w[K.complex] = .05 * z('focus') + .03 * z('O');
  w[K.novelty] = .07 * z('O');
  w[K.persona] = .5; w[K.mood] = 2.2; w[K.quality] = .22; w[K.over] = -1.5;
  w[K.trend] = .1 * (1 + (mood.fresh || 0)); w[K.climate] = .06;
  w[K.rain_warm] = .02; w[K.late_long] = -.06; w[K.weekend_energy] = .02; w[K.dim_light] = .02;
  s[K.mood] = s[K.over] = s[K.persona] = .2; s[K.trend] = .1;
  for (const k of ['rain_warm', 'late_long', 'weekend_energy', 'dim_light']) s[K[k]] = .07;
  return { w, S: PHI.map((_, i) => PHI.map((_, j) => i === j ? s[i] * s[i] : 0)) };
}
/* Характер даёт старт, оценки его уточняют: чем больше просмотров, тем меньше решает тест */
function posterior(p, mood) {
  let { w, S } = priorW(p, mood);
  for (const l of p.log) { const o = observe(w, S, l.phi, l.y, .09); w = o.m; S = o.P; }
  return { w, S };
}
const RATE = {
  hit:   { name: 'В точку',               y: 2.35 },
  later: { name: 'Хороший, но не сегодня', y: null },
  no:    { name: 'Не моё',                y: 1.25 }
};
function rate(p, f, kind, shown, mood) {
  if (!p.seen.includes(f.id)) p.seen.push(f.id);
  if (RATE[kind].y != null) { p.log.push({ id: f.id, y: RATE[kind].y, phi: shown.phi.map(x => +x.toFixed(3)) }); p.log = p.log.slice(-200); }
  /* «Выдохнуть» у каждого своё: цель сдвигается к удачным фильмам и от промахов по настроению */
  const g = GOALS[mood.goal];
  if (g && mood.goal !== 'none' && kind !== 'no') {
    const o = p.goals[mood.goal] = p.goals[mood.goal] || {}, k = kind === 'hit' ? .15 : -.08;
    for (const k2 in g.t) o[k2] = +clamp((o[k2] || 0) + k * (f.x[FI[k2]] - (g.t[k2] + (o[k2] || 0))), -3, 3).toFixed(2);
  }
  return p;
}
const near = (a, b) => 1 - Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length) / 10;

/* Жёсткие условия: просмотренное, время, дети, запреты */
function allowed(p, films, mood, opt = {}) {
  const max = { short: 100, normal: 130 }[mood.time] || 999;
  return films.filter(f => !p.seen.includes(f.id) && !(opt.skip || []).includes(f.id) && (max === 999 || (f.min && f.min <= max))
    && (mood.company !== 'kids' || (f.age <= 12 && f.x[FI.dark] <= 5 && ['family', 'animation', 'adventure'].some(g => f.g.includes(g)))) && !(mood.veto || []).some(v => VETO[v].bad(f)));
}
function recommend(p, films, mood, ctx = {}, opt = {}) {
  const T = target(p, mood, ctx), { w, S } = posterior(p, mood), climate = trendClimate(films), r = rng(opt.seed ?? Date.now());
  const pool = allowed(p, films, mood, opt);
  const L = chol(S), eps = PHI.map(() => gauss(r)), ws = w.map((x, i) => x + dot(L[i], eps));
  const all = pool.map(f => { const h = phi(p, f, mood, ctx, T, climate);
    return { film: f, phi: h, score: dot(w, h), sample: dot(ws, h), sd: Math.sqrt(dot(h, mv(S, h))), fit: h[K.mood], trend: trendScore(f, ctx.now) }; })
    .sort((a, b) => b.score - a.score);
  /* Пять карточек, у каждой своя роль: короткий список против перегруза выбором [И: Chernev 2015] */
  const out = [], left = () => all.filter(c => !out.includes(c)), floor = (all[Math.floor(all.length * .4)] || {}).score ?? -9;
  const take = (role, why, list, key) => { const c = list.sort((a, b) => key(b) - key(a))[0]; if (c) { c.role = role; c.why = why; out.push(c); } };
  take('Лучшее попадание', 'Самый высокий общий балл', left(), c => c.score);
  if (!out.length) return { picks: out, all, target: T, arch: archetypes(mood), w };
  const low = mood.v < -.25 || mood.goal === 'none';
  const st = [5 + 3.5 * mood.v, 5 + 3.5 * mood.a], good = () => left().filter(c => c.score >= floor);
  const tone = c => -Math.hypot(c.film.x[0] - st[0], c.film.x[1] - st[1]);
  if (low) {
    take('В тон настроению', 'Созвучен тому, что ты чувствуешь сейчас', good(), c => tone(c) / 10 + .5 * c.score);
    take('Переключит', 'Уводит из текущего настроения', good(), c => -tone(c) / 10 + .5 * c.score);
  } else take('Близко, но другое', 'Та же цель, другой тип фильма', good(), c => c.score - .45 * near(c.film.x, out[0].film.x));
  take('Сейчас смотрят', 'В чартах этой недели и подходит под вечер', good().filter(c => c.trend > .2), c => c.score + .15 * c.trend);
  take('Неожиданный ход', 'Проверяем догадку о твоём вкусе', good(), c => c.sample + .3 * c.sd - .4 * Math.max(...out.map(o => near(c.film.x, o.film.x))));
  while (out.length < 5 && left().length) take('Тоже подойдёт', 'Не похож на остальные карточки', left(), c => c.score - .45 * Math.max(...out.map(o => near(c.film.x, o.film.x))));
  return { picks: out, all, target: T, arch: archetypes(mood), w };
}
/* Уточняющие вопросы вечера: по одному на каждое качество фильма */
const FINE = {
  light:   ['Светлое и доброе', 'Честное, пусть и грустное'],   energy:  ['Чтобы всё неслось', 'Чтобы шло неспешно'],
  tension: ['Держит в напряжении', 'Смотрю расслабленно'],      complex: ['Поломать голову', 'Всё понятно сразу'],
  depth:   ['Чтобы осталось со мной', 'Посмотрел и забыл'],     warmth:  ['Про людей и отношения', 'Про события и действие'],
  humor:   ['С юмором', 'Сегодня без шуток'],                   dark:    ['Можно мрачное', 'Без мрака'],
  novelty: ['Странное и необычное', 'Знакомое и понятное'],     spectacle:['Большой мир и зрелище', 'Камерная история']
};
const FINE_MIN = 4, FINE_MAX = 8, FINE_STOP = .02;
/* Какой вопрос сейчас полезнее всего. Для каждого возможного ответа считаем, насколько лучшая тройка
   после ответа обойдёт нынешнюю. После четырёх обязательных: если выигрыш мал, возвращаем null, спрашивать больше незачем. */
function nextFine(p, films, mood, ctx = {}, opt = {}) {
  const fine = mood.fine || {}, max = opt.max ?? FINE_MAX;
  if (Object.keys(fine).length >= max) return null;
  const { w } = posterior(p, mood), climate = trendClimate(films), pool = allowed(p, films, mood, opt);
  if (pool.length < 4) return null;
  const run = m => { const T = target(p, m, ctx); return pool.map(f => dot(w, phi(p, f, m, ctx, T, climate))); };
  const top = s => s.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
  const now = top(run(mood)), goal = (GOALS[mood.goal] || GOALS.none).t;
  let best = null, g = -1;
  for (const f in FINE) if (!(f in fine)) {
    let v = 0;
    for (const y of [1, -1]) {
      const s = run({ ...mood, fine: { ...fine, [f]: y } }), avg = l => l.reduce((a, i) => a + s[i], 0) / l.length;
      const pr = f in goal ? ((goal[f] > 5) === (y > 0) ? .8 : .2) : .5;     // ответ против цели менее вероятен [Г]
      v += pr * (avg(top(s)) - avg(now));
    }
    if (v > g) { g = v; best = f; }
  }
  return Object.keys(fine).length >= (opt.min ?? FINE_MIN) && g < (opt.stop ?? FINE_STOP) ? null : { f: best, a: FINE[best][0], b: FINE[best][1], gain: g };
}
/* Любимые фильмы: самый честный сигнал о вкусе, спрашиваем один раз при знакомстве */
function love(p, films, all) {
  const c = trendClimate(all);
  p.loved = films.map(f => f.id);
  for (const f of films) {
    const h = phi(p, f, { goal: 'none', v: 0, a: 0 }, {}, { t: {}, w: {}, ceil: {}, late: false }, c);
    h[K.mood] = .9; h[K.trend] = 0; h[K.climate] = 0;
    p.log.push({ id: f.id, y: 2.35, phi: h.map(x => +x.toFixed(3)) });
    if (!p.seen.includes(f.id)) p.seen.push(f.id);
  }
  return p;
}
/* Из чего сложился балл: для экрана «почему этот фильм» */
function explain(c, w) {
  const part = ks => ks.reduce((s, k) => s + w[K[k]] * c.phi[K[k]], 0);
  return { 'Настроение и цель': part(['mood', 'over']), 'Характер': part(['persona']), 'Темперамент и вкус': part(FEATS),
    'Тренды': part(['trend', 'climate']), 'Качество': part(['quality']), 'Погода и время': part(['rain_warm', 'late_long', 'weekend_energy', 'dim_light']) };
}

/* ───────── 8. Память ───────── */
const KEY = 'watchmood.profile.v3';
const memory = {
  load(store) { try { const p = JSON.parse(store.getItem(KEY)); return p && p.v === 3 && p.m.length === TRAITS.length ? age(p.bank === BANK ? p : refit(p)) : null; } catch { return null; } },
  save(store, p) { try { store.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; } },
  forget(store) { try { store.removeItem(KEY); } catch {} }
};
/* Привычки: по будням с кем и сколько времени обычно, чтобы подсветить вариант заранее */
function remember(p, mood, ctx) { const k = ctx.weekend ? 'we' : 'wd', h = p.habits[k] = p.habits[k] || {}; for (const q of ['company', 'time']) { h[q] = h[q] || {}; h[q][mood[q]] = (h[q][mood[q]] || 0) + 1; } }
function usual(p, q, ctx) { const h = (p.habits[ctx.weekend ? 'we' : 'wd'] || {})[q]; return h ? Object.entries(h).sort((a, b) => b[1] - a[1])[0][0] : null; }

/* ───────── 9. TMDB ───────── */
const GID = { 28:'action',12:'adventure',16:'animation',35:'comedy',80:'crime',99:'documentary',18:'drama',10751:'family',14:'fantasy',36:'history',27:'horror',10402:'music',9648:'mystery',10749:'romance',878:'scifi',53:'thriller',10752:'war',37:'western' };
const IDG = Object.fromEntries(Object.entries(GID).map(([a, b]) => [b, +a]));
/* Базовый вектор жанра [Г]: light energy tension complex depth warmth humor dark novelty spectacle */
const BASE = { action:[5,9,7,3,3,3,4,5,4,8],adventure:[7,8,5,3,4,5,5,3,6,9],animation:[8,6,3,3,5,7,7,2,6,7],comedy:[8,6,2,2,3,6,9,2,4,3],crime:[3,6,7,6,6,3,3,7,5,4],
  documentary:[5,3,3,6,8,4,2,4,6,4],drama:[4,3,4,5,8,6,2,5,5,3],family:[9,6,3,2,5,9,7,1,5,6],fantasy:[6,6,5,4,5,5,4,4,8,9],history:[4,4,5,6,7,4,2,5,5,6],horror:[1,6,9,4,4,2,2,9,6,4],
  music:[7,6,2,3,6,7,4,2,5,6],mystery:[3,4,8,8,6,3,2,6,7,4],romance:[7,3,2,3,6,9,5,2,4,3],scifi:[5,6,6,7,6,4,3,5,8,9],thriller:[2,7,9,6,5,2,1,8,5,4],war:[2,7,8,5,8,4,1,8,4,7],western:[4,6,6,4,6,3,3,5,5,6] };
/* Ключевые слова предсказывают аудиторию заметно лучше жанров [И: Nave 2026], поэтому сдвигают вектор */
const WORDS = [[/friendship|found family|family relationship/, { warmth: 2, light: 1 }], [/feel.?good|heartwarming|uplifting/, { light: 3, warmth: 2, dark: -2 }],
  [/revenge|murder|serial killer|gore|slasher/, { dark: 2, tension: 1, light: -2 }], [/dystopia|post-apocalyptic/, { dark: 2, spectacle: 1, light: -1 }],
  [/time (travel|loop)|parallel|nonlinear|plot twist|dream/, { complex: 2, novelty: 2 }], [/philosoph|existential|surreal/, { depth: 2, complex: 2, novelty: 2 }],
  [/grief|loss|death of|terminal|suicide|depression/, { light: -2, depth: 2, warmth: 1 }], [/superhero|space|epic|battle/, { spectacle: 2, energy: 1 }],
  [/satire|parody|dark comedy|black comedy/, { humor: 2, complex: 1 }], [/slow cinema|contemplative/, { energy: -3, depth: 1 }], [/heist|chase|martial arts/, { energy: 2 }]];
function fromTmdb(m, trend) {
  const g = (m.genre_ids || (m.genres || []).map(x => x.id)).map(i => GID[i]).filter(Boolean);
  const x = FEATS.map((_, i) => g.length ? g.reduce((s, k) => s + BASE[k][i], 0) / g.length : 5);
  const kw = ((m.keywords && (m.keywords.keywords || m.keywords.results)) || []).map(k => k.name.toLowerCase()).join('|');
  for (const [re, d] of WORDS) if (re.test(kw)) for (const f in d) x[FI[f]] = clamp(x[FI[f]] + d[f], 0, 10);
  if (m.original_language && !['en', 'ru'].includes(m.original_language)) g.push('foreign');
  const year = +(m.release_date || '').slice(0, 4) || 0;
  if (year && year < 1980) g.push('classic');
  /* age: 0 только для семейных и анимации; для остальных уточняй сертификацию через release_dates */
  return { id: m.id, ru: m.title, en: m.original_title, year, date: m.release_date, min: m.runtime || null, age: g.includes('family') ? 6 : 16, g, x, vote: m.vote_average, votes: m.vote_count, trend, poster: m.poster_path };
}
/* Четыре корзины кандидатов вместо одного запроса: точные, свежие, недооценённые, широкие */
function tmdbPlan(p, mood, ctx = {}) {
  const T = target(p, mood, ctx);
  const best = Object.entries(BASE).map(([g, x]) => [g, moodFit(T, x) - .9 * over(T, x)]).sort((a, b) => b[1] - a[1]);
  const base = { language: 'ru-RU', include_adult: false }, max = { short: 100, normal: 130 }[mood.time];
  if (max) base['with_runtime.lte'] = max;
  if (mood.company === 'kids') { base.certification_country = 'US'; base['certification.lte'] = 'PG'; }
  const without = [...(mood.veto || []).flatMap(v => ({ scary: [27], anim: [16] }[v] || [])), ...(mood.company === 'kids' ? [27, 53] : [])];
  if (without.length) base.without_genres = without.join(',');
  const ids = n => best.slice(0, n).map(([g]) => IDG[g]).join('|');
  const from = new Date((ctx.now || Date.now()) - 540 * DAY).toISOString().slice(0, 10);
  return [
    { bucket: 'точные', path: '/discover/movie', q: { ...base, with_genres: ids(3), sort_by: 'vote_average.desc', 'vote_count.gte': 1000 }, pages: 4 },
    { bucket: 'свежие', path: '/discover/movie', q: { ...base, with_genres: ids(5), sort_by: 'popularity.desc', 'primary_release_date.gte': from, 'vote_count.gte': 50 }, pages: 3 },
    { bucket: 'недооценённые', path: '/discover/movie', q: { ...base, with_genres: ids(4), sort_by: 'vote_average.desc', 'vote_count.gte': 150, 'vote_count.lte': 1500 }, pages: 3 },
    { bucket: 'тренд дня', path: '/trending/movie/day', q: { language: 'ru-RU' }, pages: 1 },
    { bucket: 'тренд недели', path: '/trending/movie/week', q: { language: 'ru-RU' }, pages: 1 }
  ];
}

const api = { TRAITS, TI, ITEMS, FEATS, FNAMES, FI, GOALS, COMPANY, VETO, RATE, PHI, K, FACTORS, TASTE, newProfile, age, nextItem, answerTrait, sure, traitQuota, FIRST_RUN, temperament, tellType, refit, target, moodFit, archetypes, personaFit, trendScore, trendClimate, posterior, recommend, allowed, nextFine, FINE, love, explain, rate, remember, usual, memory, tmdbPlan, fromTmdb, _: { chol, rng, gauss, priorCov, observe, phi, dot, mv, priorW } };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WatchMood = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
