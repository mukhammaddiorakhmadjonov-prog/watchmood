/* Сообщения бота на трёх языках */
export const LANGS = ['ru', 'uz', 'en'];
export const langOf = (saved, code) => LANGS.includes(saved) ? saved : code === 'uz' ? 'uz' : !code || ['ru', 'be', 'kk', 'ky', 'tg', 'uk', 'hy', 'az'].includes(String(code).slice(0, 2)) ? 'ru' : 'en';
export const TEXT = {
  ru: { open: 'Открыть WatchMood', diary: 'Открыть дневник', other: 'Подобрать другой',
    hi: 'Привет! Я подбираю фильм под твой характер и сегодняшнее настроение и веду твой кинодневник.\n\nПри первом запуске будет 25 быстрых вопросов о тебе. Это один раз, дальше я тебя помню.', live: 'Подбор и дневник живут в приложении, открывай.',
    hit: 'В точку', no: 'Не моё', later: 'Хороший, но не под настроение', skip: 'Не посмотрел',
    ask: t => `Как тебе «${t}»?`, skipped: t => `«${t}» подождёт. В дневник не добавил.`, saved: t => `Запомнил, «${t}» уже в дневнике. Какая оценка?`, rated: (t, n) => `«${t}»: ${n}/10. Отзыв можно добавить в дневнике.`,
    about: 'Подберу фильм под твой характер и настроение и сохраню всё, что ты посмотрел.' },
  uz: { open: 'WatchMoodni ochish', diary: 'Kundalikni ochish', other: 'Boshqasini tanlash',
    hi: 'Salom! Fe’lingiz va bugungi kayfiyatingizga mos film tanlayman va kinokundaligingizni yuritaman.\n\nBirinchi marta siz haqingizda 25 ta tezkor savol bo‘ladi. Bu faqat bir marta, keyin sizni eslab qolaman.', live: 'Tanlov va kundalik ilovada, oching.',
    hit: 'Ayni muddao', no: 'Menga mos emas', later: 'Yaxshi, lekin kayfiyatga mos emas', skip: 'Ko‘rmadim',
    ask: t => `«${t}» sizga yoqdimi?`, skipped: t => `«${t}» kutib turadi. Kundalikka qo‘shmadim.`, saved: t => `Esladim, «${t}» kundalikda. Necha baho qo‘yasiz?`, rated: (t, n) => `«${t}»: ${n}/10. Sharhni kundalikda qo‘shsangiz bo‘ladi.`,
    about: 'Fe’lingiz va kayfiyatingizga mos film tanlayman va ko‘rgan filmlaringizni saqlayman.' },
  en: { open: 'Open WatchMood', diary: 'Open the diary', other: 'Find another one',
    hi: 'Hi! I pick films for your character and tonight’s mood, and keep your film diary.\n\nThe first time there are 25 quick questions about you. Just once, then I remember you.', live: 'Picks and the diary live in the app, open it.',
    hit: 'Spot on', no: 'Not for me', later: 'Good, but wrong mood', skip: 'Did not watch',
    ask: t => `How was “${t}”?`, skipped: t => `“${t}” can wait. Not added to the diary.`, saved: t => `Got it, “${t}” is in your diary. Your rating?`, rated: (t, n) => `“${t}”: ${n}/10. You can add a review in the diary.`,
    about: 'I pick films for your character and mood, and remember everything you have watched.' }
};
