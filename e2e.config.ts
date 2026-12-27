import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { members } from "./e2e/members";
import type { E2EConfig } from "e2e";
import { web } from "@e2e-dev/web";

const directory = mkdtempSync(join(process.cwd(), ".next", "e2e-"));

process.once("exit", () => rmSync(directory, { recursive: true, force: true }));

export default {
  tests: "e2e/**/*.e2e.ts",
  targets: [
    {
      engine: web(),
      app: {
        url: "http://127.0.0.1:3000",
        command: {
          executable: "pnpm",
          args: ["exec", "next", "start", "--hostname", "127.0.0.1"],
          log: ".e2e/logs/app.log",
          env: {
            DATABASE_PATH: join(directory, "friends.db"),
            BETTER_AUTH_SECRET: "disposable-local-test-secret-for-browser-journeys",
            BETTER_AUTH_URL: "http://127.0.0.1:3000",
            BETTER_AUTH_CLIENT_ID: "test",
            BETTER_AUTH_CLIENT_SECRET: "fixture",
            NODE_OPTIONS: "--import ./test/shared-auth-transport.ts",
            VERIFY_ISSUER_URL: "http://127.0.0.1:39518",
            ALLOWED_USER_SUBS: members.join(","),
          },
        },
      },
    },
  ],
  workers: 1,
  retries: 0,
  reporters: ["list", "junit"],
} satisfies E2EConfig;
