-- Una base como la deja la 1.2.0 (migraciones 0000 a 0023), con algo de todo lo que guarda. Las horas son de
-- diciembre de 2026: el 23 a las 10:00 UTC es 1798020000000.

insert into user (id, name, email, email_verified) values
  ('ana', 'Ana', 'ana@example.com', 1),
  ('beto', 'Beto', 'beto@example.com', 1);

-- La PC de Ana descarga; su laptop, no. Beto entró en la misma PC, y tuvo otra.
insert into dispositivo (id, user_id, name, os, linked_at, last_seen_at, downloads_since, unlinked_at) values
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'ana', 'PC', 'Windows 11', 1798000000000, 1798020000000, 1798000000000, null),
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'ana', 'Laptop', 'Linux', 1798000000000, 1798020000000, null, null),
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'beto', 'PC', 'Windows 11', 1798000000000, 1798020000000, 1798010000000, null),
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0003', 'beto', 'Vieja', 'macOS 26', 1798000000000, 1798001000000, null, 1798002000000);

-- `karin` está en los dos Sitios; `toriko` solo se conoce por los Últimos agregados, y `monster` se leyó sin
-- ningún Episodio.
insert into ficha (sitio, slug, title, image_url, description, updated_at, listed_count, listed_last, revised_at, expected_number, expected_at) values
  ('animeav1', 'karin', 'Karin', 'https://cdn.animeav1.com/covers/1.jpg', 'Una vampira que produce sangre.', 1798012000000, 5, 4, 1798012000000, 5, 1798500000000),
  ('jkanime', 'karin', 'Karin', 'https://cdn.jkdesa.com/assets/images/animes/image/karin.jpg', 'Una vampira.', 1798012000000, 4, 4, 1798012000000, null, null),
  ('jkanime', 'karin-tv', 'Karin (TV)', null, null, 1798011000000, 3, 3, null, null, null),
  ('jkanime', 'bleach', 'Bleach', null, null, 1798011000000, 3, 3, null, null, null),
  ('animeav1', 'toriko', 'Toriko', null, null, 1798012000000, null, null, null, null, null),
  ('animeav1', 'monster', 'Monster', 'https://cdn.animeav1.com/covers/3.jpg', null, 1798012000000, 0, null, null, null, null);

-- El 2.5 es especial. Solo de los que se vieron aparecer se sabe cuándo se publicaron.
insert into episodio (sitio, slug, number, url, detected_at, published_at) values
  ('animeav1', 'karin', 1, 'https://animeav1.com/media/karin/1', 1797000000001, null),
  ('animeav1', 'karin', 2, 'https://animeav1.com/media/karin/2', 1798001000002, 1798000900000),
  ('animeav1', 'karin', 2.5, 'https://animeav1.com/media/karin/2.5', 1798001000003, null),
  ('animeav1', 'karin', 3, 'https://animeav1.com/media/karin/3', 1798003000004, 1798002900000),
  ('animeav1', 'karin', 4, 'https://animeav1.com/media/karin/4', 1798019000005, 1798018900000),
  ('jkanime', 'karin', 1, 'https://jkanime.net/karin/1/', 1796000000001, null),
  ('jkanime', 'karin', 2, 'https://jkanime.net/karin/2/', 1798000500002, null),
  ('jkanime', 'karin', 3, 'https://jkanime.net/karin/3/', 1798004000004, null),
  ('jkanime', 'karin', 4, 'https://jkanime.net/karin/4/', 1798019500005, 1798019500005),
  ('jkanime', 'karin-tv', 1, 'https://jkanime.net/karin-tv/1/', 1797000000003, null),
  ('jkanime', 'karin-tv', 2, 'https://jkanime.net/karin-tv/2/', 1797000000004, null),
  ('jkanime', 'karin-tv', 3, 'https://jkanime.net/karin-tv/3/', 1797000000005, null),
  ('jkanime', 'bleach', 1, 'https://jkanime.net/bleach/1/', 1797000000006, null),
  ('jkanime', 'bleach', 2, 'https://jkanime.net/bleach/2/', 1797000000007, null),
  ('jkanime', 'bleach', 3, 'https://jkanime.net/bleach/3/', 1798011000008, 1798011000008),
  ('animeav1', 'toriko', 147, 'https://animeav1.com/media/toriko/147', 1798012000009, 1798011900000);

insert into ultimo_agregado (position, sitio, slug, number, image_url) values
  (0, 'animeav1', 'toriko', 147, 'https://cdn.animeav1.com/thumbnails/2.jpg'),
  (1, 'animeav1', 'karin', 4, null);

-- Las dos de `karin` se emparejaron solas. `bleach` se buscó en AnimeAV1 y no estaba.
insert into emparejamiento (sitio, slug, otro_sitio, otro_slug, result, listed_last, searched_at) values
  ('animeav1', 'karin', 'jkanime', 'karin', 'paired', 4, 1798005000000),
  ('jkanime', 'karin', 'animeav1', 'karin', 'paired', 4, 1798005000000),
  ('jkanime', 'bleach', 'animeav1', null, 'missing', 3, 1798012000000);

-- Beto cambió a mano la de jkanime por `karin-tv`.
insert into emparejamiento_manual (user_id, sitio, slug, otro_sitio, otro_slug, chosen) values
  ('beto', 'animeav1', 'karin', 'jkanime', 'karin-tv', 1),
  ('beto', 'jkanime', 'karin-tv', 'animeav1', 'karin', 0);

insert into ficha_anterior (user_id, sitio, slug, otro_sitio, otro_slug, removed_at) values
  ('beto', 'animeav1', 'karin', 'jkanime', 'karin', 1798013000000),
  ('beto', 'jkanime', 'karin-tv', 'jkanime', 'karin', 1798013000000);

insert into seguimiento (user_id, sitio, slug, start_episodio, created_at) values
  ('ana', 'jkanime', 'karin', 2, 1797000000100),
  ('ana', 'jkanime', 'bleach', 1, 1798005000000),
  ('beto', 'animeav1', 'karin', 1, 1797000000200);

-- La 12 salió de la Ficha que Beto quitó después. Los ids tienen huecos: hubo otras, que ya no están.
insert into descarga (id, user_id, dispositivo_id, sitio, slug, anime_sitio, anime_slug, number, result, reason, video_server, attempts, size_bytes, started_at, finished_at) values
  (3, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'animeav1', 'karin', 'animeav1', 'karin', 2, 'completed', null, 'MP4Upload', 1, 123456789, 1798002000000, 1798002100000),
  (7, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'jkanime', 'karin', 'jkanime', 'karin', 3, 'failed', 'sitio-unresponsive', null, 4, null, 1798014000000, 1798014100000),
  (8, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'jkanime', 'bleach', 'jkanime', 'bleach', 1, 'completed', 'already-on-disk', null, 1, 5000, 1798006000000, 1798006000001),
  (9, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'jkanime', 'bleach', 'jkanime', 'bleach', 2, 'cancelled', null, 'VOE', 2, null, 1798007000000, 1798007100000),
  (11, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'jkanime', 'karin', 'jkanime', 'karin', 1, 'failed', 'no-link', 'Mega', 4, null, 1798014000000, 1798014000500),
  (12, 'beto', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'jkanime', 'karin', 'animeav1', 'karin', 1, 'completed', null, 'Mp4upload', 1, 777, 1798012000000, 1798012100000);

insert into solicitud (user_id, dispositivo_id, sitio, slug, number, requested_at) values
  ('ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'animeav1', 'karin', 2, 1798015000000),
  ('ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'animeav1', 'toriko', 147, 1798015000000);

insert into revision (id, last_completed_at, ultimos_at, lock_user_id, lock_dispositivo_id, lock_taken_at, lock_expires_at) values
  (1, 1798012500000, 1798012400000, null, null, null, null);

-- Desde aquí, lo que se guarda desde F7: el tipo y el estado, los Animes nuevos, los Vistos y su versión. `mushishi` se
-- emparejó solo; Ana dijo que no está en jkanime, y Beto puso ahí otra Ficha, que era de `bleach`.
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
