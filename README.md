# Keep the crew in view when the trail gets big

[![CI](https://github.com/aranlucas/garmin-friend-finder/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aranlucas/garmin-friend-finder/actions/workflows/ci.yml)

A small location-sharing prototype for outdoor groups inspired by Garmin friend tracking. GitHub sign-in opens a Leaflet map of saved coordinates.

![Illustration of hikers and friends sharing trail locations](public/trail-cover.png)

_Concept artwork for the outdoor safety use case; it is not a screenshot of the app._

The map shows stored coordinates; there is no live refresh, Garmin Connect integration, or device synchronization. Only GitHub accounts on the deployment's allowlist can sign in. They form one group: members see each other's devices, and only a device's owner can update its location. See the [access model and API contracts](docs/architecture.md).

## Try it locally

Requirements: Node.js 26 and pnpm 12.26.

```sh
pnpm install
```

Create .env.local with a GitHub OAuth app configured for https://garmin-friend-finder.localhost:

```dotenv
AUTH_GITHUB_ID=your-github-oauth-client-id
AUTH_GITHUB_SECRET=your-github-oauth-client-secret
AUTH_SECRET=replace-with-a-random-secret
AUTH_URL=https://garmin-friend-finder.localhost
ALLOWED_GITHUB_USER_IDS=your-numeric-github-user-id
```

`ALLOWED_GITHUB_USER_IDS` is a comma-separated list of numeric GitHub user IDs, not logins, because a renamed login can be claimed by someone else. `gh api users/<login> --jq .id` prints an account's ID. When the list is empty nobody can sign in, and removing an ID signs that account out on its next request.

Start the development server and open [https://garmin-friend-finder.localhost](https://garmin-friend-finder.localhost). `pnpm dev` runs through [Portless](https://github.com/vercel-labs/portless) (a dev dependency); its first run may ask for `sudo` to bind port 443 and trust a local certificate.

```sh
pnpm dev
```

The SQLite file defaults to .data/friends.db; the app creates the .data directory on first use. Set `DATABASE_PATH` in .env.local to use another file; its parent directory must already exist. The first database request applies pending migrations through the app's existing SQLite library. There is no separate initialization command or SQLite CLI requirement. Existing devices, locations, and legacy verification codes are preserved; devices registered before ownership existed stay hidden until they are [assigned an owner](docs/architecture.md#device-ownership). Do not use a production database containing real location data for local development.

New databases start without demo records. To add the sample device during development, set `SEED_DEMO_DATA=true` in .env.local and restart `pnpm dev`. The seed runs when the database connection opens, preserves existing records, and is ignored in production. The sample device has no owner, so it stays hidden until you assign it one.

Schema changes go in new numbered SQL files under db/migrations/. Keep previously released migrations unchanged and present: the library tracks applied versions and handles each migration's transaction. Migrations run once per process connection setup, before it is shared with callers; use a single migration runner before serving traffic if deploying multiple app processes against the same database.

See [registration atomicity](docs/architecture.md#registration-atomicity) before changing account creation, and the [roadmap](ROADMAP.md) for the intended private-group access model.

## Checks

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
