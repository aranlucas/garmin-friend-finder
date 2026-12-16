-- Registration records the GitHub user ID that owns each device. Devices registered before
-- ownership existed keep a NULL owner: they stay hidden and read-only until an owner is assigned.
ALTER TABLE users ADD COLUMN owner_github_id TEXT;

CREATE INDEX users_owner_github_id ON users(owner_github_id);
