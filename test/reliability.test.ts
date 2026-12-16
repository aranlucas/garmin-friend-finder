import type { Session } from "next-auth";
import { type Database } from "sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/account/route";
import { POST as register } from "@/app/api/account/register/route";
import { openDatabase } from "@/lib/db";

const memberSession = vi.hoisted((): Session => ({
  user: { id: "1001" },
  expires: "2099-01-01T00:00:00.000Z",
}));

// oxlint-disable-next-line anti-slop/no-module-mocking -- Auth.js reads sessions from Next.js request scope, which route tests cannot create; test/auth.test.ts covers the real session callbacks.
vi.mock("@/auth", () => ({ auth: () => Promise.resolve(memberSession) }));

let database: Database;
let previousPromise: Promise<Database> | undefined;

beforeEach(async () => {
  vi.stubEnv("ALLOWED_GITHUB_USER_IDS", "1001");
  previousPromise = globalThis.dbPromise;
  database = await openDatabase(":memory:");
  globalThis.dbPromise = Promise.resolve(database);
});

afterEach(async () => {
  globalThis.dbPromise = previousPromise;
  await database.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function registration(shortName: string): Request {
  return new Request("http://localhost/api/account/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "device", shortName }),
  });
}

// Expected results follow the account protocol: malformed input cannot create devices, and
// registration must leave a usable account.
test("missing and blank status IDs return 400", async () => {
  expect((await GET(new NextRequest("http://localhost/api/account"))).status).toBe(400);
  expect((await GET(new NextRequest("http://localhost/api/account?id=%20%20"))).status).toBe(400);
});

test("blank names cannot register a device or block a later valid registration", async () => {
  for (const shortName of ["", "   "]) {
    // Each response is checked before the next request uses the shared fixture.
    // oxlint-disable-next-line eslint/no-await-in-loop
    const response = await register(registration(shortName));

    expect(response.status).toBe(400);
  }

  expect(await database.all("SELECT id FROM users")).toEqual([]);
  expect((await register(registration("Trail friend"))).status).toBe(200);
});

test("legacy accounts with empty names still report registered", async () => {
  await database.run("INSERT INTO users (id, short_name) VALUES ('legacy', '')");
  expect((await GET(new NextRequest("http://localhost/api/account?id=legacy"))).status).toBe(200);
});

test("account storage failures return generic errors and sanitized diagnostics", async () => {
  await database.exec("DROP TABLE users");
  const diagnostic = vi.spyOn(process.stderr, "write").mockReturnValue(true);

  const response = await GET(new NextRequest("http://localhost/api/account?id=private-device"));

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "database error" });
  expect(diagnostic).toHaveBeenCalledWith(
    `${JSON.stringify({ level: "error", event: "account_failed", error: "Error" })}\n`,
  );
});
