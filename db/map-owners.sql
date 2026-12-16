-- Preview only. Review these counts before running apply-owners.sql.
BEGIN IMMEDIATE;
SELECT count(*) AS conflicting_devices FROM users JOIN temp.owner_map
ON users.owner_github_id = owner_map.github_id
WHERE users.owner_sub IS NOT NULL AND users.owner_sub <> owner_map.sub;
SELECT count(*) AS unknown_github_ids FROM temp.owner_map
WHERE NOT EXISTS (SELECT 1 FROM users WHERE owner_github_id = owner_map.github_id);
UPDATE users SET owner_sub = owner_map.sub
FROM temp.owner_map
WHERE users.owner_github_id = owner_map.github_id AND users.owner_sub IS NULL;
SELECT changes() AS mapped_devices;
SELECT count(*) AS remaining_legacy_devices FROM users
WHERE owner_github_id IS NOT NULL AND owner_sub IS NULL;
ROLLBACK;
