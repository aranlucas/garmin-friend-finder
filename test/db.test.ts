import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sqlite3 from "sqlite3";
import { Database, open } from "sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getDb } from "@/lib/db";
import { registerAccount } from "@/services/accounts";

let directory: string;

let filename: string;

let previousPromise: Promise<Database> | undefined;

const connections = new Set<Database>();

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "garmin-db-test-"));
  filename = path.join(directory, "synthetic.db");
  previousPromise = globalThis.dbPromise;
  globalThis.dbPromise = undefined;
  vi.stubEnv("DATABASE_PATH", filename);
  vi.stubEnv("SEED_DEMO_DATA", "false");
});

afterEach(async () => {
  await Promise.all([...connections].map((db) => db.close()));
  connections.clear();
  globalThis.dbPromise = previousPromise;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

async function connect() {
  const db = await getDb();
  connections.add(db);

  return db;
}

async function rawConnection() {
  const db = await open({ filename, driver: sqlite3.Database });
  connections.add(db);

  return db;
}

async function close(db: Database) {
  await db.close();
  connections.delete(db);
  globalThis.dbPromise = undefined;
}

test("concurrent callers can query a fresh database without demo data", async () => {
  vi.stubEnv("NODE_ENV", "development");

  const [users, codes] = await Promise.all([
    connect().then((db) => db.all("SELECT * FROM users")),
    connect().then((db) => db.all("SELECT * FROM verification_codes")),
  ]);

  expect(users).toEqual([]);
  expect(codes).toEqual([]);
});

test("upgrading from 005 keeps saved coordinates with an unknown update time", async () => {
  const migrationsPath = path.join(directory, "migrations");
  await cp("db/migrations", migrationsPath, {
    recursive: true,
    filter: (source) => source === "db/migrations" || /^00[1-5]-/.test(path.basename(source)),
  });
  const legacy = await rawConnection();
  await legacy.migrate({ migrationsPath });
  await legacy.exec(`
    INSERT INTO users (id, short_name, owner_sub) VALUES ('trail', 'Trail', '1001');
    INSERT INTO locations VALUES ('trail', 0, 1);
  `);
  await close(legacy);

  const db = await connect();

  expect(await db.all("SELECT * FROM locations")).toEqual([
    { user_id: "trail", latitude: 0, longitude: 1, updated_at: null },
  ]);
});

test("reopening an initialized database preserves records", async () => {
  const db = await connect();
  await db.exec(`
    INSERT INTO users VALUES ('keep', 'KEEP', NULL, '1001');
    INSERT INTO locations (user_id, latitude, longitude) VALUES ('keep', 47, -122);
    INSERT INTO verification_codes (code, user_id, created_at)
    VALUES ('pending', 'new-user', '2026-01-01 12:00:00');
  `);
  await close(db);

  const reopened = await connect();

  expect(await reopened.all("SELECT * FROM users")).toEqual([
    { id: "keep", short_name: "KEEP", owner_github_id: null, owner_sub: "1001" },
  ]);
  expect(await reopened.all("SELECT * FROM locations")).toEqual([
    { user_id: "keep", latitude: 47, longitude: -122, updated_at: null },
  ]);
  expect(await reopened.all("SELECT * FROM verification_codes")).toEqual([
    { code: "pending", user_id: "new-user", created_at: "2026-01-01 12:00:00" },
  ]);
});

test("adopts the old initializer's schema while preserving pending verification codes", async () => {
  const legacy = await rawConnection();
  await legacy.exec(
    await readFile(new URL("../db/migrations/001-initial.sql", import.meta.url), "utf8"),
  );
  await legacy.exec(`
    INSERT INTO users VALUES ('006-B4314-00', 'CUSTOM');
    INSERT INTO locations (user_id, latitude, longitude) VALUES ('006-B4314-00', 47, -122);
    INSERT INTO verification_codes (code, user_id, created_at)
    VALUES ('pending', 'new-user', '2026-01-01 12:00:00');
  `);
  await close(legacy);

  const db = await connect();

  expect(await db.all("SELECT * FROM users")).toEqual([
    { id: "006-B4314-00", short_name: "CUSTOM", owner_github_id: null, owner_sub: null },
  ]);
  expect(await db.all("SELECT * FROM locations")).toEqual([
    { user_id: "006-B4314-00", latitude: 47, longitude: -122, updated_at: null },
  ]);
  expect(await db.all("SELECT * FROM verification_codes")).toEqual([
    { code: "pending", user_id: "new-user", created_at: "2026-01-01 12:00:00" },
  ]);
  expect(await db.all("PRAGMA foreign_key_check")).toEqual([]);
});

test("enforces location foreign keys on every opened application connection", async () => {
  const db = await connect();

  await expect(
    db.run("INSERT INTO locations (user_id, latitude, longitude) VALUES ('missing', 0, 0)"),
  ).rejects.toThrow("FOREIGN KEY constraint failed");
  await db.run("INSERT INTO users (id, short_name) VALUES ('keep', 'KEEP')");
  await db.run("INSERT INTO locations (user_id, latitude, longitude) VALUES ('keep', 0, 0)");
  await expect(db.run("DELETE FROM users WHERE id = 'keep'")).rejects.toThrow(
    "FOREIGN KEY constraint failed",
  );
  await close(db);

  const reopened = await connect();
  await expect(
    reopened.run("INSERT INTO locations (user_id, latitude, longitude) VALUES ('missing', 0, 0)"),
  ).rejects.toThrow("FOREIGN KEY constraint failed");
});

test("migration failure rolls back changes, closes the connection, and allows retry", async () => {
  const legacy = await rawConnection();
  await legacy.exec(`
    CREATE TABLE verification_codes (code TEXT PRIMARY KEY, user_id TEXT NOT NULL);
    INSERT INTO verification_codes VALUES ('keep', 'pending-user');
  `);
  await close(legacy);
  const closeSpy = vi.spyOn(Database.prototype, "close");

  await expect(getDb()).rejects.toThrow("created_at");

  expect(closeSpy).toHaveBeenCalledOnce();
  const db = await rawConnection();
  expect(await db.all("SELECT * FROM verification_codes")).toEqual([
    { code: "keep", user_id: "pending-user" },
  ]);
  await db.exec("ALTER TABLE verification_codes ADD COLUMN created_at DATETIME");

  const retried = await connect();
  expect(await retried.all("SELECT * FROM verification_codes")).toEqual([
    { code: "keep", user_id: "pending-user", created_at: null },
  ]);
});

test("a database connection can be retried after correcting its path", async () => {
  vi.stubEnv("DATABASE_PATH", path.join(directory, "missing", "synthetic.db"));
  await expect(getDb()).rejects.toThrow("SQLITE_CANTOPEN");

  vi.stubEnv("DATABASE_PATH", filename);
  const db = await connect();
  expect(await db.all("SELECT * FROM users")).toEqual([]);
});

test("development demo seeding preserves edits and dependent locations", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("SEED_DEMO_DATA", "true");
  const db = await connect();

  expect(await db.all("SELECT * FROM users")).toEqual([
    { id: "006-B4314-00", short_name: "LA", owner_github_id: null, owner_sub: null },
  ]);
  await db.exec(`
    UPDATE users SET short_name = 'CUSTOM';
    INSERT INTO locations (user_id, latitude, longitude) VALUES ('006-B4314-00', 47, -122);
  `);
  await close(db);

  const reopened = await connect();
  expect(await reopened.all("SELECT * FROM users")).toEqual([
    { id: "006-B4314-00", short_name: "CUSTOM", owner_github_id: null, owner_sub: null },
  ]);
  expect(await reopened.all("SELECT * FROM locations")).toEqual([
    { user_id: "006-B4314-00", latitude: 47, longitude: -122, updated_at: null },
  ]);
});

test("production ignores the demo seed setting", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("SEED_DEMO_DATA", "true");
  const db = await connect();

  expect(await db.all("SELECT * FROM users")).toEqual([]);
});

test("registration is atomic across independent connections to the same database", async () => {
  const first = await connect();
  const second = await rawConnection();

  const results = await Promise.all([
    registerAccount(first, "1001", "new-device", "First"),
    registerAccount(second, "1002", "new-device", "Second"),
  ]);

  expect(results.filter((result) => result !== undefined)).toHaveLength(1);
  // The surviving row is one registration's complete name and owner, never a mix of both.
  expect([
    [{ id: "new-device", short_name: "First", owner_github_id: null, owner_sub: "1001" }],
    [{ id: "new-device", short_name: "Second", owner_github_id: null, owner_sub: "1002" }],
  ]).toContainEqual(await second.all("SELECT * FROM users"));
});

test("mapping previews without writes and applies once without changing assigned owners", async () => {
  const db = await connect();
  await db.exec(`INSERT INTO users VALUES ('a','A','123',NULL),('b','B','456',NULL),('c','C','123','existing');
 CREATE TEMP TABLE owner_map(github_id TEXT PRIMARY KEY, sub TEXT UNIQUE);
 INSERT INTO owner_map VALUES ('123','member-A');`);
  const sql = await readFile(new URL("../db/map-owners.sql", import.meta.url), "utf8");
  await db.exec(sql);
  expect(await db.get("SELECT owner_sub FROM users WHERE id='a'")).toEqual({ owner_sub: null });
  const apply = await readFile(new URL("../db/apply-owners.sql", import.meta.url), "utf8");
  await db.exec(apply + apply);
  expect(await db.all("SELECT owner_sub FROM users ORDER BY id")).toEqual([
    { owner_sub: "member-A" },
    { owner_sub: null },
    { owner_sub: "existing" },
  ]);
});
