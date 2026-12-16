import { decodeJwt, decodeProtectedHeader } from "jose";
import { z } from "zod";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { genericOAuth } from "better-auth/plugins";
import { headers } from "next/headers";
import { groupMemberIds, isGroupMember } from "@/lib/group";

const sharedIssuer = "https://auth.aranlucas.workers.dev/api/auth";

const memberClaims = z.object({
  iss: z.literal(sharedIssuer),
  sub: z.string().min(1),
  email: z.string().min(1),
  email_verified: z.boolean().default(false),
  name: z.string().nullish(),
  picture: z.string().nullish(),
});

const scopes = ["openid", "profile", "email"];
const providerId = "sidequest";

function required(key: string) {
  const value = process.env[key]?.trim();

  if (!value) {
    throw new Error("Missing " + key);
  }

  return value;
}

export async function createAuth(database: DatabaseSync, discoveryBase = sharedIssuer) {
  if (!groupMemberIds().length) {
    throw new Error("Missing ALLOWED_USER_SUBS");
  }

  const instance = betterAuth({
    database,
    baseURL: required("BETTER_AUTH_URL"),
    secret: required("BETTER_AUTH_SECRET"),
    account: { encryptOAuthTokens: true, accountLinking: { enabled: false } },
    plugins: [
      genericOAuth({
        config: [
          {
            providerId,
            discoveryUrl: discoveryBase + "/.well-known/openid-configuration",
            clientId: required("BETTER_AUTH_CLIENT_ID"),
            clientSecret: required("BETTER_AUTH_CLIENT_SECRET"),
            tokenEndpointAuth: { method: "client_secret_post" },
            scopes,
            pkce: true,
            requireIdTokenVerification: true,
            disableProviderLogout: true,
            // Better Auth verifies present ID tokens (including signature and nonce)
            // before this hook. Never fall back to the UserInfo endpoint.
            getUserInfo: async (tokens) => {
              if (
                !tokens.idToken ||
                decodeProtectedHeader(tokens.idToken).alg !== "RS256" ||
                !scopes.every((scope) => tokens.scopes?.includes(scope))
              ) {
                return null;
              }

              const { data: claims } = await memberClaims.safeParseAsync(decodeJwt(tokens.idToken));

              if (!claims || !isGroupMember(claims.sub)) {
                return null;
              }

              return {
                sub: claims.sub,
                email: claims.email,
                emailVerified: claims.email_verified,
                name: claims.name ?? claims.sub,
                image: claims.picture ?? undefined,
              };
            },
          },
        ],
      }),
    ],
  });

  const migrations = await getMigrations(instance.options);
  await migrations.runMigrations();

  return instance;
}

let instance: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  if (!instance) {
    const path = (process.env.DATABASE_PATH ?? ".data/friends.db") + ".auth.db";
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);

    const localIssuer =
      process.env.BETTER_AUTH_URL === "http://127.0.0.1:3000" &&
      process.env.E2E_LOCAL_AUTH === "true"
        ? "http://127.0.0.1:39518"
        : undefined;

    instance = createAuth(db, localIssuer).catch((error: Error) => {
      instance = undefined;
      db.close();
      throw error;
    });
  }

  return instance;
}

export interface Session {
  user: { id: string; name?: string | null; email?: string };
  expires: string;
}

export async function readMember(
  local: Awaited<ReturnType<typeof createAuth>>,
  requestHeaders: Headers,
): Promise<Session | null> {
  const session = await local.api.getSession({ headers: requestHeaders });

  if (!session) {
    return null;
  }

  const accounts = await local.api.listUserAccounts({ headers: requestHeaders });
  const subject = accounts.find((account) => account.providerId === providerId)?.accountId;

  if (!isGroupMember(subject)) {
    return null;
  }

  return {
    user: { id: subject, name: session.user.name, email: session.user.email },
    expires: session.session.expiresAt.toISOString(),
  };
}

export async function auth() {
  const requestHeaders = await headers();

  if (!requestHeaders.has("cookie")) {
    return null;
  }

  return readMember(await getAuth(), requestHeaders);
}
