---
name: verify
description: Verify Garmin Friend Finder by running the production build with a disposable database and the repo's local sign-in issuer, then driving registration, the map and the location API as two members and an outsider. Use before shipping a change to src/ or db/; skip for docs-only or test-only changes.
---

# Verify garmin-friend-finder

`pnpm run ci` covers the suites. This drives the running app as real members. Sign-in goes through the app's own OAuth callback; only the shared Auth server is replaced, by `test/issuer.ts`. No secrets. Run everything from the repository root in one shell.

## Launch

Ports 3000 and 39518 are fixed: `src/auth.ts` trusts the local issuer only there. If `lsof` prints anything, wait for that process rather than killing it.

```sh
OUT=$(mktemp -d)
lsof -nP -iTCP:3000 -iTCP:39518 -sTCP:LISTEN
pnpm install --frozen-lockfile && pnpm build
DATABASE_PATH=$OUT/friends.db BETTER_AUTH_SECRET=disposable-local-secret-for-verification BETTER_AUTH_URL=http://127.0.0.1:3000 BETTER_AUTH_CLIENT_ID=test BETTER_AUTH_CLIENT_SECRET=fixture E2E_LOCAL_AUTH=true ALLOWED_USER_SUBS=member-A,member-B pnpm exec next start --hostname 127.0.0.1 > $OUT/app.log 2>&1 & APP=$!
curl -s -o /dev/null -w '%{http_code}\n' --retry 40 --retry-delay 1 --retry-connrefused http://127.0.0.1:3000/
node --input-type=module -e '
  import { mockIssuer } from "./test/issuer.ts";
  const issuer = await mockIssuer(39518);
  for (const sub of ["member-A", "member-B", "outsider"]) {
    const { cookie } = await issuer.login((request) => fetch(request), "http://127.0.0.1:3000", sub);
    console.log(cookie ?? "refused");
  }' > $OUT/cookies & ISSUER=$!
until [ "$(wc -l < $OUT/cookies)" -ge 3 ]; do sleep 1; done
A=$(sed -n 1p $OUT/cookies); B=$(sed -n 2p $OUT/cookies); sed -n 3p $OUT/cookies
pw() { (cd "$OUT" && npx -y @playwright/cli@latest -s=friends "$@"); }
api() { curl -s -w ' %{http_code}\n' "$@"; }
```

Ready at `200` followed by `refused`: both members are signed in, and the outsider was turned away.

## Drive

1. Signed out. Expect `401`, and a sign-in button that leaves for `http://127.0.0.1:39518` with an `S256` challenge. The wait matters: Better Auth allows three sign-ins per 10 seconds, and Launch used them.

   ```sh
   api http://127.0.0.1:3000/api/friends
   sleep 10; pw open http://127.0.0.1:3000/
   pw click "getByRole('button', { name: 'Sign in with shared Auth' }).first()"; sleep 1
   pw --raw eval "[location.origin, new URLSearchParams(location.search).get('code_challenge_method')]"
   ```

2. Register a device as member A, then the same ID again. Expect the browser to return to `/`, then `This device ID is already registered.`

   ```sh
   pw cookie-set better-auth.session_token "${A#*=}" --domain=127.0.0.1 --httpOnly
   register() { pw goto http://127.0.0.1:3000/account/register; pw fill "getByLabel('Device ID', { exact: true })" "$1"; pw fill "getByLabel('Short Name')" "$2"; pw click "getByRole('button', { name: 'Register', exact: true })"; sleep 1; pw --raw eval "[location.pathname, document.querySelector('main [role=alert], form [role=alert]')?.innerText]"; }
   register watch-1 "Trail A"; register watch-1 "Again"
   ```

3. Locations belong to their owner. Expect `404` when member B moves A's device, `200` for A, and `400` for a latitude of 91, a blank coordinate and a missing one.

   ```sh
   move() { api -b "$1" -F id=watch-1 -F "lat=$2" -F "lon=$3" http://127.0.0.1:3000/api/friends; }
   move "$B" 45 45; move "$A" 0 -122.5; move "$A" 91 0; move "$A" " " 0
   api -b "$A" -F id=watch-1 -F lat=1 http://127.0.0.1:3000/api/friends
   api -b "$B" http://127.0.0.1:3000/api/friends
   ```

   Member B's list must show latitude `0`, longitude `-122.5`: zero is a real coordinate, and the refused moves left no trace.

4. The dashboard as member B. Expect `Location: 0.000000, -122.500000` and one marker. Look at the picture: the map tiles need network, the marker does not.

   ```sh
   pw cookie-set better-auth.session_token "${B#*=}" --domain=127.0.0.1 --httpOnly
   pw goto http://127.0.0.1:3000/dashboard; sleep 2
   pw --raw eval "document.querySelector('[aria-label=\"Friends list\"]').innerText"
   pw --raw eval "document.querySelectorAll('.leaflet-marker-icon').length"
   pw screenshot --full-page --filename=dashboard.png
   pw console error
   ```

For a new migration in `db/migrations/`, also start the app on a copy of a database made by the previous version and check that its devices are still listed. Real shared Auth, Garmin hardware and the deployed database are out of reach here.

## Clean up

```sh
pw close; kill $APP $ISSUER; rm -f $OUT/cookies $OUT/friends.db*
```

Screenshots stay in `$OUT`.

## Report

List the journeys driven, the values printed, and the screenshot paths. Say that sign-in used the local issuer. If the build or start failed, quote the error from the terminal or `$OUT/app.log`.
