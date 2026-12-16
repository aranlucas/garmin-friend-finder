import { randomUUID } from "node:crypto";
import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { encode } from "next-auth/jwt";
import { z } from "zod";

// GitHub OAuth cannot run in CI, so the test signs Auth.js session cookies with the app's
// disposable AUTH_SECRET. Over plain http, Auth.js reads this cookie name.
const sessionCookie = "authjs.session-token";

const savedFriends = z.array(
  z.object({
    id: z.string(),
    short_name: z.string(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
  }),
);

function sessionToken(githubUserId: string): Promise<string> {
  return encode({
    token: { sub: githubUserId, name: `Member ${githubUserId}` },
    secret: z.string().min(1).parse(process.env.AUTH_SECRET),
    salt: sessionCookie,
  });
}

function signedIn(token: string) {
  return { cookie: `${sessionCookie}=${token}` };
}

test("a group member registers a device and shares its location only with the group", async ({
  app,
  screen,
  browser,
}) => {
  const [ownerId, friendId] = z
    .array(z.string().regex(/^\d+$/))
    .min(2)
    .parse(process.env.ALLOWED_GITHUB_USER_IDS?.split(","));

  const [owner, friend, outsider] = await Promise.all([
    sessionToken(ownerId),
    sessionToken(friendId),
    sessionToken("999999999999"),
  ]);

  const id = `ci-${randomUUID()}`;
  const takenId = `ci-taken-${randomUUID()}`;

  const session = await fetch(`${app.baseUrl}/api/auth/session`);

  expect(session.status).toBe(200);
  expect(await session.json()).toBeNull();
  expect((await fetch(`${app.baseUrl}/api/friends`)).status).toBe(401);
  expect((await fetch(`${app.baseUrl}/api/friends`, { headers: signedIn(outsider) })).status).toBe(
    401,
  );

  const friendRegistration = await fetch(`${app.baseUrl}/api/account/register`, {
    method: "POST",
    headers: { ...signedIn(friend), "Content-Type": "application/json" },
    body: JSON.stringify({ id: takenId, shortName: "CI Friend" }),
  });

  expect(friendRegistration.status).toBe(200);

  await browser.setCookies([
    { url: app.baseUrl, name: sessionCookie, value: owner, httpOnly: true, sameSite: "Lax" },
  ]);
  await app.open("/account/register");
  await screen.getByLabel("Device ID", { exact: true }).fill(takenId);
  await screen.getByLabel("Short Name").fill("CI Trail Friend");
  await screen.getByRole("button", { name: "Register", exact: true }).tap();
  await expect(
    screen.getByRole("alert").filter({ hasText: "This device ID is already registered." }),
  ).toContainText("This device ID is already registered.");

  await screen.getByLabel("Device ID", { exact: true }).fill(id);
  await screen.getByRole("button", { name: "Register", exact: true }).tap();
  await expect(browser).toHaveURL("/");
  expect(
    (await fetch(`${app.baseUrl}/api/account?id=${id}`, { headers: signedIn(owner) })).status,
  ).toBe(200);

  const takeover = await fetch(`${app.baseUrl}/api/friends`, {
    method: "POST",
    headers: signedIn(friend),
    body: new URLSearchParams({ id, lat: "45", lon: "45" }),
  });

  expect(takeover.status).toBe(404);

  const location = await fetch(`${app.baseUrl}/api/friends`, {
    method: "POST",
    headers: signedIn(owner),
    body: new URLSearchParams({ id, lat: "0", lon: "1" }),
  });

  expect(location.status).toBe(200);

  const friends = await fetch(`${app.baseUrl}/api/friends`, { headers: signedIn(friend) });
  const saved = savedFriends.parse(await friends.json());

  expect(saved.find((device) => device.id === id)).toEqual({
    id,
    short_name: "CI Trail Friend",
    latitude: 0,
    longitude: 1,
  });
});
