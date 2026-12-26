CREATE TABLE `anime_descartado` (
	`user_id` text NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`discarded_at` integer NOT NULL,
	`restored` integer NOT NULL,
	PRIMARY KEY(`user_id`, `sitio`, `slug`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `anime_nuevo` (
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`added_at` integer NOT NULL,
	`listed_at` integer NOT NULL,
	`empty_at` integer,
	PRIMARY KEY(`sitio`, `slug`),
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade
);
