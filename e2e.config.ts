import type { E2EConfig } from "e2e";
import { web } from "@e2e-dev/web";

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
          inheritEnv: [
            "DATABASE_PATH",
            "BETTER_AUTH_SECRET",
            "BETTER_AUTH_URL",
            "BETTER_AUTH_CLIENT_ID",
            "BETTER_AUTH_CLIENT_SECRET",
            "E2E_LOCAL_AUTH",
            "ALLOWED_USER_SUBS",
          ],
        },
      },
    },
  ],
  workers: 1,
  retries: 0,
  reporters: ["list", "junit"],
} satisfies E2EConfig;
