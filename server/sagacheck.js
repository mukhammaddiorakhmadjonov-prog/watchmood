/* Проверка таблицы хронологии на настоящей базе TMDB: /setup?saga=0…; за раз не больше 40 запросов. Показываем только то, что не нашлось */
import '../docs/saga.js';
export async function sagaCheck(env, page) {
  const S = globalThis.WMSaga, A = S.sagas().flatMap(s => s.parts.flatMap(p => p.items.map(i => ({ ...i, s: s.name.ru })))), L = A.slice(page * 40, page * 40 + 40), out = [];
  await Promise.all(L.map(async i => {
    const r = await fetch(`https://api.themoviedb.org/3/search/${i.tv ? 'tv' : 'movie'}?${new URLSearchParams({ query: i.t, language: 'ru-RU', include_adult: 'false', [i.tv ? 'first_air_date_year' : 'primary_release_year']: i.y })}`, { headers: { Authorization: `Bearer ${env.TMDB_TOKEN}`, Accept: 'application/json' } }).then(r => r.json()).catch(() => ({}));
    const R = (r.results || []).map(m => i.tv ? { ...m, title: m.name, original_title: m.original_name, release_date: m.first_air_date } : m);
    if (!S.choose(i, R)) out.push(`${i.s}: ${i.t} (${i.y}${i.tv ? ', сериал' : ''}) → ${R.slice(0, 2).map(m => `${m.original_title} ${String(m.release_date || '').slice(0, 4)}`).join('; ') || 'пусто'}`);
  }));
  return ['', `Хронология, всего ${A.length}, проверено ${L.length}, не нашлось ${out.length}`, ...out];
}
