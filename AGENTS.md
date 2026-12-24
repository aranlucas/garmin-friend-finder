# Agent notes

- Before finishing, run `pnpm run ci` (about 15 seconds) after `pnpm install --frozen-lockfile` and `pnpm run browser:install`. Leave ports 3000 and 39518 free. It excludes live auth, Garmin and deployment.
- Requests share one database connection. Never open a transaction and yield between statements: another request can join it and lose its write. Registration stays a single `INSERT ... ON CONFLICT DO NOTHING RETURNING` that also stores the owner.
- Schema changes go in new numbered files under `db/migrations/`; never edit or remove a released one. Never reset the database to get past a failed initialization.
- Diagnostics must omit request values, exception messages and stacks: they may contain account or location data.
- Updating a device the caller doesn't own returns the same 404 as a missing one, so it never reveals that the device exists.
- Before adding a script file, try a tool's own flag, its config, a maintained plugin, a one-line package script, then a Vitest test. A custom script needs a first comment naming the native option it couldn't use and why (quoted in the PR), and a test.
- Use a maintained library for general-purpose code, first one already installed. The PR says why a dependency was added, or why no library fit.

## Tests

- Before adding a test, name the behavior, a credible mistake it catches, and an independently justified expected result.
- Prefer small, fast tests; use integration/E2E tests for interactions isolated tests cannot establish.
- Assert contracts, not internals. Do not copy implementation logic into assertions or mocks.
- Never delete or weaken a failing test to make the suite pass.
