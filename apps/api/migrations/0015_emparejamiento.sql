CREATE TABLE `emparejamiento` (
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`otro_sitio` text NOT NULL,
	`otro_slug` text,
	`result` text NOT NULL,
	`listed_last` real,
	`searched_at` integer NOT NULL,
	PRIMARY KEY(`sitio`, `slug`, `otro_sitio`),
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`otro_sitio`,`otro_slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade
);
