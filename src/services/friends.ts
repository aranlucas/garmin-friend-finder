import { getDb } from "@/lib/db";
import type { Friend, LocatedFriend } from "@/types";

// Only devices owned by current group members are visible; unowned legacy devices stay private.
export async function getGroupFriends(memberIds: readonly string[]): Promise<Friend[]> {
  const db = await getDb();

  return db.all<Friend[]>(
    `SELECT
      u.id,
      u.short_name,
      l.latitude,
      l.longitude
    FROM users u
    LEFT JOIN locations l ON u.id = l.user_id
    WHERE u.owner_github_id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(memberIds)],
  );
}

export async function getGroupFriendsWithLocations(
  memberIds: readonly string[],
): Promise<LocatedFriend[]> {
  const db = await getDb();

  return db.all<LocatedFriend[]>(
    `SELECT
      u.id,
      u.short_name,
      l.latitude,
      l.longitude
    FROM locations l
    INNER JOIN users u ON l.user_id = u.id
    WHERE u.owner_github_id IN (SELECT value FROM json_each(?))`,
    [JSON.stringify(memberIds)],
  );
}

/** Stores the location only for a device the owner registered; returns whether it was stored. */
export async function updateOwnedDeviceLocation(
  ownerId: string,
  deviceId: string,
  latitude: number,
  longitude: number,
): Promise<boolean> {
  const db = await getDb();

  const result = await db.run(
    `INSERT INTO locations (user_id, latitude, longitude)
     SELECT id, ?, ? FROM users WHERE id = ? AND owner_github_id = ?
     ON CONFLICT(user_id) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude`,
    [latitude, longitude, deviceId, ownerId],
  );

  return result.changes === 1;
}
