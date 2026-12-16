-- Run inside the operator's transaction after creating temp.owner_map (see README).
UPDATE users SET owner_sub = owner_map.sub
FROM temp.owner_map
WHERE users.owner_github_id = owner_map.github_id AND users.owner_sub IS NULL;
SELECT changes() AS mapped_devices;
SELECT count(*) AS remaining_legacy_devices FROM users
WHERE owner_github_id IS NOT NULL AND owner_sub IS NULL;
