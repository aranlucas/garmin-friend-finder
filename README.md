# Garmin Friend Finder

[![CI](https://github.com/aranlucas/garmin-friend-finder/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aranlucas/garmin-friend-finder/actions/workflows/ci.yml)

A small location-sharing prototype for outdoor groups. Members sign in with shared Auth and see each other's devices on a map of saved coordinates; only a device's owner can update its location. There is no live refresh, Garmin Connect integration or device sync.

![Illustration of hikers and friends sharing trail locations](public/trail-cover.png)

_Concept artwork, not a screenshot of the app._

## Run locally

Requirements: Node.js 26 and pnpm 12.30.

```sh
pnpm install
pnpm dev                  # https://garmin-friend-finder.localhost; first run may ask for sudo
pnpm run browser:install  # once; add --with-deps on Linux if libraries are missing
pnpm run ci               # all checks, build and browser journey; needs ports 3000 and 39518
```

`pnpm dev` runs under `varlock`, which reads `.env.schema` and loads the secrets from the `/garmin-friend-finder` folder (`dev`) of our self-hosted Infisical, using the login in the macOS Keychain service `infisical-personal-dev`. The folder needs `BETTER_AUTH_SECRET`, `BETTER_AUTH_CLIENT_ID`, `BETTER_AUTH_CLIENT_SECRET` and `ALLOWED_USER_SUBS` (comma-separated). Without Infisical access, set `NO_INFISICAL=true` and put the values in an ignored `.env.local`.

Create the client on [Auth's operator page](https://auth.lucasarango.space/account/operator): confidential web client, authorization code, PKCE, `client_secret_basic`, scopes `openid profile email`, and callback `<BETTER_AUTH_URL>/api/auth/callback/sidequest`. Use a separate client and secret (`openssl rand -hex 32`) per deployment.

`ALLOWED_USER_SUBS` lists shared Auth user IDs. An empty list blocks sign-in; removing one blocks access after a restart. An operator creates missing accounts in sidequest-labs/auth with `pnpm run create-user friend@example.test "Friend"`.

## Data

The database defaults to `.data/friends.db`; `DATABASE_PATH` changes it (its parent directory must exist). Better Auth keeps its own file beside it, with `.auth.db` appended. Keep both private, writable and persistent. Do not use production location data for local development.

`SEED_DEMO_DATA=true` adds a sample device in development. Devices without an owner stay hidden and read-only until one is assigned.

## Sharing a saved position

Send form fields `id`, `lat` and `lon` to `POST /api/friends` as the device owner. For delayed uploads, include `recorded_at` as nonnegative Unix milliseconds so the dashboard shows the age of the observation. Without it, the server uses request arrival time and cannot detect delays before upload.

A malformed or future time returns HTTP 400. An observation older than or equal to the saved time returns HTTP 409 and leaves the position unchanged. A position with unknown time accepts its first dated update.

## Assigning legacy device owners

Stop writes and back up the database. With `DATABASE_PATH` exported and demo seeding off, apply migration 005:

```sh
pnpm exec tsx -e 'import {getDb} from "./src/lib/db"; getDb().then(db => db.close())'
```

Verify each GitHub ID and shared user ID with its owner, then open the database in the SQLite CLI from the repo root. Keep the mapping out of version control.

```sql
.bail on
CREATE TEMP TABLE owner_map (
  github_id TEXT PRIMARY KEY NOT NULL CHECK(length(github_id)>0 AND github_id NOT GLOB '*[^0-9]*'),
  sub TEXT UNIQUE NOT NULL CHECK(length(trim(sub))>0)
);
INSERT INTO owner_map VALUES ('123', 'first-sub'), ('456', 'second-sub');
.read db/map-owners.sql
```

This is a preview that rolls back. Resolve conflicts and unknown IDs, rerun it, and only then run `.read db/apply-owners.sql` in the same session to commit.
