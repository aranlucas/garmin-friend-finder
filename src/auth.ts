import { decodeJwt, decodeProtectedHeader } from "jose";
import { z } from "zod";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { genericOAuth } from "better-auth/plugins";
import { headers } from "next/headers";
import { reportServerError } from "@/lib/server-errors";
import { cache } from "react";
import { groupMemberIds, isGroupMember } from "@/lib/group";

const sharedIssuer = "https://auth.lucasarango.space/api/auth";

const memberClaims = z.object({
  iss: z.literal(sharedIssuer),
  sub: z.string().min(1),
});

const profileSchema = z.object({
  sub: z.string().min(1),
  email: z
    .string()
    .transform((value) => value.trim() || undefined)
    .nullish(),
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

async function memberProfile(discoveryBase: string, accessToken: string, sub: string) {
  const response = await fetch(discoveryBase + "/oauth2/userinfo", {
    headers: { Authorization: "Bearer " + accessToken },
    redirect: "error",
  });

  if (!response.ok) {
    return null;
  }

  const { data: profile } = profileSchema.safeParse(await response.json());

  if (!profile || profile.sub !== sub) {
    return null;
  }

  return {
    sub,
    email: profile.email ?? sub + "@users.sidequest.invalid",
    emailVerified: Boolean(profile.email && profile.email_verified),
    name: profile.name ?? sub,
    image: profile.picture ?? undefined,
  };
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
            tokenEndpointAuth: { method: "client_secret_basic" },
            scopes,
            pkce: true,
            requireIdTokenVerification: true,
            disableProviderLogout: true,
            // Better Auth verifies present ID tokens (including signature and nonce)
            // before this hook. UserInfo can only enrich that verified identity.
            getUserInfo: async (tokens) => {
              if (
                !tokens.idToken ||
                !tokens.accessToken ||
                decodeProtectedHeader(tokens.idToken).alg !== "RS256" ||
                !scopes.every((scope) => tokens.scopes?.includes(scope))
              ) {
                return null;
              }

              const { data: claims } = await memberClaims.safeParseAsync(decodeJwt(tokens.idToken));

              if (!claims || !isGroupMember(claims.sub)) {
                return null;
              }

              // Better Auth does not catch errors from this hook. A null profile sends the person
              // back with a sign-in error instead of leaving them on a blank HTTP 500.
              return memberProfile(discoveryBase, tokens.accessToken, claims.sub).catch(
                (error: Error) => {
                  reportServerError("sign_in_failed", error);

                  return null;
                },
              );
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

    // Only the default directory is created; a configured path's directory must already exist.
    if (process.env.DATABASE_PATH === undefined) {
      mkdirSync(dirname(path), { recursive: true });
    }

    const db = new DatabaseSync(path);

    instance = createAuth(db).catch((error: Error) => {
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

// The layout and page both need the member; share one lookup per server render.
export const auth = cache(async () => {
  const requestHeaders = await headers();

  if (!requestHeaders.has("cookie")) {
    return null;
  }

  return readMember(await getAuth(), requestHeaders);
});
