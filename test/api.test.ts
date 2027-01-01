import type { Session } from "@/auth";
import { type Database } from "sqlite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { NextRequest } from "next/server";
import { GET as accountStatus } from "@/app/api/account/route";
import { POST as register } from "@/app/api/account/register/route";
import { GET as getFriends, POST as updateLocation } from "@/app/api/friends/route";
import { openDatabase } from "@/lib/db";

interface SignedInState {
  session: Session | null;
}

const auth = vi.hoisted((): SignedInState => ({ session: null }));

// oxlint-disable-next-line anti-slop/no-module-mocking -- Better Auth reads sessions from Next.js request scope, which route tests cannot create; test/auth.test.ts covers the real session callbacks.
vi.mock("@/auth", () => ({ auth: () => Promise.resolve(auth.session) }));

// Shared subjects. The allowlist (the group) holds MEMBER and FRIEND; FORMER_MEMBER was removed
// after registering a device.
const MEMBER = "1001";
const FRIEND = "1002";
const FORMER_MEMBER = "2001";
const timestamp: unknown = expect.any(Number);

let database: Database;

let previousPromise: Promise<Database> | undefined;

function signInAs(subject: string | null) {
  auth.session =
    subject === null ? null : { user: { id: subject }, expires: "2099-01-01T00:00:00.000Z" };
}

beforeEach(async () => {
  vi.stubEnv("ALLOWED_USER_SUBS", `${MEMBER},${FRIEND}`);
  signInAs(MEMBER);
  previousPromise = globalThis.dbPromise;
  database = await openDatabase(":memory:");
  globalThis.dbPromise = Promise.resolve(database);
  await database.exec(`
    INSERT INTO users (id, short_name, owner_sub) VALUES
      ('current-user', 'Current', '${MEMBER}'),
      ('other-user', 'Other', '${FRIEND}'),
      ('former-device', 'Former', '${FORMER_MEMBER}'),
      ('legacy-device', 'Legacy', NULL);
    INSERT INTO locations (user_id, latitude, longitude) VALUES ('other-user', 0, 1), ('former-device', 2, 3), ('legacy-device', 4, 5);
  `);
});

afterEach(async () => {
  globalThis.dbPromise = previousPromise;
  await database.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function registrationRequest(body: string): Request {
  return new Request("http://localhost/api/account/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

function registration(id: string, shortName: string): Request {
  return registrationRequest(JSON.stringify({ id, shortName }));
}

function locationRequest(id: string, lat: string, lon: string, recordedAt?: string): Request {
  const body = new URLSearchParams({ id, lat, lon });

  if (recordedAt !== undefined) {
    body.set("recorded_at", recordedAt);
  }

  return new Request("http://localhost/api/friends", {
    method: "POST",
    body,
  });
}

function allLocations() {
  return database.all("SELECT * FROM locations ORDER BY user_id");
}

describe("registration boundary", () => {
  test.each([
    "null",
    '{"id":"new-device"}',
    '{"shortName":"Name"}',
    '{"id":123,"shortName":"Name"}',
    '{"id":"new-device","shortName":null}',
    '{"id":"   ","shortName":"Name"}',
    "{invalid json",
  ])("rejects invalid JSON input %s without registering a device", async (body) => {
    const response = await register(registrationRequest(body));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid registration data" });
    expect(await database.get("SELECT id FROM users WHERE id = 'new-device'")).toBeUndefined();
  });

  test.each([
    ["signed-out callers", null],
    ["former group members", FORMER_MEMBER],
  ])("%s cannot register devices", async (_caller, subject) => {
    signInAs(subject);
    const response = await register(registration("new-device", "Intruder"));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(await database.get("SELECT id FROM users WHERE id = 'new-device'")).toBeUndefined();
  });

  test("registration links the new device to the signed-in member", async () => {
    signInAs(FRIEND);
    const response = await register(registration("new-device", "Trail friend"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "new-device", short_name: "Trail friend" });
    expect(await database.get("SELECT owner_sub FROM users WHERE id = 'new-device'")).toEqual({
      owner_sub: FRIEND,
    });
  });

  test("spaces around a pasted device ID do not stop its location uploads", async () => {
    const response = await register(registration(" new-device ", " Trail friend "));

    expect(await response.json()).toEqual({ id: "new-device", short_name: "Trail friend" });
    expect((await updateLocation(locationRequest("new-device", "1", "2"))).status).toBe(200);
  });

  test("independent registrations can share the connection concurrently", async () => {
    const responses = await Promise.all([
      register(registration("new-device", "First")),
      register(registration("second-device", "Second")),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(
      await database.all(
        "SELECT id, short_name, owner_sub FROM users WHERE id IN ('new-device', 'second-device') ORDER BY id",
      ),
    ).toEqual([
      { id: "new-device", short_name: "First", owner_sub: MEMBER },
      { id: "second-device", short_name: "Second", owner_sub: MEMBER },
    ]);
  });

  test("retrying after a lost registration response leaves exactly one device", async () => {
    const first = await register(registration("new-device", "Trail friend"));
    expect(first.status).toBe(200);

    const retry = await register(registration("new-device", "Trail friend"));
    expect(retry.status).toBe(409);
    expect(await retry.json()).toEqual({ error: "Device already registered" });
    expect(
      await database.all("SELECT id, short_name, owner_sub FROM users WHERE id = 'new-device'"),
    ).toEqual([{ id: "new-device", short_name: "Trail friend", owner_sub: MEMBER }]);
  });

  test("a device ID can only be won by one of two concurrent registrations", async () => {
    signInAs(MEMBER);
    const mine = register(registration("contested", "Mine"));
    signInAs(FRIEND);
    const theirs = register(registration("contested", "Theirs"));
    const responses = await Promise.all([mine, theirs]);

    expect(
      responses.map((response) => response.status).toSorted((left, right) => left - right),
    ).toEqual([200, 409]);
    const winner = responses.findIndex((response) => response.status === 200);
    expect(
      await database.all("SELECT id, short_name, owner_sub FROM users WHERE id = 'contested'"),
    ).toEqual([
      {
        id: "contested",
        short_name: ["Mine", "Theirs"][winner],
        owner_sub: [MEMBER, FRIEND][winner],
      },
    ]);
  });

  test("registration cannot take over another member's device or an unowned legacy device", async () => {
    signInAs(FRIEND);

    for (const id of ["current-user", "legacy-device"]) {
      // Each response is checked before the next request uses the shared fixture.
      // oxlint-disable-next-line eslint/no-await-in-loop
      const response = await register(registration(id, "Takeover"));

      expect(response.status).toBe(409);
    }

    expect(
      await database.all(
        "SELECT id, short_name, owner_sub FROM users WHERE id IN ('current-user', 'legacy-device') ORDER BY id",
      ),
    ).toEqual([
      { id: "current-user", short_name: "Current", owner_sub: MEMBER },
      { id: "legacy-device", short_name: "Legacy", owner_sub: null },
    ]);
  });

  test("a rejected registration cannot roll back another request's successful location update", async () => {
    const reachedLookup = Promise.withResolvers<void>();
    const continueRegistration = Promise.withResolvers<void>();
    const get = database.get.bind(database);
    let paused = false;

    vi.spyOn(database, "get").mockImplementation(async (...args) => {
      const result = await get<unknown>(...args);

      if (!paused) {
        paused = true;
        reachedLookup.resolve();
        await continueRegistration.promise;
      }

      return result;
    });

    const response = register(registration("other-user", "Duplicate"));

    try {
      await reachedLookup.promise;
      expect((await updateLocation(locationRequest("current-user", "12", "34"))).status).toBe(200);
    } finally {
      continueRegistration.resolve();
      await response;
    }

    expect((await response).status).toBe(409);
    expect(await database.get("SELECT * FROM locations WHERE user_id = 'current-user'")).toEqual({
      user_id: "current-user",
      updated_at: timestamp,
      latitude: 12,
      longitude: 34,
    });
  });

  test("a storage failure during registration rolls back the device and allows retry", async () => {
    // Migration 003's trigger deletes legacy codes for a new device in the same statement.
    await database.exec(`
      INSERT INTO verification_codes (code, user_id) VALUES ('legacy-code', 'new-device');
      CREATE TRIGGER reject_code_consumption BEFORE DELETE ON verification_codes
      BEGIN
        SELECT RAISE(ABORT, 'Private code-consumption failure');
      END;
    `);
    const diagnostic = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const response = await register(registration("new-device", "Pending"));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Failed to register" });
    expect(diagnostic).toHaveBeenCalledWith(
      `${JSON.stringify({ level: "error", event: "registration_failed", error: "Error" })}\n`,
    );
    expect(await database.get("SELECT id FROM users WHERE id = 'new-device'")).toBeUndefined();

    await database.exec("DROP TRIGGER reject_code_consumption");
    expect((await register(registration("new-device", "Pending"))).status).toBe(200);
    expect(await database.all("SELECT * FROM verification_codes")).toEqual([]);
  });
});

describe("friend location boundary", () => {
  test.each([
    ["", "0", "0"],
    ["current-user", "0", ""],
    ["current-user", " ", "0"],
    ["current-user", "NaN", "0"],
    ["current-user", "91", "0"],
    ["current-user", "-91", "0"],
    ["current-user", "0", "181"],
    ["current-user", "0", "-181"],
  ])("rejects invalid coordinates %s / %s / %s", async (id, lat, lon) => {
    const response = await updateLocation(locationRequest(id, lat, lon));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "bad request" });
    expect(await database.all("SELECT * FROM locations WHERE user_id = 'current-user'")).toEqual(
      [],
    );
  });

  test.each(["id", "lat"])("rejects file values for %s", async (field) => {
    const body = new FormData();
    body.set("id", "current-user");
    body.set("lat", "0");
    body.set("lon", "0");
    body.set(field, new File(["0"], "coordinate.txt"));

    const response = await updateLocation(
      new Request("http://localhost/api/friends", { method: "POST", body }),
    );

    expect(response.status).toBe(400);
  });

  test("rejects an unsupported request body", async () => {
    const response = await updateLocation(
      new Request("http://localhost/api/friends", { method: "POST", body: "not form data" }),
    );

    expect(response.status).toBe(400);
  });

  test.each([
    ["signed-out callers", null, "current-user"],
    ["former group members", FORMER_MEMBER, "former-device"],
  ])("%s cannot read or write locations", async (_caller, subject, ownDevice) => {
    signInAs(subject);
    const before = await allLocations();

    const listing = await getFriends();
    const update = await updateLocation(locationRequest(ownDevice, "10", "20"));

    expect([listing.status, update.status]).toEqual([401, 401]);
    expect(await listing.json()).toEqual({ error: "unauthorized" });
    expect(await allLocations()).toEqual(before);
  });

  test.each(["other-user", "former-device", "legacy-device", "missing-device"])(
    "a member cannot update %s, which they do not own",
    async (id) => {
      const before = await allLocations();
      const response = await updateLocation(locationRequest(id, "10", "20"));

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "device not found" });
      expect(await allLocations()).toEqual(before);
    },
  );

  test("listings contain only devices owned by current group members", async () => {
    signInAs(FRIEND);
    const response = await getFriends();

    expect(response.status).toBe(200);
    expect(
      z
        .array(z.looseObject({ id: z.string() }))
        .parse(await response.json())
        .toSorted((left, right) => left.id.localeCompare(right.id)),
    ).toEqual([
      { id: "current-user", short_name: "Current", latitude: null, longitude: null },
      { id: "other-user", short_name: "Other", latitude: 0, longitude: 1 },
    ]);
  });

  test("only a newer observation replaces a saved position, including legacy rows", async () => {
    signInAs(FRIEND);

    const device = "other-user";

    const share = (time: string, lat: string) =>
      updateLocation(locationRequest(device, lat, "1", time));

    expect((await share("1700000000000", "10")).status).toBe(200);
    const saved = await allLocations();

    const delayed = await share("1699999999999", "20");
    expect(delayed.status).toBe(409);
    expect(await delayed.json()).toEqual({ error: "location is not newer" });
    expect((await share("1700000000000", "20")).status).toBe(409);

    signInAs(MEMBER);
    expect((await share("1699999999999", "30")).status).toBe(404);
    expect(await allLocations()).toEqual(saved);

    signInAs(FRIEND);
    expect((await share("1700000000001", "40")).status).toBe(200);
    expect(
      await database.get("SELECT latitude, updated_at FROM locations WHERE user_id = 'other-user'"),
    ).toEqual({
      latitude: 40,
      updated_at: 1700000000001,
    });
  });

  test.each(["", "-1", "1.5", "bad", "1700000000001"])(
    "rejects invalid or future recorded_at %j without writing",
    async (value) => {
      vi.spyOn(Date, "now").mockReturnValue(1700000000000);
      const before = await allLocations();
      const response = await updateLocation(locationRequest("current-user", "0", "1", value));
      expect(response.status).toBe(400);
      expect(await allLocations()).toEqual(before);
    },
  );

  test("stores zero coordinates and returns other group devices with distance and bearing", async () => {
    const response = await updateLocation(locationRequest("current-user", "0", "0"));

    expect(response.status).toBe(200);
    expect(await database.get("SELECT * FROM locations WHERE user_id = 'current-user'")).toEqual({
      user_id: "current-user",
      updated_at: timestamp,
      latitude: 0,
      longitude: 0,
    });

    const friends = z.array(z.looseObject({ distance: z.number() })).parse(await response.json());

    expect(friends).toHaveLength(1);
    const { distance, ...friend } = friends[0];

    expect(distance).toBeCloseTo((Math.PI * 20902231) / 180, 3);
    expect(friend).toEqual({
      id: "other-user",
      short_name: "Other",
      latitude: 0,
      longitude: 1,
      bearing: 90,
    });
  });

  test.each([
    ["-90", "-180"],
    ["90", "180"],
  ])("accepts finite coordinates %s / %s", async (lat, lon) => {
    expect((await updateLocation(locationRequest("current-user", lat, lon))).status).toBe(200);
  });

  test("returns zero for coincident friends and a finite distance for antipodal friends", async () => {
    await database.exec(`
      UPDATE locations SET latitude = 58, longitude = 180 WHERE user_id = 'other-user';
      INSERT INTO users (id, short_name, owner_sub) VALUES ('nearby', 'Nearby', '${FRIEND}');
      INSERT INTO locations (user_id, latitude, longitude) VALUES ('nearby', -58, 0);
    `);

    const response = await updateLocation(locationRequest("current-user", "-58", "0"));

    const friends = z
      .array(z.object({ id: z.string(), distance: z.number() }))
      .parse(await response.json());

    expect(response.status).toBe(200);
    expect(friends).toHaveLength(2);
    expect(friends.find(({ id }) => id === "nearby")?.distance).toBe(0);
    expect(friends.find(({ id }) => id === "other-user")?.distance).toBeCloseTo(
      Math.PI * 20902231,
      3,
    );
  });

  test("returns a sanitized error when storage fails", async () => {
    await database.exec("DROP TABLE locations");
    const diagnostic = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const response = await updateLocation(locationRequest("current-user", "0", "0"));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "database error" });
    expect(diagnostic).toHaveBeenCalledWith(
      `${JSON.stringify({ level: "error", event: "friends_failed", error: "Error" })}\n`,
    );
  });
});

test("account status requires a member and distinguishes absent devices", async () => {
  expect(
    (await accountStatus(new NextRequest("http://localhost/api/account?id=current-user"))).status,
  ).toBe(200);
  expect(
    (await accountStatus(new NextRequest("http://localhost/api/account?id=missing"))).status,
  ).toBe(204);

  signInAs(null);
  expect(
    (await accountStatus(new NextRequest("http://localhost/api/account?id=current-user"))).status,
  ).toBe(401);
});

test("listings retain unlocated devices and repeated updates refresh the timestamp and preserve fractional coordinates", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1700000000000);
  expect((await updateLocation(locationRequest("current-user", "12", "34"))).status).toBe(200);
  expect(await database.get("SELECT * FROM locations WHERE user_id = 'current-user'")).toEqual({
    user_id: "current-user",
    updated_at: 1700000000000,
    latitude: 12,
    longitude: 34,
  });
  clock.mockReturnValue(1700000060000);
  expect((await updateLocation(locationRequest("current-user", "-12.5", "150.25"))).status).toBe(
    200,
  );
  expect(await database.all("SELECT * FROM locations WHERE user_id = 'current-user'")).toEqual([
    { user_id: "current-user", latitude: -12.5, longitude: 150.25, updated_at: 1700000060000 },
  ]);
});

// Expected results follow the account protocol: malformed input cannot create devices, and
// registration must leave a usable account.
test("missing and blank status IDs return 400", async () => {
  expect((await accountStatus(new NextRequest("http://localhost/api/account"))).status).toBe(400);
  expect(
    (await accountStatus(new NextRequest("http://localhost/api/account?id=%20%20"))).status,
  ).toBe(400);
});

test("blank names cannot register a device or block a later valid registration", async () => {
  const before = await database.all("SELECT id FROM users ORDER BY id");

  for (const shortName of ["", "   "]) {
    // Each response is checked before the next request uses the shared fixture.
    // oxlint-disable-next-line eslint/no-await-in-loop
    const response = await register(registration("new-device", shortName));

    expect(response.status).toBe(400);
  }

  expect(await database.all("SELECT id FROM users ORDER BY id")).toEqual(before);
  expect((await register(registration("new-device", "Trail friend"))).status).toBe(200);
});

test("legacy accounts with empty names still report registered", async () => {
  await database.run("INSERT INTO users (id, short_name) VALUES ('empty-name', '')");
  expect(
    (await accountStatus(new NextRequest("http://localhost/api/account?id=empty-name"))).status,
  ).toBe(200);
});

test("account storage failures return generic errors and sanitized diagnostics", async () => {
  await database.exec("DROP TABLE locations; DROP TABLE users");
  const diagnostic = vi.spyOn(process.stderr, "write").mockReturnValue(true);

  const response = await accountStatus(
    new NextRequest("http://localhost/api/account?id=private-device"),
  );

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "database error" });
  expect(diagnostic).toHaveBeenCalledWith(
    `${JSON.stringify({ level: "error", event: "account_failed", error: "Error" })}\n`,
  );
});
