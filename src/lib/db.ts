import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";
import { type Database, open } from "sqlite";

declare global {
  var dbPromise: Promise<Database> | undefined;
}

const DEFAULT_DATABASE_PATH = path.join(".data", "friends.db");

export async function openDatabase(filename: string): Promise<Database> {
  const db = await open({
    filename,
    driver: sqlite3.Database,
  });

  try {
    await db.exec("PRAGMA foreign_keys = ON");
    await db.migrate({ migrationsPath: path.join(process.cwd(), "db/migrations") });

    if (process.env.NODE_ENV === "development" && process.env.SEED_DEMO_DATA === "true") {
      await db.exec(await readFile(path.join(process.cwd(), "db/seed.sql"), "utf8"));
    }

    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

async function openConfiguredDatabase(): Promise<Database> {
  const configuredPath = process.env.DATABASE_PATH;

  if (configuredPath !== undefined) {
    return openDatabase(configuredPath);
  }

  // Only the default directory is created; a configured path's directory must already exist.
  await mkdir(path.dirname(DEFAULT_DATABASE_PATH), { recursive: true });

  return openDatabase(DEFAULT_DATABASE_PATH);
}

export function getDb(): Promise<Database> {
  globalThis.dbPromise ??= openConfiguredDatabase().catch((error) => {
    globalThis.dbPromise = undefined;
    throw error;
  });

  return globalThis.dbPromise;
}
