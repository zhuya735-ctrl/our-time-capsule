CREATE TABLE `images` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`created` integer NOT NULL,
	`retiring` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `memories` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`author` text NOT NULL,
	`day` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`photos` text NOT NULL,
	`revision` integer NOT NULL,
	`mutation` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `memories_chronology` ON `memories` (`day`,`created`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`since` text NOT NULL,
	`motto` text NOT NULL,
	`cover` text NOT NULL,
	`revision` integer NOT NULL,
	`mutation` text NOT NULL
);
