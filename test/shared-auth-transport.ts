// Preload for the verify skill: NODE_OPTIONS="--import ./test/shared-auth-transport.ts".
// Native option it replaces: E2E_LOCAL_AUTH in src/auth.ts, which only works on ports 3000 and
// 39518, so two runs cannot share a machine. This sends the shared Auth server's requests to
// the issuer in test/issuer.ts and refuses every other outbound request.
const sharedAuth = "https://auth.aranlucas.workers.dev/api/auth";

export function issuerTransport(issuer: string, send: typeof fetch): typeof fetch {
  const { hostname, origin } = new URL(issuer);

  if (hostname !== "127.0.0.1") {
    throw new Error("VERIFY_ISSUER_URL must be a loopback address");
  }

  return (input, init) => {
    const request = new Request(input, init);

    // The issuer's discovery document already names its own loopback endpoints.
    if (new URL(request.url).origin === origin) {
      return send(request);
    }

    if (!request.url.startsWith(sharedAuth + "/")) {
      return Promise.reject(new Error("Blocked outbound request to " + new URL(request.url).host));
    }

    return send(new Request(origin + request.url.slice(sharedAuth.length), request));
  };
}

if (process.env.VERIFY_ISSUER_URL) {
  globalThis.fetch = issuerTransport(process.env.VERIFY_ISSUER_URL, globalThis.fetch);
}
