DROP INDEX `descarga_episodio_idx`;--> statement-breakpoint
CREATE UNIQUE INDEX `descarga_episodio_idx` ON `descarga` (`user_id`,`dispositivo_id`,`anime_slug`,`number`,`started_at`);