-- Lo que se añade a `base-f6.sql` en una base como la deja la 1.2.0 (migraciones 0000 a 0023): Fichas de dos Sitios
-- emparejadas solas y corregidas a mano, con Vistos y Animes nuevos. `mushishi` se emparejó solo; Ana dijo que no está en
-- jkanime, y Beto puso ahí otra Ficha, que era de `bleach-tv`.
insert into ficha (sitio, slug, title, image_url, description, updated_at, listed_count, listed_last, tipo, estado) values
  ('animeav1', 'mushishi', 'Mushishi', null, null, 1798012000000, 2, 2, 'series', 'finished'),
  ('jkanime', 'mushishi', 'Mushishi', null, null, 1798012000000, 2, 2, 'ona', 'finished'),
  ('jkanime', 'mushishi-2', 'Mushishi 2', null, null, 1798012000000, 2, 2, 'series', 'finished'),
  ('animeav1', 'bleach-tv', 'Bleach TV', null, null, 1798012000000, 2, 2, 'series', 'finished');

insert into episodio (sitio, slug, number, url, detected_at, published_at) values
  ('animeav1', 'mushishi', 1, 'https://animeav1.com/media/mushishi/1', 1797000000010, null),
  ('animeav1', 'mushishi', 2, 'https://animeav1.com/media/mushishi/2', 1798001000010, 1798001000000),
  ('jkanime', 'mushishi', 1, 'https://jkanime.net/mushishi/1/', 1797000000011, null),
  ('jkanime', 'mushishi', 2, 'https://jkanime.net/mushishi/2/', 1797000000012, null),
  ('jkanime', 'mushishi-2', 1, 'https://jkanime.net/mushishi-2/1/', 1797000000013, null),
  ('jkanime', 'mushishi-2', 2, 'https://jkanime.net/mushishi-2/2/', 1797000000014, null),
  ('animeav1', 'bleach-tv', 1, 'https://animeav1.com/media/bleach-tv/1', 1797000000015, null),
  ('animeav1', 'bleach-tv', 2, 'https://animeav1.com/media/bleach-tv/2', 1797000000016, null);

insert into emparejamiento (sitio, slug, otro_sitio, otro_slug, result, listed_last, searched_at) values
  ('animeav1', 'mushishi', 'jkanime', 'mushishi', 'paired', 2, 1798005000000),
  ('jkanime', 'mushishi', 'animeav1', 'mushishi', 'paired', 2, 1798005000000),
  ('animeav1', 'bleach-tv', 'jkanime', 'mushishi-2', 'paired', 2, 1798005000000),
  ('jkanime', 'mushishi-2', 'animeav1', 'bleach-tv', 'paired', 2, 1798005000000);

insert into emparejamiento_manual (user_id, sitio, slug, otro_sitio, otro_slug, chosen) values
  ('ana', 'animeav1', 'mushishi', 'jkanime', null, 1),
  ('beto', 'animeav1', 'mushishi', 'jkanime', 'mushishi-2', 1),
  ('beto', 'jkanime', 'mushishi-2', 'animeav1', 'mushishi', 0),
  ('beto', 'animeav1', 'bleach-tv', 'jkanime', null, 1);

insert into ficha_anterior (user_id, sitio, slug, otro_sitio, otro_slug, removed_at) values
  ('ana', 'animeav1', 'mushishi', 'jkanime', 'mushishi', 1798013000000),
  ('beto', 'animeav1', 'mushishi', 'jkanime', 'mushishi', 1798013000000),
  ('beto', 'jkanime', 'mushishi-2', 'jkanime', 'mushishi', 1798013000000),
  ('beto', 'animeav1', 'bleach-tv', 'jkanime', 'mushishi-2', 1798013000000);

insert into visto (user_id, sitio, slug, calificacion, marked_at, rated_at, start_episodio, followed_at) values
  ('ana', 'animeav1', 'mushishi', 4.5, 1798013500000, 1798013500000, 1, 1797000000300),
  ('ana', 'jkanime', 'mushishi', 2, 1798013400000, 1798013400000, null, null),
  ('beto', 'jkanime', 'mushishi-2', 3, 1798013500000, 1798013600000, null, null),
  ('beto', 'animeav1', 'bleach-tv', 5, 1798013500000, 1798013500000, null, null);

insert into version_de_vistos (user_id, version) values ('ana', 3), ('beto', 2);

insert into anime_nuevo (sitio, slug, added_at, listed_at, empty_at) values
  ('animeav1', 'mushishi', 1798010000000, 1798012000000, null),
  ('jkanime', 'mushishi-2', 1798010000000, 1798012000000, null);

insert into anime_descartado (user_id, sitio, slug, restored) values ('beto', 'animeav1', 'toriko', 0);
