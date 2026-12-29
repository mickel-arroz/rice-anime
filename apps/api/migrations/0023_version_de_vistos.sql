CREATE TABLE `version_de_vistos` (
	`user_id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `visto_marked_idx` ON `visto` (`user_id`,`marked_at`,`slug`,`sitio`);--> statement-breakpoint
CREATE INDEX `visto_ficha_idx` ON `visto` (`sitio`,`slug`);