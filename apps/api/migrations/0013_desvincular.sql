CREATE TABLE `unlinked_session` (
	`token` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE `dispositivo` ADD `unlinked_at` integer;--> statement-breakpoint
ALTER TABLE `session` ADD `dispositivo_id` text;