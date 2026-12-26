CREATE TABLE `anime` (
	`slug` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`image_url` text,
	`description` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `episodio` (
	`anime_slug` text NOT NULL,
	`number` real NOT NULL,
	`url` text NOT NULL,
	`detected_at` integer NOT NULL,
	`special` integer GENERATED ALWAYS AS ("number" <> cast("number" as integer)) VIRTUAL NOT NULL,
	PRIMARY KEY(`anime_slug`, `number`),
	FOREIGN KEY (`anime_slug`) REFERENCES `anime`(`slug`) ON UPDATE no action ON DELETE cascade
);
