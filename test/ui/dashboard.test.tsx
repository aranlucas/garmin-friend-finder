import { render, screen } from "@testing-library/react";
import type { Session } from "@/auth";
import { type Database } from "sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import DashboardPage from "@/app/dashboard/page";
import { openDatabase } from "@/lib/db";

interface SignedInState {
  session: Session | null;
}

const auth = vi.hoisted((): SignedInState => ({ session: null }));

// oxlint-disable-next-line anti-slop/no-module-mocking -- Isolate server authentication and browser-only Leaflet while asserting server-rendered coordinates from a real SQLite database.
vi.mock("@/auth", () => ({ auth: () => Promise.resolve(auth.session) }));

// oxlint-disable-next-line anti-slop/no-module-mocking -- Isolate server authentication and browser-only Leaflet while asserting server-rendered coordinates from a real SQLite database.
vi.mock("@/components/map-wrapper", () => ({ MapWrapper: () => null }));

let database: Database;
let previousPromise: Promise<Database> | undefined;

beforeEach(async () => {
  vi.stubEnv("ALLOWED_USER_SUBS", "1001,1002");
  auth.session = { user: { id: "1002", name: "Friend" }, expires: "2099-01-01T00:00:00.000Z" };
  previousPromise = globalThis.dbPromise;
  database = await openDatabase(":memory:");
  globalThis.dbPromise = Promise.resolve(database);
  await database.exec(`
    INSERT INTO users (id, short_name, owner_sub) VALUES
      ('zero', 'Equator friend', '1001'),
      ('former', 'Former member', '2001'),
      ('legacy', 'Unowned device', NULL);
    INSERT INTO locations (user_id, latitude, longitude) VALUES ('zero', 0, 0), ('former', 1, 1), ('legacy', 2, 2);
  `);
});

afterEach(async () => {
  globalThis.dbPromise = previousPromise;
  await database.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("dashboard displays the group's located devices, including zero latitude and longitude", async () => {
  render(await DashboardPage());

  expect(screen.getByText("Equator friend")).toBeDefined();
  expect(screen.getByText("Location: 0.000000, 0.000000")).toBeDefined();
  expect(screen.getByText("Last update unknown")).toBeDefined();
  expect(screen.queryByText("Former member")).toBeNull();
  expect(screen.queryByText("Unowned device")).toBeNull();
});

test("dashboard shows elapsed time since the saved update", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-01-01T12:00:00Z"));
  await database.run("UPDATE locations SET updated_at = ? WHERE user_id = 'zero'", [
    Date.parse("2026-01-01T11:55:00Z"),
  ]);

  render(await DashboardPage());

  expect(screen.getByText("Updated 5 minutes ago")).toBeDefined();
});

test("signed-in accounts outside the group are redirected before locations load", async () => {
  auth.session = { user: { id: "2001", name: "Former" }, expires: "2099-01-01T00:00:00.000Z" };

  await expect(DashboardPage()).rejects.toThrow("NEXT_REDIRECT");
});
