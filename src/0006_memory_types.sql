ALTER TABLE memories ADD COLUMN memory_kind TEXT NOT NULL DEFAULT 'pending' CHECK (memory_kind IN ('pending','together','remote','daily'));
--> statement-breakpoint
ALTER TABLE memories ADD COLUMN story_places TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
UPDATE memories SET memory_kind='remote'
WHERE json_type(call_places,'$.author')='object' OR json_type(call_places,'$.other')='object';
