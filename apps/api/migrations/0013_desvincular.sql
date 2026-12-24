CREATE TABLE `unlinked_session` (
	`token` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`dispositivo_id` text NOT NULL,
	FOREIGN KEY (`user_id`,`dispositivo_id`) REFERENCES `dispositivo`(`user_id`,`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `dispositivo` ADD `unlinked_at` integer;--> statement-breakpoint
ALTER TABLE `session` ADD `dispositivo_id` text;