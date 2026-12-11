ALTER TABLE memories ADD COLUMN recordings TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE memories ADD COLUMN call_places TEXT;
--> statement-breakpoint
ALTER TABLE images ADD COLUMN filename TEXT NOT NULL DEFAULT '';
