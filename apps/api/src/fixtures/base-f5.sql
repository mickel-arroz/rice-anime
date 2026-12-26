-- Una base como la deja F5 (migraciones 0000 a 0013), con algo de todo lo que guarda. Las horas son de
-- diciembre de 2026: el 23 a las 10:00 UTC es 1798020000000.

insert into user (id, name, email, email_verified) values
  ('ana', 'Ana', 'ana@example.com', 1),
  ('beto', 'Beto', 'beto@example.com', 1);

-- La PC de Ana descarga desde antes que nada; su laptop, no. Beto entró en la misma PC, y tuvo otra.
insert into dispositivo (id, user_id, name, os, linked_at, last_seen_at, downloads_since, unlinked_at) values
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'ana', 'PC', 'Windows 11', 1798000000000, 1798020000000, 1798000000000, null),
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'ana', 'Laptop', 'Linux', 1798000000000, 1798020000000, null, null),
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'beto', 'PC', 'Windows 11', 1798000000000, 1798020000000, 1798010000000, null),
  ('0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0003', 'beto', 'Vieja', 'macOS 26', 1798000000000, 1798001000000, null, 1798002000000);

-- `toriko` solo se conoce por los Últimos agregados.
insert into anime (slug, title, image_url, description, updated_at, listed_count, listed_last, revised_at) values
  ('karin', 'Karin', 'https://cdn.jkdesa.com/assets/images/animes/image/karin.jpg', 'Una vampira que produce sangre.', 1798012000000, 5, 4, 1798012000000),
  ('bleach', 'Bleach', null, null, 1798011000000, 3, 3, null),
  ('toriko', 'Toriko', null, null, 1798012000000, null, null, null);

-- Cada uno con su propia fecha de detección. El 2.5 es especial.
insert into episodio (anime_slug, number, url, detected_at) values
  ('karin', 1, 'https://jkanime.net/karin/1/', 1797000000001),
  ('karin', 2, 'https://jkanime.net/karin/2/', 1798001000002),
  ('karin', 2.5, 'https://jkanime.net/karin/2.5/', 1798001000003),
  ('karin', 3, 'https://jkanime.net/karin/3/', 1798003000004),
  ('karin', 4, 'https://jkanime.net/karin/4/', 1798012000005),
  ('bleach', 1, 'https://jkanime.net/bleach/1/', 1797000000006),
  ('bleach', 2, 'https://jkanime.net/bleach/2/', 1797000000007),
  ('bleach', 3, 'https://jkanime.net/bleach/3/', 1798011000008),
  ('toriko', 147, 'https://jkanime.net/toriko/147/', 1798012000009);

insert into ultimo_agregado (position, anime_slug, number, image_url) values
  (0, 'toriko', 147, 'https://cdn.jkdesa.com/assets/images/animes/video/image/toriko.jpg'),
  (1, 'karin', 4, null);

insert into seguimiento (user_id, anime_slug, start_episodio, created_at) values
  ('ana', 'karin', 2, 1797000000100),
  ('ana', 'bleach', 1, 1798005000000),
  ('beto', 'karin', 1, 1797000000200);

-- Los ids tienen huecos: hubo otras, que ya no están.
insert into descarga (id, user_id, dispositivo_id, anime_slug, number, result, reason, video_server, attempts, size_bytes, started_at, finished_at) values
  (3, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'karin', 2, 'completed', null, 'Mp4upload', 1, 123456789, 1798002000000, 1798002100000),
  (4, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'karin', 2, 'failed', 'jkanime-verification', null, 4, null, 1798013000000, 1798013100000),
  (7, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'karin', 3, 'failed', 'jkanime-unresponsive', null, 4, null, 1798014000000, 1798014100000),
  (8, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'bleach', 1, 'completed', 'already-on-disk', null, 1, 5000, 1798006000000, 1798006000001),
  (9, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'bleach', 2, 'cancelled', null, 'VOE', 2, null, 1798007000000, 1798007100000),
  (10, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'karin', 4, 'failed', 'jkanime-changed', null, 1, null, 1798014000000, 1798014000500),
  (11, 'ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'karin', 1, 'failed', 'no-link', 'Mega', 4, null, 1798014000000, 1798014000500),
  (12, 'beto', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'karin', 1, 'completed', null, 'Mp4upload', 1, 777, 1798012000000, 1798012100000);

-- Ana volvió a pedir el 2 de karin en su PC, y el 4 y uno de un Anime que no sigue en su laptop.
insert into solicitud (user_id, dispositivo_id, anime_slug, number, requested_at) values
  ('ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0001', 'karin', 2, 1798015000000),
  ('ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'karin', 4, 1798015000000),
  ('ana', '0b6f1f3e-3d0c-4f0e-9a53-6a4b1b1f0002', 'toriko', 147, 1798015000000);

insert into revision (id, last_completed_at, ultimos_at, lock_user_id, lock_dispositivo_id, lock_taken_at, lock_expires_at) values
  (1, 1798012500000, 1798012400000, null, null, null, null);
