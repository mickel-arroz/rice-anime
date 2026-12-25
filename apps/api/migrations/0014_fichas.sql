-- Lo que se sabía de cada Anime pasa a ser de su Ficha de jkanime, el único Sitio que había. Se copia todo a
-- tablas nuevas y después se borran las viejas, primero las que dependen de otras: así no se pierde nada
-- aunque las claves foráneas estén activas. Al renombrar, SQLite cambia también las referencias.
CREATE TABLE `ficha` (
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`title` text NOT NULL,
	`image_url` text,
	`description` text,
	`updated_at` integer NOT NULL,
	`listed_count` integer,
	`listed_last` real,
	`revised_at` integer,
	PRIMARY KEY(`sitio`, `slug`)
);
--> statement-breakpoint
INSERT INTO `ficha` (`sitio`, `slug`, `title`, `image_url`, `description`, `updated_at`, `listed_count`, `listed_last`, `revised_at`)
SELECT 'jkanime', `slug`, `title`, `image_url`, `description`, `updated_at`, `listed_count`, `listed_last`, `revised_at` FROM `anime`;
--> statement-breakpoint
CREATE TABLE `__new_episodio` (
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`number` real NOT NULL,
	`url` text NOT NULL,
	`detected_at` integer NOT NULL,
	`special` integer GENERATED ALWAYS AS ("number" <> cast("number" as integer)) VIRTUAL NOT NULL,
	PRIMARY KEY(`sitio`, `slug`, `number`),
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_episodio` (`sitio`, `slug`, `number`, `url`, `detected_at`)
SELECT 'jkanime', `anime_slug`, `number`, `url`, `detected_at` FROM `episodio`;
--> statement-breakpoint
CREATE TABLE `__new_ultimo_agregado` (
	`position` integer PRIMARY KEY NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`number` real NOT NULL,
	`image_url` text,
	FOREIGN KEY (`sitio`,`slug`,`number`) REFERENCES `__new_episodio`(`sitio`,`slug`,`number`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_ultimo_agregado` (`position`, `sitio`, `slug`, `number`, `image_url`)
SELECT `position`, 'jkanime', `anime_slug`, `number`, `image_url` FROM `ultimo_agregado`;
--> statement-breakpoint
CREATE TABLE `__new_seguimiento` (
	`user_id` text NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`start_episodio` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `sitio`, `slug`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_seguimiento` (`user_id`, `sitio`, `slug`, `start_episodio`, `created_at`)
SELECT `user_id`, 'jkanime', `anime_slug`, `start_episodio`, `created_at` FROM `seguimiento`;
--> statement-breakpoint
CREATE TABLE `__new_descarga` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`dispositivo_id` text NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`number` real NOT NULL,
	`result` text NOT NULL,
	`reason` text,
	`video_server` text,
	`attempts` integer NOT NULL,
	`size_bytes` integer,
	`started_at` integer NOT NULL,
	`finished_at` integer NOT NULL,
	FOREIGN KEY (`user_id`,`dispositivo_id`) REFERENCES `dispositivo`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sitio`,`slug`,`number`) REFERENCES `__new_episodio`(`sitio`,`slug`,`number`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Los motivos que nombraban a jkanime ahora hablan del Sitio.
INSERT INTO `__new_descarga` (`id`, `user_id`, `dispositivo_id`, `sitio`, `slug`, `number`, `result`, `reason`, `video_server`, `attempts`, `size_bytes`, `started_at`, `finished_at`)
SELECT `id`, `user_id`, `dispositivo_id`, 'jkanime', `anime_slug`, `number`, `result`,
	CASE `reason`
		WHEN 'jkanime-unresponsive' THEN 'sitio-unresponsive'
		WHEN 'jkanime-changed' THEN 'sitio-changed'
		WHEN 'jkanime-verification' THEN 'sitio-verification'
		ELSE `reason`
	END,
	`video_server`, `attempts`, `size_bytes`, `started_at`, `finished_at` FROM `descarga`;
--> statement-breakpoint
CREATE TABLE `__new_solicitud` (
	`user_id` text NOT NULL,
	`dispositivo_id` text NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`number` real NOT NULL,
	`requested_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `dispositivo_id`, `sitio`, `slug`, `number`),
	FOREIGN KEY (`user_id`,`dispositivo_id`) REFERENCES `dispositivo`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sitio`,`slug`,`number`) REFERENCES `__new_episodio`(`sitio`,`slug`,`number`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_solicitud` (`user_id`, `dispositivo_id`, `sitio`, `slug`, `number`, `requested_at`)
SELECT `user_id`, `dispositivo_id`, 'jkanime', `anime_slug`, `number`, `requested_at` FROM `solicitud`;
--> statement-breakpoint
DROP TABLE `solicitud`;--> statement-breakpoint
DROP TABLE `descarga`;--> statement-breakpoint
DROP TABLE `seguimiento`;--> statement-breakpoint
DROP TABLE `ultimo_agregado`;--> statement-breakpoint
DROP TABLE `episodio`;--> statement-breakpoint
DROP TABLE `anime`;--> statement-breakpoint
ALTER TABLE `__new_episodio` RENAME TO `episodio`;--> statement-breakpoint
ALTER TABLE `__new_ultimo_agregado` RENAME TO `ultimo_agregado`;--> statement-breakpoint
ALTER TABLE `__new_seguimiento` RENAME TO `seguimiento`;--> statement-breakpoint
ALTER TABLE `__new_descarga` RENAME TO `descarga`;--> statement-breakpoint
ALTER TABLE `__new_solicitud` RENAME TO `solicitud`;--> statement-breakpoint
CREATE UNIQUE INDEX `descarga_episodio_idx` ON `descarga` (`user_id`,`dispositivo_id`,`sitio`,`slug`,`number`,`started_at`);
