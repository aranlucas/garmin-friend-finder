import type { Database } from "sqlite";

export interface Account {
  id: string;
  short_name: string;
}

/**
 * One statement creates the device for its owner, or nothing when the ID is taken. Migration 003's
 * trigger removes any legacy verification codes for the ID in the same statement transaction.
 */
export function registerAccount(
  db: Database,
  ownerId: string,
  id: string,
  shortName: string,
): Promise<Account | undefined> {
  return db.get<Account>(
    `INSERT INTO users (id, short_name, owner_github_id) VALUES (?, ?, ?)
     ON CONFLICT(id) DO NOTHING
     RETURNING id, short_name`,
    [id, shortName, ownerId],
  );
}

export function findAccount(db: Database, id: string) {
  return db.get<Account>("SELECT id, short_name FROM users WHERE id = ?", [id]);
}
