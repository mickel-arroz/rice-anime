CREATE TABLE `descarga` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`dispositivo_id` text NOT NULL,
	`anime_slug` text NOT NULL,
	`number` real NOT NULL,
	`result` text NOT NULL,
	`reason` text,
	`video_server` text,
	`attempts` integer NOT NULL,
	`size_bytes` integer,
	`started_at` integer NOT NULL,
	`finished_at` integer NOT NULL,
	FOREIGN KEY (`user_id`,`dispositivo_id`) REFERENCES `dispositivo`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`anime_slug`,`number`) REFERENCES `episodio`(`anime_slug`,`number`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `descarga_episodio_idx` ON `descarga` (`user_id`,`dispositivo_id`,`anime_slug`,`number`);