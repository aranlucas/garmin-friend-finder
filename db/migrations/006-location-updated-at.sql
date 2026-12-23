-- Unix milliseconds. Existing positions have no known update time.
ALTER TABLE locations ADD COLUMN updated_at INTEGER;
