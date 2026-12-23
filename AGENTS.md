## Scripts: native first

Before adding a script file (`scripts/`, `bin/`, `tools/`, root `*.sh|*.py|*.mjs`) or a package script that runs one, take the first rung that works:

1. A flag or subcommand of a tool the repo already uses (`<tool> --help`).
2. Declarative config for that tool (`next.config.ts`, `postcss.config.mjs`, `tsconfig.json`, `oxfmt.config.ts`, `pnpm-workspace.yaml`, `vitest.config.mts`).
3. A maintained plugin for that tool.
4. A one-line package.json script that calls a native command.
5. A test in the existing runner (Vitest), for anything that asserts.
6. A custom script, only for behavior specific to this repo. Its first comment names the native rung it couldn't use and why. It has a test in the existing runner, and the PR that adds it quotes that comment.

## Code: libraries first

Before hand-writing general-purpose code, use a well-maintained library: actively released, widely adopted, typed, and a fit for this stack. Reach for one already in the dependencies first. Write custom code for domain logic and for the glue no library covers. A PR that adds a dependency says why it was picked; a PR that hand-writes something a library covers names the library and why it didn't fit.

- Maps and markers → react-leaflet with leaflet.
- Authentication and session state → Better Auth.
- SQLite access → sqlite with sqlite3.

## Tests: behavior first

- Before adding a test, state the specific behavior it protects, a credible mistake it should catch, and why the expected result is correct independently of the implementation.
- Prefer small, fast, reliable tests whose failures identify the broken behavior. Use integration/E2E tests for interactions isolated tests cannot establish.
- Do not reproduce implementation logic in assertions or mocks.
- Protect contracts, not incidental internal structure.
- Distinguish temporary development scaffolding from checks worth maintaining.
- Never delete or weaken a failing test just to make the suite pass.

## Local verification

After `pnpm install --frozen-lockfile`, run `pnpm run browser:install` once.
`pnpm run ci` takes about 15 seconds for formatting, lint, types, Vitest, the
production build and Chromium with disposable SQLite and local auth. Leave
loopback ports 3000 and 39518 free. This excludes live auth, Garmin hardware
and services, and deployment.
