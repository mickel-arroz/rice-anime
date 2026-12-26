CREATE TABLE `ultimo_agregado` (
	`position` integer PRIMARY KEY NOT NULL,
	`anime_slug` text NOT NULL,
	`number` real NOT NULL,
	`image_url` text,
	FOREIGN KEY (`anime_slug`,`number`) REFERENCES `episodio`(`anime_slug`,`number`) ON UPDATE no action ON DELETE cascade
);
