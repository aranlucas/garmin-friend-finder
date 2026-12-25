import { expect, test } from "vitest";
import { mockIssuer } from "./issuer";
import { issuerTransport } from "./shared-auth-transport";

const sharedAuth = "https://auth.aranlucas.workers.dev/api/auth";

test("only shared Auth requests leave the app, and only to the local issuer", async () => {
  const upstream = await mockIssuer();

  try {
    const send = issuerTransport(upstream.issuer, fetch);

    // The credentials and body must arrive: the issuer refuses a token request without them.
    const token = await send(sharedAuth + "/token", {
      method: "POST",
      headers: { authorization: "Basic " + btoa("test:fixture") },
      body: new URLSearchParams({ code: "code" }),
    });

    expect(token.status).toBe(200);
    expect((await send(upstream.issuer + "/keys")).status).toBe(200);

    await expect(send("https://auth.aranlucas.workers.dev/other")).rejects.toThrow("Blocked");
    await expect(send(sharedAuth + ".example.com/keys")).rejects.toThrow("Blocked");
    await expect(send("http://127.0.0.1:1/keys")).rejects.toThrow("Blocked");
    await expect(send("https://connect.garmin.com/")).rejects.toThrow("Blocked");
  } finally {
    upstream.close();
  }
});

test("refuses an issuer that is not on loopback", () => {
  expect(() => issuerTransport("https://auth.example.com", fetch)).toThrow("loopback");
});
