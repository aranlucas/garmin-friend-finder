# Architecture and API contracts

## Access model

Only GitHub accounts whose numeric user IDs are listed in `ALLOWED_GITHUB_USER_IDS` can sign in.
The [Auth.js callbacks](../src/auth.ts) key each session to that GitHub ID rather than to
Auth.js's per-sign-in user ID. Every session read checks the allowlist again, so removing an ID
signs that account out on its next request, and an empty allowlist admits no one.

Until private groups exist, the allowlist is the one group; the
[roadmap](../ROADMAP.md#chosen-access-model) defines the intended invited-group boundary. The
location API, account status and the dashboard require a signed-in member. Reads return only
devices owned by current members, and a member can update only the devices they registered.
A device ID is a label chosen by its owner: physical devices never call the API, so nothing
proves who holds the device an ID names.

Registration and friend routes return generic storage errors. Their
[diagnostic logger](../src/lib/server-errors.ts) omits request values, exception messages
and stacks that may contain account or location data; preserve that boundary when adding diagnostics.
The account status route uses the same sanitized error handling.

## Device ownership

Registration stores the member's GitHub user ID in `users.owner_github_id`
([migration 004](../db/migrations/004-device-owners.sql)). Devices registered before that
migration have no owner: they are left out of every listing and reject updates. To keep one,
assign its owner in SQLite:

```sql
UPDATE users SET owner_github_id = '<numeric GitHub user ID>' WHERE id = '<device ID>';
```

Verification codes are retired. A code returned to whoever named a device ID proved nothing,
and a code nobody receives cannot be shown on a device. Their table and migration 003's trigger
remain, so existing databases keep their history and a new device still clears legacy codes for
its ID.

## HTTP API

These are the current contracts, including their limitations. "Member" means a signed-in
account on the allowlist; other callers get 401.

| Method and path                    | Input                                    | Response and failures                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/account`                 | Query `id`                               | Members only. 200 `{}` when a device with that ID exists, whoever owns it; otherwise 204. Missing/blank IDs return 400; storage failures return a sanitized 500.                                                                                                                                                                                                                                                                              |
| `POST /api/account/register`       | JSON `{ id: string, shortName: string }` | Members only. 200 `{ id, short_name }` for a new device owned by the caller; 400 for malformed JSON, wrong field types, or a blank ID or name; 409 when any device, including an unowned legacy one, already has the ID; 500 with a generic message and sanitized diagnostic for storage failures. No maximum string lengths are imposed.                                                                                                     |
| `GET /api/friends`                 | None                                     | Members only. Devices owned by current members, with coordinates or null coordinates; 500 `{ error: "database error" }` on storage failure. No pagination.                                                                                                                                                                                                                                                                                    |
| `POST /api/friends`                | Form `id`, `lat`, `lon`                  | Members only, checked before the body is read. Validates nonempty ID and finite latitude/longitude in `[-90, 90]` / `[-180, 180]` (400). Stores the location only for a device the caller owns; any other ID returns 404 `{ error: "device not found" }` without revealing whether it exists. Returns the group's other located devices with `bearing` in degrees `[0, 360)` and `distance` in feet. Storage failures return a sanitized 500. |
| `GET/POST /api/auth/[...nextauth]` | Auth.js protocol                         | Delegated to Auth.js. The `signIn` callback refuses accounts outside the allowlist.                                                                                                                                                                                                                                                                                                                                                           |

`POST /api/account` no longer issues verification codes; Next.js answers 405.

## Registration atomicity

The database connection is shared across requests. A handler must not open a connection-wide
transaction and then yield between statements: another request can join that transaction,
fail to start its own, or have its already-acknowledged write rolled back by the first handler.

Registration uses `INSERT ... VALUES ... ON CONFLICT(id) DO NOTHING RETURNING id, short_name`
and stores the owner in the same statement, so a taken ID returns no row and is never
reassigned. Migration 003's `AFTER INSERT` trigger deletes legacy pending codes for the new
device in the same statement transaction; if that deletion fails, the insert rolls back too.

The deployed SQLite library must support `RETURNING` and the built-in JSON functions used for
group filtering (SQLite 3.38 or newer). See
[local setup and migration rules](../README.md#try-it-locally) for startup requirements.
The [database tests](../test/db.test.ts) and [API tests](../test/api.test.ts) cover
registration contention, rollback and retry, including independent connections.

## Database initialization and recovery

[Database initialization](../src/lib/db.ts) enables foreign keys and applies migrations before
sharing the connection. Failed initialization closes the connection and clears the shared
promise, so a later request can retry after the underlying configuration or schema problem
is corrected. Preserve existing data and migration history when fixing initialization;
do not reset the database to bypass an error.
