CREATE TABLE `seguimiento` (
	`user_id` text NOT NULL,
	`anime_slug` text NOT NULL,
	`start_episodio` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `anime_slug`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`anime_slug`) REFERENCES `anime`(`slug`) ON UPDATE no action ON DELETE no action
);
