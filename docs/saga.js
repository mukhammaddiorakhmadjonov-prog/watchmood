/* Хронология: вселенные, приквелы и спин-оффы. В TMDB есть только прямые части одной серии, а ответвлений нет,
   поэтому известные вселенные записаны здесь вручную: оригинальное название и год. Номера приложение находит само через поиск TMDB.
   # название   = основная линия   < приквелы   > спин-офф   ~ продолжение   ^ перезапуск   * другой формат (фильм у сериала и наоборот)
   Строка: название|год, у сериала в конце |tv. Порядок строк примерно повторяет ход истории */
(function (root) {
'use strict';
const TEXT = `
# Волшебный мир / Wizarding World
< Фантастические твари / Fantastic Beasts
Fantastic Beasts and Where to Find Them|2016
Fantastic Beasts: The Crimes of Grindelwald|2018
Fantastic Beasts: The Secrets of Dumbledore|2022
= Гарри Поттер / Harry Potter
Harry Potter and the Philosopher's Stone|2001
Harry Potter and the Chamber of Secrets|2002
Harry Potter and the Prisoner of Azkaban|2004
Harry Potter and the Goblet of Fire|2005
Harry Potter and the Order of the Phoenix|2007
Harry Potter and the Half-Blood Prince|2009
Harry Potter and the Deathly Hallows: Part 1|2010
Harry Potter and the Deathly Hallows: Part 2|2011
# Средиземье / Middle-earth
< Кольца власти / The Rings of Power
The Lord of the Rings: The Rings of Power|2022|tv
< Война рохирримов / The War of the Rohirrim
The Lord of the Rings: The War of the Rohirrim|2024
< Хоббит / The Hobbit
The Hobbit: An Unexpected Journey|2012
The Hobbit: The Desolation of Smaug|2013
The Hobbit: The Battle of the Five Armies|2014
= Властелин колец / The Lord of the Rings
The Lord of the Rings: The Fellowship of the Ring|2001
The Lord of the Rings: The Two Towers|2002
The Lord of the Rings: The Return of the King|2003
# Звёздные войны / Star Wars
< Приквелы / Prequels
Star Wars: Episode I - The Phantom Menace|1999
Star Wars: Episode II - Attack of the Clones|2002
Star Wars: The Clone Wars|2008|tv
Star Wars: Episode III - Revenge of the Sith|2005
> Спин-оффы / Spin-offs
Solo: A Star Wars Story|2018
Obi-Wan Kenobi|2022|tv
Andor|2022|tv
Rogue One: A Star Wars Story|2016
= Основная трилогия / Original trilogy
Star Wars|1977
The Empire Strikes Back|1980
Return of the Jedi|1983
> Сериалы / Series
The Mandalorian|2019|tv
The Book of Boba Fett|2021|tv
Ahsoka|2023|tv
~ Новая трилогия / Sequel trilogy
Star Wars: The Force Awakens|2015
Star Wars: The Last Jedi|2017
Star Wars: The Rise of Skywalker|2019
# Киновселенная Marvel / Marvel Cinematic Universe
= Сага бесконечности / The Infinity Saga
Iron Man|2008
The Incredible Hulk|2008
Iron Man 2|2010
Thor|2011
Captain America: The First Avenger|2011
The Avengers|2012
Iron Man 3|2013
Thor: The Dark World|2013
Captain America: The Winter Soldier|2014
Guardians of the Galaxy|2014
Avengers: Age of Ultron|2015
Ant-Man|2015
Captain America: Civil War|2016
Doctor Strange|2016
Guardians of the Galaxy Vol. 2|2017
Spider-Man: Homecoming|2017
Thor: Ragnarok|2017
Black Panther|2018
Avengers: Infinity War|2018
Ant-Man and the Wasp|2018
Captain Marvel|2019
Avengers: Endgame|2019
Spider-Man: Far From Home|2019
= Сага мультивселенной / The Multiverse Saga
Black Widow|2021
Shang-Chi and the Legend of the Ten Rings|2021
Eternals|2021
Spider-Man: No Way Home|2021
Doctor Strange in the Multiverse of Madness|2022
Thor: Love and Thunder|2022
Black Panther: Wakanda Forever|2022
Ant-Man and the Wasp: Quantumania|2023
Guardians of the Galaxy Vol. 3|2023
The Marvels|2023
Deadpool & Wolverine|2024
Captain America: Brave New World|2025
Thunderbolts*|2025
The Fantastic 4: First Steps|2025
> Сериалы / Series
WandaVision|2021|tv
The Falcon and the Winter Soldier|2021|tv
Loki|2021|tv
Hawkeye|2021|tv
Moon Knight|2022|tv
Ms. Marvel|2022|tv
She-Hulk: Attorney at Law|2022|tv
Secret Invasion|2023|tv
Echo|2024|tv
Agatha All Along|2024|tv
Daredevil: Born Again|2025|tv
# Расширенная вселенная DC / DC Extended Universe
= Фильмы / Films
Man of Steel|2013
Batman v Superman: Dawn of Justice|2016
Suicide Squad|2016
Wonder Woman|2017
Justice League|2017
Zack Snyder's Justice League|2021
Aquaman|2018
Shazam!|2019
Birds of Prey (and the Fantabulous Emancipation of One Harley Quinn)|2020
Wonder Woman 1984|2020
The Suicide Squad|2021
Black Adam|2022
Shazam! Fury of the Gods|2023
The Flash|2023
Blue Beetle|2023
Aquaman and the Lost Kingdom|2023
> Миротворец / Peacemaker
Peacemaker|2022|tv
# Бэтмен Мэтта Ривза / The Batman
= Фильм / Film
The Batman|2022
> Пингвин / The Penguin
The Penguin|2024|tv
# Люди Икс / X-Men
< Приквелы / Prequels
X-Men: First Class|2011
X-Men: Days of Future Past|2014
X-Men: Apocalypse|2016
Dark Phoenix|2019
= Основная линия / Main line
X-Men|2000
X2|2003
X-Men: The Last Stand|2006
> Росомаха / Wolverine
X-Men Origins: Wolverine|2009
The Wolverine|2013
Logan|2017
> Дэдпул / Deadpool
Deadpool|2016
Deadpool 2|2018
Deadpool & Wolverine|2024
> Новые мутанты / The New Mutants
The New Mutants|2020
# Джентльмены / The Gentlemen
= Фильм / Film
The Gentlemen|2020
> Сериал / Series
The Gentlemen|2024|tv
# Гадкий я / Despicable Me
< Миньоны / Minions
Minions|2015
Minions: The Rise of Gru|2022
= Гадкий я / Despicable Me
Despicable Me|2010
Despicable Me 2|2013
Despicable Me 3|2017
Despicable Me 4|2024
# Шрек / Shrek
= Шрек / Shrek
Shrek|2001
Shrek 2|2004
Shrek the Third|2007
Shrek Forever After|2010
> Кот в сапогах / Puss in Boots
Puss in Boots|2011
Puss in Boots: The Last Wish|2022
# Мадагаскар / Madagascar
= Мадагаскар / Madagascar
Madagascar|2005
Madagascar: Escape 2 Africa|2008
Madagascar 3: Europe's Most Wanted|2012
> Пингвины Мадагаскара / Penguins of Madagascar
Penguins of Madagascar|2014
# Тачки / Cars
= Тачки / Cars
Cars|2006
Cars 2|2011
Cars 3|2017
> Самолёты / Planes
Planes|2013
Planes: Fire & Rescue|2014
# История игрушек / Toy Story
= История игрушек / Toy Story
Toy Story|1995
Toy Story 2|1999
Toy Story 3|2010
Toy Story 4|2019
> Базз Лайтер / Lightyear
Lightyear|2022
# Как приручить дракона / How to Train Your Dragon
= Мультфильмы / Animated films
How to Train Your Dragon|2010
How to Train Your Dragon 2|2014
How to Train Your Dragon: The Hidden World|2019
> Сериал / Series
DreamWorks Dragons|2012|tv
^ Игровая версия / Live action
How to Train Your Dragon|2025
# Форсаж / Fast & Furious
= Форсаж / Fast & Furious
The Fast and the Furious|2001
2 Fast 2 Furious|2003
Fast & Furious|2009
Fast Five|2011
Fast & Furious 6|2013
The Fast and the Furious: Tokyo Drift|2006
Furious 7|2015
The Fate of the Furious|2017
F9|2021
Fast X|2023
> Хоббс и Шоу / Hobbs & Shaw
Fast & Furious Presents: Hobbs & Shaw|2019
# Джон Уик / John Wick
< Континенталь / The Continental
The Continental: From the World of John Wick|2023|tv
= Джон Уик / John Wick
John Wick|2014
John Wick: Chapter 2|2017
John Wick: Chapter 3 - Parabellum|2019
> Балерина / Ballerina
Ballerina|2025
= Джон Уик / John Wick
John Wick: Chapter 4|2023
# Вселенная «Заклятия» / The Conjuring Universe
< Монахиня / The Nun
The Nun|2018
The Nun II|2023
< Проклятие Аннабель / Annabelle
Annabelle: Creation|2017
Annabelle|2014
Annabelle Comes Home|2019
= Заклятие / The Conjuring
The Conjuring|2013
The Conjuring 2|2016
The Conjuring: The Devil Made Me Do It|2021
The Conjuring: Last Rites|2025
# Чужой и Хищник / Alien and Predator
< Прометей / Prometheus
Prometheus|2012
Alien: Covenant|2017
= Чужой / Alien
Alien|1979
> Чужой: Ромул / Alien: Romulus
Alien: Romulus|2024
= Чужой / Alien
Aliens|1986
Alien³|1992
Alien Resurrection|1997
> Чужой против Хищника / Alien vs. Predator
AVP: Alien vs. Predator|2004
Aliens vs Predator: Requiem|2007
> Хищник / Predator
Prey|2022
Predator|1987
Predator 2|1990
Predators|2010
The Predator|2018
# Безумный Макс / Mad Max
= Безумный Макс / Mad Max
Mad Max|1979
Mad Max 2|1981
Mad Max Beyond Thunderdome|1985
< Фуриоса / Furiosa
Furiosa: A Mad Max Saga|2024
^ Дорога ярости / Fury Road
Mad Max: Fury Road|2015
# Голодные игры / The Hunger Games
< Баллада о змеях и певчих птицах / The Ballad of Songbirds & Snakes
The Hunger Games: The Ballad of Songbirds & Snakes|2023
= Голодные игры / The Hunger Games
The Hunger Games|2012
The Hunger Games: Catching Fire|2013
The Hunger Games: Mockingjay - Part 1|2014
The Hunger Games: Mockingjay - Part 2|2015
# Рокки и Крид / Rocky and Creed
= Рокки / Rocky
Rocky|1976
Rocky II|1979
Rocky III|1982
Rocky IV|1985
Rocky V|1990
Rocky Balboa|2006
> Крид / Creed
Creed|2015
Creed II|2018
Creed III|2023
# Друзья Оушена / Ocean's
= Оушен / Ocean's
Ocean's Eleven|2001
Ocean's Twelve|2004
Ocean's Thirteen|2007
> Восемь подруг Оушена / Ocean's Eight
Ocean's Eight|2018
# Трансформеры / Transformers
< Бамблби / Bumblebee
Bumblebee|2018
Transformers: Rise of the Beasts|2023
= Трансформеры / Transformers
Transformers|2007
Transformers: Revenge of the Fallen|2009
Transformers: Dark of the Moon|2011
Transformers: Age of Extinction|2014
Transformers: The Last Knight|2017
# Кингсман / Kingsman
< Начало / The King's Man
The King's Man|2021
= Кингсман / Kingsman
Kingsman: The Secret Service|2015
Kingsman: The Golden Circle|2017
# Монстровселенная / MonsterVerse
< Конг / Kong
Kong: Skull Island|2017
= Годзилла / Godzilla
Godzilla|2014
> Монарх / Monarch
Monarch: Legacy of Monsters|2023|tv
= Годзилла / Godzilla
Godzilla: King of the Monsters|2019
Godzilla vs. Kong|2021
Godzilla x Kong: The New Empire|2024
# Терминатор / Terminator
= Терминатор / Terminator
The Terminator|1984
Terminator 2: Judgment Day|1991
Terminator 3: Rise of the Machines|2003
Terminator Salvation|2009
> Хроники Сары Коннор / The Sarah Connor Chronicles
Terminator: The Sarah Connor Chronicles|2008|tv
^ Другие линии / Other timelines
Terminator Genisys|2015
Terminator: Dark Fate|2019
# Мумия / The Mummy
= Мумия / The Mummy
The Mummy|1999
The Mummy Returns|2001
The Mummy: Tomb of the Dragon Emperor|2008
> Царь скорпионов / The Scorpion King
The Scorpion King|2002
# Люди в чёрном / Men in Black
= Люди в чёрном / Men in Black
Men in Black|1997
Men in Black II|2002
Men in Black 3|2012
> Интернэшнл / International
Men in Black: International|2019
# Тихое место / A Quiet Place
< День первый / Day One
A Quiet Place: Day One|2024
= Тихое место / A Quiet Place
A Quiet Place|2018
A Quiet Place Part II|2021
# Планета обезьян / Planet of the Apes
< Новая серия / Reboot series
Rise of the Planet of the Apes|2011
Dawn of the Planet of the Apes|2014
War for the Planet of the Apes|2017
Kingdom of the Planet of the Apes|2024
= Классическая серия / Original series
Planet of the Apes|1968
Beneath the Planet of the Apes|1970
Escape from the Planet of the Apes|1971
Conquest of the Planet of the Apes|1972
Battle for the Planet of the Apes|1973
^ Версия Тима Бёртона / Tim Burton's version
Planet of the Apes|2001
# Парк юрского периода / Jurassic Park
= Парк юрского периода / Jurassic Park
Jurassic Park|1993
The Lost World: Jurassic Park|1997
Jurassic Park III|2001
~ Мир юрского периода / Jurassic World
Jurassic World|2015
Jurassic World: Fallen Kingdom|2018
Jurassic World Dominion|2022
Jurassic World Rebirth|2025
# Матрица / The Matrix
< Аниматрица / The Animatrix
The Animatrix|2003
= Матрица / The Matrix
The Matrix|1999
The Matrix Reloaded|2003
The Matrix Revolutions|2003
The Matrix Resurrections|2021
# Дюна / Dune
< Пророчество / Prophecy
Dune: Prophecy|2024|tv
= Фильмы / Films
Dune|2021
Dune: Part Two|2024
# Карате-пацан / The Karate Kid
= Фильмы / Films
The Karate Kid|1984
The Karate Kid Part II|1986
The Karate Kid Part III|1989
~ Кобра Кай / Cobra Kai
Cobra Kai|2018|tv
Karate Kid: Legends|2025
# Реальные упыри / What We Do in the Shadows
= Фильм / Film
What We Do in the Shadows|2014
> Сериал / Series
What We Do in the Shadows|2019|tv
# Фарго / Fargo
= Фильм / Film
Fargo|1996
> Сериал / Series
Fargo|2014|tv
# Во все тяжкие / Breaking Bad
< Лучше звоните Солу / Better Call Saul
Better Call Saul|2015|tv
= Во все тяжкие / Breaking Bad
Breaking Bad|2008|tv
~ Путь / El Camino
El Camino: A Breaking Bad Movie|2019
# Вестерос / Westeros
< Дом дракона / House of the Dragon
House of the Dragon|2022|tv
< Рыцарь Семи Королевств / A Knight of the Seven Kingdoms
A Knight of the Seven Kingdoms|2026|tv
= Игра престолов / Game of Thrones
Game of Thrones|2011|tv
# Теория большого взрыва / The Big Bang Theory
< Детство Шелдона / Young Sheldon
Young Sheldon|2017|tv
Georgie & Mandy's First Marriage|2024|tv
= Теория большого взрыва / The Big Bang Theory
The Big Bang Theory|2007|tv
# Друзья / Friends
= Друзья / Friends
Friends|1994|tv
> Джоуи / Joey
Joey|2004|tv
# Ходячие мертвецы / The Walking Dead
< Бойтесь ходячих мертвецов / Fear the Walking Dead
Fear the Walking Dead|2015|tv
= Ходячие мертвецы / The Walking Dead
The Walking Dead|2010|tv
> Спин-оффы / Spin-offs
The Walking Dead: World Beyond|2020|tv
Tales of the Walking Dead|2022|tv
The Walking Dead: Dead City|2023|tv
The Walking Dead: Daryl Dixon|2023|tv
The Walking Dead: The Ones Who Live|2024|tv
# Дневники вампира / The Vampire Diaries
= Дневники вампира / The Vampire Diaries
The Vampire Diaries|2009|tv
> Первородные / The Originals
The Originals|2013|tv
> Наследие / Legacies
Legacies|2018|tv
# Йеллоустоун / Yellowstone
< Приквелы / Prequels
1883|2021|tv
1923|2022|tv
= Йеллоустоун / Yellowstone
Yellowstone|2018|tv
# Пацаны / The Boys
= Пацаны / The Boys
The Boys|2019|tv
> Поколение «Ви» / Gen V
Gen V|2023|tv
> Дьявольские истории / Diabolical
The Boys Presents: Diabolical|2022|tv
# Декстер / Dexter
< Первородный грех / Original Sin
Dexter: Original Sin|2024|tv
= Декстер / Dexter
Dexter|2006|tv
~ Продолжения / Sequels
Dexter: New Blood|2021|tv
Dexter: Resurrection|2025|tv
# Бумажный дом / Money Heist
< Берлин / Berlin
Berlín|2023|tv
= Бумажный дом / Money Heist
La casa de papel|2017|tv
# Нарко / Narcos
= Нарко / Narcos
Narcos|2015|tv
> Мексика / Mexico
Narcos: Mexico|2018|tv
# Ведьмак / The Witcher
< Происхождение / Blood Origin
The Witcher: Blood Origin|2022|tv
< Кошмар волка / Nightmare of the Wolf
The Witcher: Nightmare of the Wolf|2021
= Ведьмак / The Witcher
The Witcher|2019|tv
# Викинги / Vikings
= Викинги / Vikings
Vikings|2013|tv
~ Вальхалла / Valhalla
Vikings: Valhalla|2022|tv
# Анатомия страсти / Grey's Anatomy
= Анатомия страсти / Grey's Anatomy
Grey's Anatomy|2005|tv
> Частная практика / Private Practice
Private Practice|2007|tv
> Пожарная часть 19 / Station 19
Station 19|2018|tv
# Баффи / Buffy
= Баффи / Buffy
Buffy the Vampire Slayer|1997|tv
> Ангел / Angel
Angel|1999|tv
# Доктор Кто / Doctor Who
= Доктор Кто / Doctor Who
Doctor Who|2005|tv
> Торчвуд / Torchwood
Torchwood|2006|tv
> Приключения Сары Джейн / The Sarah Jane Adventures
The Sarah Jane Adventures|2007|tv
# Хорошая жена / The Good Wife
= Хорошая жена / The Good Wife
The Good Wife|2009|tv
> Хорошая борьба / The Good Fight
The Good Fight|2017|tv
> Элсбет / Elsbeth
Elsbeth|2024|tv
# Как я встретил вашу маму / How I Met Your Mother
= Как я встретил вашу маму / How I Met Your Mother
How I Met Your Mother|2005|tv
> Как я встретила вашего папу / How I Met Your Father
How I Met Your Father|2022|tv
# Форс-мажоры / Suits
= Форс-мажоры / Suits
Suits|2011|tv
> Пирсон / Pearson
Pearson|2019|tv
> Лос-Анджелес / Suits LA
Suits LA|2025|tv
# Вселенная «Стрелы» / Arrowverse
= Стрела / Arrow
Arrow|2012|tv
> Спин-оффы / Spin-offs
The Flash|2014|tv
Supergirl|2015|tv
DC's Legends of Tomorrow|2016|tv
Batwoman|2019|tv
# Звёздные врата / Stargate
= Фильм / Film
Stargate|1994
~ Сериалы / Series
Stargate SG-1|1997|tv
Stargate Atlantis|2004|tv
Stargate Universe|2009|tv
# Звёздный крейсер «Галактика» / Battlestar Galactica
< Каприка / Caprica
Caprica|2010|tv
= Звёздный крейсер «Галактика» / Battlestar Galactica
Battlestar Galactica|2004|tv
# Психо / Psycho
< Мотель Бейтсов / Bates Motel
Bates Motel|2013|tv
= Фильм / Film
Psycho|1960
# Ганнибал Лектер / Hannibal Lecter
< Приквелы / Prequels
Hannibal Rising|2007
Red Dragon|2002
= Молчание ягнят / The Silence of the Lambs
The Silence of the Lambs|1991
Hannibal|2001
^ Сериал / Series
Hannibal|2013|tv
# Бриджертоны / Bridgerton
< Королева Шарлотта / Queen Charlotte
Queen Charlotte: A Bridgerton Story|2023|tv
= Бриджертоны / Bridgerton
Bridgerton|2020|tv
`;
const KIND = { '=': 'main', '<': 'pre', '>': 'spin', '~': 'next', '^': 're' };
const key = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9а-яё]+/g, '');
let all = null;
function sagas() {
  if (all) return all; all = []; let S, B; const two = s => { const [ru, en] = s.split(' / '); return { ru, en: en || ru }; };
  for (const l of TEXT.split('\n')) { if (!l.trim()) continue; const c = l[0];
    if (c === '#') all.push(S = { id: all.length, name: two(l.slice(2)), parts: [] }); else if (KIND[c] && l[1] === ' ') S.parts.push(B = { kind: KIND[c], name: two(l.slice(2)), items: [] });
    else { const [t, y, tv] = l.split('|'); B.items.push({ t, y: +y, tv: tv === 'tv', k: key(t) }); } }
  return all;
}
const same = (i, o, y, tv) => i.tv === tv && i.k === key(o) && (!y || Math.abs(i.y - y) <= 1);
const find = (o, y, tv) => sagas().find(s => s.parts.some(p => p.items.some(i => same(i, o, y, tv)))) || null;
/* Нужная запись среди ответов поиска: совпало название и год, при равенстве та, которую знают лучше */
const choose = (i, L) => L.filter(m => (key(m.original_title) === i.k || key(m.title) === i.k) && Math.abs(+(m.release_date || '').slice(0, 4) - i.y) <= 1).sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))[0] || null;
const api = { sagas, find, choose, key };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WMSaga = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
