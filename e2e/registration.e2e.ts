import { members } from "./members";
import { randomUUID } from "node:crypto";
import { test } from "@e2e-dev/web";
import { expect } from "e2e";
import { mockIssuer } from "../test/issuer";
import { z } from "zod";

const sessionCookie = "better-auth.session_token";

const savedFriends = z.array(
  z.object({
    id: z.string(),
    short_name: z.string(),
    latitude: z.number().nullable(),
    longitude: z.number().nullable(),
  }),
);

function signedIn(token: string) {
  return { cookie: `${sessionCookie}=${token}` };
}

test("a group member registers a device and shares its location only with the group", async ({
  app,
  screen,
  browser,
}) => {
  const [ownerId, friendId] = members;

  const issuer = await mockIssuer(39518);

  const login = async (subject: string) =>
    (await issuer.login((request) => fetch(request), app.baseUrl, subject)).cookie?.slice(
      sessionCookie.length + 1,
    );

  try {
    const owner = z.string().parse(await login(ownerId));
    const friend = z.string().parse(await login(friendId));
    expect(await login("outsider")).toBeUndefined();

    const outsider = "invalid";
    const id = `ci-${randomUUID()}`;
    const takenId = `ci-taken-${randomUUID()}`;

    const session = await fetch(`${app.baseUrl}/api/auth/get-session`);

    expect(session.status).toBe(200);
    expect(await session.json()).toBeNull();
    expect((await fetch(`${app.baseUrl}/api/friends`)).status).toBe(401);
    expect(
      (await fetch(`${app.baseUrl}/api/friends`, { headers: signedIn(outsider) })).status,
    ).toBe(401);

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
      body: new URLSearchParams({
        id,
        lat: "0",
        lon: "1",
        recorded_at: String(Date.now() - 3600000),
      }),
    });

    expect(location.status).toBe(200);

    const delayed = await fetch(`${app.baseUrl}/api/friends`, {
      method: "POST",
      headers: signedIn(owner),
      body: new URLSearchParams({
        id,
        lat: "2",
        lon: "3",
        recorded_at: String(Date.now() - 7200000),
      }),
    });

    expect(delayed.status).toBe(409);

    const friends = await fetch(`${app.baseUrl}/api/friends`, { headers: signedIn(friend) });
    const saved = savedFriends.parse(await friends.json());

    expect(saved.find((device) => device.id === id)).toEqual({
      id,
      short_name: "CI Trail Friend",
      latitude: 0,
      longitude: 1,
    });

    const checkDashboard = async (value: string) => {
      await browser.setCookies([
        { url: app.baseUrl, name: sessionCookie, value, httpOnly: true, sameSite: "Lax" },
      ]);
      await app.open("/dashboard");

      const list = screen.getByRole("region", { name: "Friends list" });

      await expect(list).toContainText("CI Trail Friend");
      await expect(list).toContainText("Location: 0.000000, 1.000000");
      await expect(list).toContainText("Updated 1 hour ago");
    };

    await checkDashboard(owner);
    await checkDashboard(friend);
  } finally {
    issuer.close();
  }
});
