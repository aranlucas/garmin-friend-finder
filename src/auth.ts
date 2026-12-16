import NextAuth, { type NextAuthConfig } from "next-auth";
import GitHub from "next-auth/providers/github";
import { isGroupMember } from "@/lib/group";

export const authConfig = {
  providers: [GitHub],
  callbacks: {
    signIn({ account }) {
      return account?.provider === "github" && isGroupMember(account.providerAccountId);
    },
    jwt({ token, account }) {
      // Without a database adapter Auth.js assigns a random user ID at every sign-in, so device
      // ownership uses the stable GitHub account ID instead.
      if (account) {
        token.sub = account.providerAccountId;
      }

      // Removing an ID from the allowlist ends that member's existing sessions on their next request.
      return isGroupMember(token.sub) ? token : null;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";

      return session;
    },
  },
} satisfies NextAuthConfig;

export const { handlers, signIn, signOut, auth } = NextAuth(authConfig);
