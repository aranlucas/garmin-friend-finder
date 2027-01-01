import { DatabaseSync } from "node:sqlite";
import { test, expect, vi, afterEach } from "vitest";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAuth, getAuth, readMember } from "@/auth";
import { mockIssuer } from "./issuer";

afterEach(() => vi.unstubAllEnvs());

test("only verified shared subjects in the current group get access", async () => {
  const upstream = await mockIssuer();
  const db = new DatabaseSync(":memory:");
  const origin = "http://localhost:3000";

  try {
    vi.stubEnv("BETTER_AUTH_URL", origin);
    vi.stubEnv("BETTER_AUTH_CLIENT_ID", "test");
    vi.stubEnv("BETTER_AUTH_CLIENT_SECRET", "fixture");
    vi.stubEnv("BETTER_AUTH_SECRET", crypto.randomUUID());
    vi.stubEnv("ALLOWED_USER_SUBS", "");
    await expect(createAuth(db, upstream.issuer)).rejects.toThrow("ALLOWED_USER_SUBS");
    vi.stubEnv("ALLOWED_USER_SUBS", "member-A, member-B");
    const local = await createAuth(db, upstream.issuer);
    expect(await readMember(local, new Headers())).toBeNull();
    const { cookie, params, redirect } = await upstream.login(local.handler, origin, "member-A");
    expect(redirect).toBe(origin + "/api/auth/callback/sidequest");
    expect(params.get("code_challenge_method")).toBe("S256");
    expect(params.get("scope")?.split(" ").toSorted()).toEqual(["email", "openid", "profile"]);
    expect(cookie).toBeTruthy();
    const headers = new Headers({ cookie: cookie ?? "" });
    expect(await readMember(local, headers)).toMatchObject({
      user: { id: "member-A", name: "Member", email: "member-a@example.test" },
    });

    for (const error of [
      "issuer",
      "audience",
      "expired",
      "signature",
      "scope",
      "nonce",
      "mismatch",
    ]) {
      expect(
        // oxlint-disable-next-line no-await-in-loop -- The mock issuer serves one authorization code at a time.
        (await upstream.login(local.handler, origin, "member-A", error)).cookie,
        error,
      ).toBeUndefined();
    }

    const diagnostic = vi.spyOn(process.stderr, "write").mockReturnValue(true);

    for (const error of ["userinfo-disconnect", "userinfo-not-json"]) {
      // oxlint-disable-next-line no-await-in-loop -- The mock issuer serves one authorization code at a time.
      const { cookie: refused, response } = await upstream.login(
        local.handler,
        origin,
        "member-A",
        error,
      );

      expect(refused, error).toBeUndefined();
      expect(response.status, error).toBe(302);
      expect(response.headers.get("location"), error).toContain("error=unable_to_get_user_info");
    }

    expect(
      diagnostic.mock.calls.filter(([line]) => String(line).includes('"event":"sign_in_failed"')),
    ).toHaveLength(2);
    diagnostic.mockRestore();

    // Even a valid UserInfo response cannot replace a nonce-bound ID token.
    const beforeMissing = upstream.userInfoRequests();
    const missing = await upstream.login(local.handler, origin, "member-B", "absent");
    expect(missing.cookie).toBeUndefined();
    expect(upstream.userInfoRequests()).toBe(beforeMissing);
    const fallback = await upstream.login(local.handler, origin, "member-B", "no-email");
    expect(
      (await readMember(local, new Headers({ cookie: fallback.cookie ?? "" })))?.user.email,
    ).toBe("member-b@users.sidequest.invalid");

    expect((await upstream.login(local.handler, origin, "outside")).cookie).toBeUndefined();
    vi.stubEnv("ALLOWED_USER_SUBS", "member-B");
    expect(await readMember(local, headers)).toBeNull();
  } finally {
    upstream.close();
    db.close();
  }
});

test.each([
  ["https://other.example/api/auth", "RS256"],
  ["https://auth.lucasarango.space/api/auth", "RS384"],
])("rejects matching discovery and token for %s with %s", async (issuer, algorithm) => {
  const upstream = await mockIssuer(0, issuer, algorithm);
  const db = new DatabaseSync(":memory:");
  const origin = "http://localhost:3000";

  try {
    vi.stubEnv("BETTER_AUTH_URL", origin);
    vi.stubEnv("BETTER_AUTH_CLIENT_ID", "test");
    vi.stubEnv("BETTER_AUTH_CLIENT_SECRET", "fixture");
    vi.stubEnv("BETTER_AUTH_SECRET", crypto.randomUUID());
    vi.stubEnv("ALLOWED_USER_SUBS", "member-A");
    const local = await createAuth(db, upstream.issuer);
    const result = await upstream.login(local.handler, origin, "member-A");
    expect(result.cookie).toBeUndefined();
  } finally {
    upstream.close();
    db.close();
  }
});

test("a configured database path whose folder is missing fails instead of creating the folder", () => {
  const missing = path.join(mkdtempSync(path.join(tmpdir(), "friends-")), "unmounted");
  vi.stubEnv("DATABASE_PATH", path.join(missing, "friends.db"));

  expect(() => getAuth()).toThrow("unable to open database file");
  expect(existsSync(missing)).toBe(false);
});
