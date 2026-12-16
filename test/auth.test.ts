import { randomUUID } from "node:crypto";
import { encode, type JWT } from "next-auth/jwt";
import { NextRequest } from "next/server";
import { afterEach, expect, test, vi } from "vitest";
import { authConfig, handlers } from "@/auth";

// Auth.js reads its secret when @/auth loads, so it is stubbed before imports run.
const secret = vi.hoisted(() => {
  const value = "test-only-auth-secret-with-no-production-access";
  vi.stubEnv("AUTH_SECRET", value);

  return value;
});

const sessionCookie = "authjs.session-token";

const githubAccount = (providerAccountId: string) => ({
  provider: "github",
  type: "oauth" as const,
  providerAccountId,
});

afterEach(() => vi.unstubAllEnvs());

/** Reads a session through the real Auth.js handler, as the browser's session request does. */
async function readSession(token: JWT) {
  const cookie = `${sessionCookie}=${await encode({ token, secret, salt: sessionCookie })}`;

  const response = await handlers.GET(
    new NextRequest("http://localhost/api/auth/session", { headers: { cookie } }),
  );

  const session: unknown = await response.json();

  return { session, cookies: response.headers.getSetCookie() };
}

test("only allowlisted GitHub user IDs can sign in", () => {
  const user = { id: randomUUID() };
  vi.stubEnv("ALLOWED_GITHUB_USER_IDS", "1001, 1002");

  expect(authConfig.callbacks.signIn({ user, account: githubAccount("1002") })).toBe(true);
  expect(authConfig.callbacks.signIn({ user, account: githubAccount("3003") })).toBe(false);

  // Logins can be renamed and re-registered by someone else, so they never match.
  vi.stubEnv("ALLOWED_GITHUB_USER_IDS", "octocat");
  expect(
    authConfig.callbacks.signIn({
      user,
      account: githubAccount("583231"),
      profile: { login: "octocat" },
    }),
  ).toBe(false);

  vi.stubEnv("ALLOWED_GITHUB_USER_IDS", "");
  expect(authConfig.callbacks.signIn({ user, account: githubAccount("1001") })).toBe(false);
});

test("sign-in keys the session to the GitHub user ID, not Auth.js's per-sign-in user ID", () => {
  vi.stubEnv("ALLOWED_GITHUB_USER_IDS", "1001");
  const perSignInId = randomUUID();

  const token = authConfig.callbacks.jwt({
    token: { sub: perSignInId, name: "Trail Friend" },
    user: { id: perSignInId },
    account: githubAccount("1001"),
  });

  expect(token).toEqual({ sub: "1001", name: "Trail Friend" });
});

test("a member's session exposes their GitHub user ID", async () => {
  vi.stubEnv("ALLOWED_GITHUB_USER_IDS", "1001,1002");
  const { session } = await readSession({ sub: "1002", name: "Trail Friend" });

  expect(session).toMatchObject({ user: { id: "1002", name: "Trail Friend" } });
});

test.each([
  ["a member removed from the allowlist", "1002"],
  ["a session issued before GitHub IDs were recorded", randomUUID()],
])("%s is signed out on their next request", async (_case, sub) => {
  vi.stubEnv("ALLOWED_GITHUB_USER_IDS", "1001");
  const { session, cookies } = await readSession({ sub, name: "Trail Friend" });

  expect(session).toBeNull();
  expect(cookies.some((cookie) => cookie.startsWith(`${sessionCookie}=;`))).toBe(true);
});
