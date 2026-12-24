CREATE TABLE `revision` (
	`id` integer PRIMARY KEY NOT NULL,
	`last_completed_at` integer,
	`lock_user_id` text,
	`lock_dispositivo_id` text,
	`lock_expires_at` integer
);
--> statement-breakpoint
ALTER TABLE `anime` ADD `listed_count` integer;--> statement-breakpoint
ALTER TABLE `anime` ADD `listed_last` real;--> statement-breakpoint
ALTER TABLE `anime` ADD `revised_at` integer;