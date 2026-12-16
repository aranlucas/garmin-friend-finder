-- Keep legacy IDs for an explicit mapping. Never interpret a GitHub ID as a shared subject.
ALTER TABLE users ADD COLUMN owner_sub TEXT;
CREATE INDEX users_owner_sub ON users(owner_sub);
