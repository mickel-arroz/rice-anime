CREATE TABLE `solicitud` (
	`user_id` text NOT NULL,
	`dispositivo_id` text NOT NULL,
	`anime_slug` text NOT NULL,
	`number` real NOT NULL,
	`kind` text NOT NULL,
	`requested_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `dispositivo_id`, `anime_slug`, `number`),
	FOREIGN KEY (`user_id`,`dispositivo_id`) REFERENCES `dispositivo`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`anime_slug`,`number`) REFERENCES `episodio`(`anime_slug`,`number`) ON UPDATE no action ON DELETE cascade
);
