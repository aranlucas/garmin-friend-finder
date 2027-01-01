import { createServer } from "node:http";
import { once } from "node:events";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { z } from "zod";

export async function mockIssuer(
  port = 0,
  advertisedIssuer = "https://auth.lucasarango.space/api/auth",
  algorithm = "RS256",
) {
  const keys = await generateKeyPair(algorithm);
  const other = await generateKeyPair(algorithm);
  const jwk = await exportJWK(keys.publicKey);
  let issuer = "";
  let nonce = "";
  let sub = "";
  let userInfoRequests = 0;
  let fault = "";

  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");

    const url = new URL(req.url ?? "/", "http://issuer.test");

    // The person who signs in next, for driving the real browser journey.
    if (url.pathname === "/next-subject") {
      sub = url.searchParams.get("sub") ?? "";

      return void res.end(JSON.stringify({ sub }));
    }

    if (url.pathname === "/authorize") {
      nonce = url.searchParams.get("nonce") ?? "";
      const callback = new URL(z.string().parse(url.searchParams.get("redirect_uri")));
      callback.searchParams.set("state", url.searchParams.get("state") ?? "");
      callback.searchParams.set("code", "code");
      callback.searchParams.set("iss", advertisedIssuer);

      return void res.writeHead(302, { Location: callback.href }).end();
    }

    if (req.url === "/oauth2/userinfo") {
      userInfoRequests++;

      if (req.headers.authorization !== "Bearer fixture") {
        res.writeHead(401).end();

        return;
      }

      if (fault === "userinfo-disconnect") {
        return void res.destroy();
      }

      if (fault === "userinfo-not-json") {
        return void res.end("<html>Starting</html>");
      }

      return void res.end(
        JSON.stringify({
          sub: fault === "mismatch" ? "other" : sub,
          name: "Member",
          email: fault === "no-email" ? undefined : sub + "@example.test",
          email_verified: true,
        }),
      );
    }

    if (req.url === "/keys") {
      return void res.end(JSON.stringify({ keys: [{ ...jwk, kid: "test" }] }));
    }

    if (req.url === "/token") {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk: string) => {
        body += chunk;
      });
      req.on("end", () => {
        const params = new URLSearchParams(body);

        if (
          req.headers.authorization !== "Basic " + Buffer.from("test:fixture").toString("base64") ||
          params.has("client_secret") ||
          params.has("client_id")
        ) {
          res.writeHead(401).end(JSON.stringify({ error: "invalid_client" }));

          return;
        }

        void new SignJWT({
          nonce: fault === "nonce" ? "wrong" : nonce,
        })
          .setProtectedHeader({ alg: algorithm, kid: "test" })
          .setIssuer(fault === "issuer" ? "https://invalid.example" : advertisedIssuer)
          .setAudience(fault === "audience" ? "wrong" : "test")
          .setSubject(sub)
          .setIssuedAt()
          .setExpirationTime(fault === "expired" ? 1 : "5m")
          .sign(fault === "signature" ? other.privateKey : keys.privateKey)
          .then((idToken) =>
            res.end(
              JSON.stringify({
                access_token: "fixture",
                token_type: "Bearer",
                scope: fault === "scope" ? "openid email" : "openid profile email",
                id_token: fault === "absent" ? undefined : idToken,
              }),
            ),
          )
          .catch(() => res.destroy());
      });

      return;
    }

    res.end(
      JSON.stringify({
        issuer: advertisedIssuer,
        authorization_endpoint: issuer + "/authorize",
        userinfo_endpoint: issuer + "/oauth2/userinfo",
        token_endpoint: issuer + "/token",
        jwks_uri: issuer + "/keys",
        id_token_signing_alg_values_supported: [algorithm],
      }),
    );
  });

  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  issuer = "http://127.0.0.1:" + z.object({ port: z.number() }).parse(server.address()).port;

  return {
    issuer,
    userInfoRequests: () => userInfoRequests,
    close: () => server.close(),
    async login(
      request: (req: Request) => Promise<Response>,
      origin: string,
      subject: string,
      error = "",
    ) {
      const start = await request(
        new Request(origin + "/api/auth/sign-in/social", {
          method: "POST",
          headers: { "content-type": "application/json", origin },
          body: JSON.stringify({ provider: "sidequest", callbackURL: origin + "/dashboard" }),
        }),
      );

      const url = new URL(z.object({ url: z.string() }).parse(await start.json()).url);
      const params = url.searchParams;
      nonce = z.string().min(1).parse(params.get("nonce"));
      sub = subject;
      fault = error;
      const callback = new URL(z.string().parse(params.get("redirect_uri")));
      const redirect = callback.href;
      callback.searchParams.set("state", z.string().parse(params.get("state")));
      callback.searchParams.set("code", "code");
      callback.searchParams.set("iss", advertisedIssuer);

      const response = await request(
        new Request(callback, {
          redirect: "manual",
          headers: {
            cookie: start.headers
              .getSetCookie()
              .map((c) => c.split(";")[0])
              .join("; "),
          },
        }),
      );

      const cookie = response.headers
        .getSetCookie()
        .find((c) => c.startsWith("better-auth.session_token="))
        ?.split(";")[0];

      return { params, cookie, redirect, response };
    },
  };
}
