CREATE TABLE `emparejamiento_manual` (
	`user_id` text NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`otro_sitio` text NOT NULL,
	`otro_slug` text,
	`chosen` integer NOT NULL,
	PRIMARY KEY(`user_id`, `sitio`, `slug`, `otro_sitio`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`otro_sitio`,`otro_slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `ficha_anterior` (
	`user_id` text NOT NULL,
	`sitio` text NOT NULL,
	`slug` text NOT NULL,
	`otro_sitio` text NOT NULL,
	`otro_slug` text NOT NULL,
	`removed_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `sitio`, `slug`, `otro_sitio`, `otro_slug`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sitio`,`slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`otro_sitio`,`otro_slug`) REFERENCES `ficha`(`sitio`,`slug`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `descarga` ADD `cuenta_sitio` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `descarga` ADD `cuenta_slug` text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Nadie había quitado ninguna Ficha: cada Descarga cuenta para el Anime de la suya.
UPDATE `descarga` SET `cuenta_sitio` = `sitio`, `cuenta_slug` = `slug`;--> statement-breakpoint
CREATE INDEX `descarga_cuenta_idx` ON `descarga` (`user_id`,`dispositivo_id`,`cuenta_sitio`,`cuenta_slug`,`number`);