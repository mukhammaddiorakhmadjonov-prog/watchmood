/* Сообщения бота на трёх языках */
export const LANGS = ['ru', 'uz', 'en'];
export const langOf = (saved, code) => LANGS.includes(saved) ? saved : code === 'uz' ? 'uz' : !code || ['ru', 'be', 'kk', 'ky', 'tg', 'uk', 'hy', 'az'].includes(String(code).slice(0, 2)) ? 'ru' : 'en';
export const TEXT = {
  ru: { open: 'Открыть WatchMood', diary: 'Открыть дневник', other: 'Подобрать другой',
    hi: 'Привет! Я подбираю фильм под твой характер и сегодняшнее настроение и веду твой кинодневник.\n\nПри первом запуске будет 25 быстрых вопросов о тебе. Это один раз, дальше я тебя помню.', live: 'Подбор и дневник живут в приложении, открывай.',
    hit: 'В точку', no: 'Не моё', later: 'Хороший, но не под настроение', skip: 'Не посмотрел',
    ask: t => `Как тебе «${t}»?`, skipped: t => `«${t}» подождёт. В дневник не добавил.`, saved: t => `Запомнил, «${t}» уже в дневнике. Какая оценка?`, rated: (t, n) => `«${t}»: ${n}/10. Отзыв можно добавить в дневнике.`,
    payTitle: 'Поддержать WatchMood', payAbout: 'Добровольный донат. Приложение бесплатное, донат ничего не открывает.', payBad: 'Не получилось. Открой приложение и выбери сумму заново.', thanks: n => `Спасибо за поддержку! Получил ${n} ⭐. Если передумаешь, вернуть можно командой /paysupport в течение 21 дня.`,
    refundPick: 'Какой донат вернуть? Звёзды придут обратно на твой баланс.', refundNone: 'Донатов за последний 21 день не нашёл, возвращать нечего.', refunded: n => `Вернул ${n} ⭐.`, refundFail: 'Вернуть не получилось. Попробуй ещё раз позже через /paysupport.',
    terms: 'Условия\n\nWatchMood бесплатный. Донат добровольный и не открывает никаких функций.\n\nВернуть донат можно в течение 21 дня командой /paysupport. Вопросы по донатам решает этот бот, поддержка Telegram здесь не поможет.\n\nЗапись о платеже (твой номер в Telegram, сумма, дата) хранится для возвратов, даже если удалить остальные данные.', cmd: { start: 'Открыть WatchMood', paysupport: 'Вернуть донат', terms: 'Условия' },
    about: 'Подберу фильм под твой характер и настроение и сохраню всё, что ты посмотрел.' },
  uz: { open: 'WatchMoodni ochish', diary: 'Kundalikni ochish', other: 'Boshqasini tanlash',
    hi: 'Salom! Fe’lingiz va bugungi kayfiyatingizga mos film tanlayman va kinokundaligingizni yuritaman.\n\nBirinchi marta siz haqingizda 25 ta tezkor savol bo‘ladi. Bu faqat bir marta, keyin sizni eslab qolaman.', live: 'Tanlov va kundalik ilovada, oching.',
    hit: 'Ayni muddao', no: 'Menga mos emas', later: 'Yaxshi, lekin kayfiyatga mos emas', skip: 'Ko‘rmadim',
    ask: t => `«${t}» sizga yoqdimi?`, skipped: t => `«${t}» kutib turadi. Kundalikka qo‘shmadim.`, saved: t => `Esladim, «${t}» kundalikda. Necha baho qo‘yasiz?`, rated: (t, n) => `«${t}»: ${n}/10. Sharhni kundalikda qo‘shsangiz bo‘ladi.`,
    payTitle: 'WatchMoodni qo‘llash', payAbout: 'Ixtiyoriy donat. Ilova bepul, donat hech narsa ochmaydi.', payBad: 'Bo‘lmadi. Ilovani ochib, summani qayta tanlang.', thanks: n => `Qo‘llab-quvvatlaganingiz uchun rahmat! ${n} ⭐ oldim. Fikringiz o‘zgarsa, 21 kun ichida /paysupport orqali qaytarish mumkin.`,
    refundPick: 'Qaysi donatni qaytaramiz? Yulduzlar balansingizga qaytadi.', refundNone: 'So‘nggi 21 kunda donat topilmadi, qaytaradigan narsa yo‘q.', refunded: n => `${n} ⭐ qaytarildi.`, refundFail: 'Qaytarib bo‘lmadi. Keyinroq /paysupport orqali qayta urinib ko‘ring.',
    terms: 'Shartlar\n\nWatchMood bepul. Donat ixtiyoriy va hech qanday funksiyani ochmaydi.\n\nDonatni 21 kun ichida /paysupport buyrug‘i bilan qaytarish mumkin. Donat bo‘yicha savollarni shu bot hal qiladi, Telegram yordam xizmati bu yerda yordam bera olmaydi.\n\nTo‘lov yozuvi (Telegramdagi raqamingiz, summa, sana) boshqa ma’lumotlarni o‘chirsangiz ham qaytarish uchun saqlanadi.', cmd: { start: 'WatchMoodni ochish', paysupport: 'Donatni qaytarish', terms: 'Shartlar' },
    about: 'Fe’lingiz va kayfiyatingizga mos film tanlayman va ko‘rgan filmlaringizni saqlayman.' },
  en: { open: 'Open WatchMood', diary: 'Open the diary', other: 'Find another one',
    hi: 'Hi! I pick films for your character and tonight’s mood, and keep your film diary.\n\nThe first time there are 25 quick questions about you. Just once, then I remember you.', live: 'Picks and the diary live in the app, open it.',
    hit: 'Spot on', no: 'Not for me', later: 'Good, but wrong mood', skip: 'Did not watch',
    ask: t => `How was “${t}”?`, skipped: t => `“${t}” can wait. Not added to the diary.`, saved: t => `Got it, “${t}” is in your diary. Your rating?`, rated: (t, n) => `“${t}”: ${n}/10. You can add a review in the diary.`,
    payTitle: 'Support WatchMood', payAbout: 'A voluntary donation. The app is free and a donation unlocks nothing.', payBad: 'That did not work. Open the app and choose an amount again.', thanks: n => `Thank you for your support! Received ${n} ⭐. If you change your mind, use /paysupport within 21 days for a refund.`,
    refundPick: 'Which donation should I refund? The Stars go back to your balance.', refundNone: 'No donations in the last 21 days, nothing to refund.', refunded: n => `Refunded ${n} ⭐.`, refundFail: 'The refund failed. Please try /paysupport again later.',
    terms: 'Terms\n\nWatchMood is free. Donations are voluntary and unlock no features.\n\nYou can refund a donation within 21 days with /paysupport. This bot handles donation questions, Telegram support cannot help with them.\n\nThe payment record (your Telegram ID, amount, date) is kept for refunds even if you delete your other data.', cmd: { start: 'Open WatchMood', paysupport: 'Refund a donation', terms: 'Terms' },
    about: 'I pick films for your character and mood, and remember everything you have watched.' }
};
