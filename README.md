# WatchMood

Мини-приложение и бот Telegram: подбирает фильм под характер и настроение и ведёт кинодневник. Бот: [@watchmood_app_bot](https://t.me/watchmood_app_bot).

- `docs/` фронтенд, публикуется на GitHub Pages. `engine.js` содержит весь алгоритм, `config.js` адрес сервера.
- `server/worker.js` сервер на Cloudflare Workers с базой D1: вход, хранение, запросы к TMDB, бот.
- `test/` проверка сервера без интернета: `npm test` (Node 22+).

## Запуск
1. GitHub: Settings → Pages → Deploy from a branch → `main`, папка `/docs`.
2. Cloudflare: Workers & Pages → Create application → GitHub → `watchmood`. Имя Worker `watchmood`, команда загрузки (Deploy command) `npm run deploy`.
3. В Settings → Build → Variables and secrets добавить секреты `BOT_TOKEN` (от @BotFather) и `TMDB_TOKEN` (API Read Access Token). В репозиторий их не записывать.
4. Вписать адрес Worker в `docs/config.js`.
5. Открыть `https://адрес-worker/setup`: проверит ключи и настроит бота.

This product uses the TMDB API but is not endorsed or certified by TMDB.
