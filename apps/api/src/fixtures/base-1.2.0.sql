-- Lo que la 1.2.0 (migraciones 0000 a 0023) guarda además de lo de `base-f6.sql`, que va antes. Con las mismas
-- horas: el 23 de diciembre de 2026 a las 10:00 UTC es 1798020000000.

update ficha set tipo = 'series', estado = 'airing' where slug in ('karin', 'karin-tv', 'monster');
update ficha set tipo = 'ona', estado = 'finished' where slug = 'bleach';

-- `naruto` y `dororo` van atrasados en AnimeAV1: el 3 se esperaba el día 20. El de `dororo` ya está en jkanime, y
-- `naruto` todavía no se buscó ahí. `mushishi`, `gintama` y `akira` están finalizados. `nana` es nuevo en los dos
-- Sitios, sin emparejar; `pluto`, solo en jkanime, y de `ergo-proxy` no se leyó nada. `gto` no se
-- ha buscado en AnimeAV1.
insert into ficha (sitio, slug, title, image_url, description, updated_at, listed_count, listed_last, revised_at, expected_number, expected_at, tipo, estado) values
  ('animeav1', 'naruto', 'Naruto', 'https://cdn.animeav1.com/covers/10.jpg', 'Un ninja.', 1797900000000, 2, 2, 1797900000000, 3, 1797800000000, 'series', 'airing'),
  ('animeav1', 'dororo', 'Dororo', 'https://cdn.animeav1.com/covers/11.jpg', null, 1797900000000, 2, 2, 1797900000000, 3, 1797800000000, 'series', 'airing'),
  ('jkanime', 'dororo', 'Dororo', 'https://cdn.jkdesa.com/assets/images/animes/image/dororo.jpg', null, 1797950000000, 3, 3, null, null, null, 'series', 'airing'),
  ('animeav1', 'mushishi', 'Mushishi', 'https://cdn.animeav1.com/covers/12.jpg', 'Espíritus.', 1797000000000, 2, 2, null, null, null, 'series', 'finished'),
  ('jkanime', 'mushishi', 'Mushishi', null, null, 1797000000000, 2, 2, null, null, null, 'series', 'finished'),
  ('jkanime', 'gintama', 'Gintama', 'https://cdn.jkdesa.com/assets/images/animes/image/gintama.jpg', null, 1797000000000, 1, 1, null, null, null, 'ova', 'finished'),
  ('animeav1', 'akira', 'Akira', 'https://cdn.animeav1.com/covers/13.jpg', null, 1797000000000, 1, 1, null, null, null, 'movie', 'finished'),
  ('animeav1', 'nana', 'Nana', 'https://cdn.animeav1.com/covers/14.jpg', null, 1797900000000, 1, 1, null, null, null, 'series', 'airing'),
  ('jkanime', 'nana', 'Nana', 'https://cdn.jkdesa.com/assets/images/animes/image/nana.jpg', null, 1797900000000, 1, 1, null, null, null, 'series', 'airing'),
  ('jkanime', 'pluto', 'Pluto', 'https://cdn.jkdesa.com/assets/images/animes/image/pluto.jpg', null, 1797900000000, 2, 2, null, null, null, 'ona', 'finished'),
  ('jkanime', 'gto', 'GTO', null, null, 1797900000000, 1, 1, null, null, null, 'series', 'finished'),
  ('animeav1', 'ergo-proxy', 'Ergo Proxy', null, null, 1797900000000, null, null, null, null, null, null, null);

insert into episodio (sitio, slug, number, url, detected_at, published_at) values
  ('animeav1', 'naruto', 1, 'https://animeav1.com/media/naruto/1', 1797000000001, null),
  ('animeav1', 'naruto', 2, 'https://animeav1.com/media/naruto/2', 1797300000001, 1797300000000),
  ('animeav1', 'dororo', 1, 'https://animeav1.com/media/dororo/1', 1797000000001, null),
  ('animeav1', 'dororo', 2, 'https://animeav1.com/media/dororo/2', 1797300000001, 1797300000000),
  ('jkanime', 'dororo', 1, 'https://jkanime.net/dororo/1/', 1797000000001, null),
  ('jkanime', 'dororo', 2, 'https://jkanime.net/dororo/2/', 1797300000001, null),
  ('jkanime', 'dororo', 3, 'https://jkanime.net/dororo/3/', 1797950000001, 1797950000000),
  ('animeav1', 'mushishi', 1, 'https://animeav1.com/media/mushishi/1', 1797000000001, null),
  ('animeav1', 'mushishi', 2, 'https://animeav1.com/media/mushishi/2', 1797000000001, null),
  ('jkanime', 'mushishi', 1, 'https://jkanime.net/mushishi/1/', 1797000000001, null),
  ('jkanime', 'mushishi', 2, 'https://jkanime.net/mushishi/2/', 1797000000001, null),
  ('jkanime', 'gintama', 1, 'https://jkanime.net/gintama/1/', 1797000000001, null),
  ('animeav1', 'akira', 1, 'https://animeav1.com/media/akira/1', 1797000000001, null),
  ('animeav1', 'nana', 1, 'https://animeav1.com/media/nana/1', 1797900000001, 1797900000000),
  ('jkanime', 'nana', 1, 'https://jkanime.net/nana/1/', 1797900000001, 1797900000000),
  ('jkanime', 'gto', 1, 'https://jkanime.net/gto/1/', 1797000000001, null),
  ('jkanime', 'pluto', 1, 'https://jkanime.net/pluto/1/', 1797900000001, 1797900000000),
  ('jkanime', 'pluto', 2, 'https://jkanime.net/pluto/2/', 1797900000001, 1797900000000);

insert into emparejamiento (sitio, slug, otro_sitio, otro_slug, result, listed_last, searched_at) values
  ('animeav1', 'dororo', 'jkanime', 'dororo', 'paired', 2, 1797400000000),
  ('jkanime', 'dororo', 'animeav1', 'dororo', 'paired', 2, 1797400000000),
  ('animeav1', 'mushishi', 'jkanime', 'mushishi', 'paired', 2, 1797400000000),
  ('jkanime', 'mushishi', 'animeav1', 'mushishi', 'paired', 2, 1797400000000);

insert into seguimiento (user_id, sitio, slug, start_episodio, created_at) values
  ('ana', 'animeav1', 'naruto', 1, 1797100000000),
  ('ana', 'jkanime', 'dororo', 1, 1797100000001),
  ('beto', 'jkanime', 'gto', 1, 1797100000002);

insert into anime_nuevo (sitio, slug, added_at, listed_at, empty_at) values
  ('animeav1', 'nana', 1797890000000, 1797890000000, null),
  ('jkanime', 'nana', 1797880000000, 1797890000000, null),
  ('jkanime', 'pluto', 1797870000000, 1797890000000, null),
  ('animeav1', 'ergo-proxy', 1797860000000, 1797890000000, null);

-- Beto descartó `pluto`. Ana también, y lo deshizo.
insert into anime_descartado (user_id, sitio, slug, restored) values
  ('beto', 'jkanime', 'pluto', 0),
  ('ana', 'jkanime', 'pluto', 1);

-- `mushishi` se seguía al marcarlo.
insert into visto (user_id, sitio, slug, calificacion, marked_at, rated_at, start_episodio, followed_at) values
  ('ana', 'jkanime', 'mushishi', 4.5, 1797500000000, 1797500000000, 1, 1797050000000),
  ('ana', 'jkanime', 'gintama', 3, 1797600000000, 1797600000000, null, null),
  ('ana', 'animeav1', 'akira', 5, 1797700000000, 1797700000000, null, null);

insert into version_de_vistos (user_id, version) values ('ana', 3);
