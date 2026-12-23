# Keep the crew in view when the trail gets big

[![CI](https://github.com/aranlucas/garmin-friend-finder/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aranlucas/garmin-friend-finder/actions/workflows/ci.yml)

A small location-sharing prototype for outdoor groups inspired by Garmin friend tracking. Shared Auth sign-in opens a Leaflet map of saved coordinates.

![Illustration of hikers and friends sharing trail locations](public/trail-cover.png)

_Concept artwork for the outdoor safety use case; it is not a screenshot of the app._

The map shows stored coordinates; there is no live refresh, Garmin Connect integration, or device synchronization. Only shared Auth accounts on the deployment's allowlist can sign in. They form one group: members see each other's devices, and only a device's owner can update its location. See the [access model and API contracts](docs/architecture.md).

## Try it locally

Requirements: Node.js 26 and pnpm 12.30.

```sh
pnpm install
```

Each member needs a shared Auth account. An operator with the Auth deployment's
`D1_ACCOUNT_ID`, `D1_DATABASE_ID` and `D1_API_TOKEN` runs
`pnpm run create-user friend@example.test "Friend"` in sidequest-labs/auth for
each missing account, without `--admin`. Save the generated password securely
and give it privately to that friend. Verify each account's user ID (`sub`).

Use **Create client** on [Auth's operator page](https://auth.aranlucas.workers.dev/account/operator)
after a recent sign-in with MFA. Register Friend Finder as a confidential web client
with authorization code, PKCE, client_secret_basic and scopes `openid profile email`.
The development callback is `https://garmin-friend-finder.localhost/api/auth/callback/sidequest`.
Register a separate client per deployment with the exact public origin followed by
`/api/auth/callback/sidequest`. Sign-out is local. Leave post-logout URLs empty.

Set these in .env.local or the deployment's server environment. Generate a fresh
secret per environment with `openssl rand -hex 32`.

```dotenv
BETTER_AUTH_URL=https://garmin-friend-finder.localhost
BETTER_AUTH_CLIENT_ID=client-id
BETTER_AUTH_CLIENT_SECRET=client-secret
BETTER_AUTH_SECRET=replace-with-random-secret
ALLOWED_USER_SUBS=first-sub,second-sub
```

Removing a subject blocks access on the next request after restarting with the new
allowlist. An empty list blocks sign-in. Better Auth creates and migrates its own
SQLite file beside the app database (`DATABASE_PATH` with `.auth.db` appended).
Keep both files private, writable and persistent.

Start the development server and open [https://garmin-friend-finder.localhost](https://garmin-friend-finder.localhost). `pnpm dev` runs through [Portless](https://github.com/vercel-labs/portless) (a dev dependency); its first run may ask for `sudo` to bind port 443 and trust a local certificate.

```sh
pnpm dev
```

The SQLite file defaults to .data/friends.db; the app creates the .data directory on first use. Set `DATABASE_PATH` in .env.local to use another file; its parent directory must already exist. The first database request applies pending migrations through the app's existing SQLite library. There is no separate initialization command or SQLite CLI requirement. Existing devices, locations, and legacy verification codes are preserved; devices registered before ownership existed stay hidden until they are [assigned an owner](docs/architecture.md#device-ownership). Do not use a production database containing real location data for local development.

New databases start without demo records. To add the sample device during development, set `SEED_DEMO_DATA=true` in .env.local and restart `pnpm dev`. The seed runs when the database connection opens, preserves existing records, and is ignored in production. The sample device has no owner, so it stays hidden until you assign it one.

Schema changes go in new numbered SQL files under db/migrations/. Keep previously released migrations unchanged and present: the library tracks applied versions and handles each migration's transaction. Migrations run once per process connection setup, before it is shared with callers; use a single migration runner before serving traffic if deploying multiple app processes against the same database.

See [registration atomicity](docs/architecture.md#registration-atomicity) before changing account creation, and the [roadmap](ROADMAP.md) for the intended private-group access model.

## Migrating device owners

Stop writes and back up the database. Apply migration 005 through the normal app
database initialization before admitting traffic. For example, with the correct
`DATABASE_PATH` exported and demo seeding disabled, run
`pnpm exec tsx -e 'import {getDb} from "./src/lib/db"; getDb().then(db => db.close())'`.
Verify each legacy numeric GitHub ID and shared user ID with its owner. In a private
SQLite CLI session opened on that database from the repo root, substitute your
verified pairs below. Keep the mapping out of version control.

```sql
.bail on
CREATE TEMP TABLE owner_map (
  github_id TEXT PRIMARY KEY NOT NULL CHECK(length(github_id)>0 AND github_id NOT GLOB '*[^0-9]*'),
  sub TEXT UNIQUE NOT NULL CHECK(length(trim(sub))>0)
);
INSERT INTO owner_map VALUES ('123', 'first-sub'), ('456', 'second-sub');
.read db/map-owners.sql
```

The preview rolls back automatically. Review the mapped and remaining device
counts. Resolve conflicting assignments and unknown GitHub IDs, then rerun the
preview. Only after verifying the results, run `.read db/apply-owners.sql` in
the same session to commit. Reruns skip assigned devices. Legacy IDs
are retained for reconciliation. Unmapped devices stay hidden and read-only.

## Checks

```sh
pnpm run browser:install # once, or after a browser version change
pnpm run ci
```

`pnpm check` is non-mutating and runs `format:check`, `lint`, `typecheck` and `test` in that order, stopping at the first failure. Run any of them on its own for a narrower loop.

`pnpm run ci` runs those checks, builds the production app and runs `pnpm run test:e2e`.
The browser journey uses a fresh SQLite database and a local test issuer, so
you can skip account and environment setup. Leave ports 3000 and 39518 free.
On Linux, use `pnpm run browser:install --with-deps` if system libraries are missing.
