CREATE TABLE `visto` (
	`user_id` text NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`calificacion` real NOT NULL,
	`marked_at` integer NOT NULL,
	`rated_at` integer NOT NULL,
	`start_episodio` integer,
	`followed_at` integer,
	PRIMARY KEY(`user_id`, `sitio`, `slug`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "visto_calificacion" CHECK("calificacion" between 1 and 5 and "calificacion" * 2 = cast("calificacion" * 2 as integer))
);
