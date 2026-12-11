CREATE TABLE `partner_access` (
	`id` integer PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`revision` integer NOT NULL,
	`mutation` text NOT NULL
);
