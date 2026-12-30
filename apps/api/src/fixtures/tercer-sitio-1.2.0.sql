-- Lo que añade un tercer Sitio, `animeflv`, a la base de la 1.2.0 (`base-1.2.0.sql`). La 1.2.0 no lo conoce: nada de
-- esto le tiene que cambiar lo que recibe. Va encima de los datos de entonces, con la base ya puesta al día.

insert into ficha (sitio, slug, title, image_url, description, updated_at, listed_count, listed_last, revised_at, expected_number, expected_at, tipo, estado) values
  ('animeflv', 'karin', 'Karin FLV', 'https://cdn.animeflv.test/karin.jpg', 'La de otro Sitio.', 1798012000000, 6, 6, 1798012000000, 7, 1797800000000, 'ova', 'finished'),
  ('animeflv', 'dororo', 'Dororo FLV', null, null, 1798012000000, 4, 4, null, null, null, 'movie', 'finished'),
  ('animeflv', 'mushishi', 'Mushishi FLV', null, null, 1798012000000, 3, 3, null, null, null, 'ova', 'finished'),
  ('animeflv', 'gintama', 'Gintama FLV', null, null, 1798012000000, 1, 1, null, null, null, 'movie', 'finished'),
  ('animeflv', 'trigun', 'Trigun', null, null, 1798012000000, 2, 2, null, 3, 1797800000000, 'series', 'airing'),
  ('animeflv', 'lain', 'Lain', null, null, 1798012000000, 1, 1, null, null, null, 'series', 'finished'),
  ('animeflv', 'paranoia', 'Paranoia', null, null, 1798012000000, 1, 1, null, null, null, 'series', 'airing'),
  ('animeflv', 'planetes', 'Planetes', null, null, 1798012000000, null, null, null, null, null, null, null);

-- Los que tiene de más no salen, ni cuentan para saber cuál es el último o cuál falta. El 6 de `karin` se detecta después
-- de todas las peticiones: que otro Sitio ya tuviera un Episodio sí cambia, a propósito, desde cuándo se conoce.
insert into episodio (sitio, slug, number, url, detected_at, published_at) values
  ('animeflv', 'karin', 4, 'https://animeflv.test/ver/karin-4', 1798019600000, 1798019600000),
  ('animeflv', 'karin', 6, 'https://animeflv.test/ver/karin-6', 1798023600000, 1798019600000),
  ('animeflv', 'dororo', 3, 'https://animeflv.test/ver/dororo-3', 1797960000001, 1797960000000),
  ('animeflv', 'dororo', 4, 'https://animeflv.test/ver/dororo-4', 1797960000001, 1797960000000),
  ('animeflv', 'mushishi', 3, 'https://animeflv.test/ver/mushishi-3', 1797000000001, null),
  ('animeflv', 'gintama', 1, 'https://animeflv.test/ver/gintama-1', 1797000000001, null),
  ('animeflv', 'trigun', 1, 'https://animeflv.test/ver/trigun-1', 1797000000001, null),
  ('animeflv', 'trigun', 2, 'https://animeflv.test/ver/trigun-2', 1798010000001, 1798010000000),
  ('animeflv', 'lain', 1, 'https://animeflv.test/ver/lain-1', 1797000000001, null),
  ('animeflv', 'paranoia', 1, 'https://animeflv.test/ver/paranoia-1', 1797900000001, 1797900000000);

insert into emparejamiento (sitio, slug, otro_sitio, otro_slug, result, listed_last, searched_at) values
  ('animeflv', 'karin', 'animeav1', 'karin', 'paired', 6, 1798005000000),
  ('animeav1', 'karin', 'animeflv', 'karin', 'paired', 4, 1798005000000),
  ('animeflv', 'karin', 'jkanime', 'karin', 'paired', 6, 1798005000000),
  ('jkanime', 'karin', 'animeflv', 'karin', 'paired', 4, 1798005000000),
  ('animeflv', 'dororo', 'animeav1', 'dororo', 'paired', 4, 1798005000000),
  ('animeav1', 'dororo', 'animeflv', 'dororo', 'paired', 2, 1798005000000),
  ('animeflv', 'dororo', 'jkanime', 'dororo', 'paired', 4, 1798005000000),
  ('jkanime', 'dororo', 'animeflv', 'dororo', 'paired', 3, 1798005000000),
  ('animeflv', 'mushishi', 'animeav1', 'mushishi', 'paired', 3, 1798005000000),
  ('animeav1', 'mushishi', 'animeflv', 'mushishi', 'paired', 2, 1798005000000),
  ('animeflv', 'mushishi', 'jkanime', 'mushishi', 'paired', 3, 1798005000000),
  ('jkanime', 'mushishi', 'animeflv', 'mushishi', 'paired', 2, 1798005000000),
  ('animeflv', 'gintama', 'jkanime', 'gintama', 'paired', 1, 1798005000000),
  ('jkanime', 'gintama', 'animeflv', 'gintama', 'paired', 1, 1798005000000);

-- Ana siguió `dororo` y marcó `gintama` desde el Sitio nuevo. `trigun` y `lain` solo están en él.
update seguimiento set sitio = 'animeflv' where user_id = 'ana' and slug = 'dororo';
update visto set sitio = 'animeflv' where user_id = 'ana' and slug = 'gintama';
insert into seguimiento (user_id, sitio, slug, start_episodio, created_at) values
  ('ana', 'animeflv', 'trigun', 1, 1797100000005),
  ('beto', 'animeflv', 'trigun', 1, 1797100000005);
insert into visto (user_id, sitio, slug, calificacion, marked_at, rated_at, start_episodio, followed_at) values
  ('ana', 'animeflv', 'lain', 4, 1797650000000, 1797650000000, null, null);

insert into anime_nuevo (sitio, slug, added_at, listed_at, empty_at) values
  ('animeflv', 'paranoia', 1797890000000, 1797890000000, null),
  ('animeflv', 'planetes', 1797890000000, 1797890000000, null);

insert into ultimo_agregado (position, sitio, slug, number, image_url) values
  (2, 'animeflv', 'trigun', 2, null);

-- Beto quitó de `karin` la del Sitio nuevo.
insert into emparejamiento_manual (user_id, sitio, slug, otro_sitio, otro_slug, chosen) values
  ('beto', 'animeav1', 'karin', 'animeflv', null, 1),
  ('beto', 'jkanime', 'karin-tv', 'animeflv', null, 1);
insert into ficha_anterior (user_id, sitio, slug, otro_sitio, otro_slug, removed_at) values
  ('beto', 'animeav1', 'karin', 'animeflv', 'karin', 1798013000000);
