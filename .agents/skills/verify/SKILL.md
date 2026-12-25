---
name: verify
description: Verify Garmin Friend Finder by running the production build with a disposable database and the repo's local sign-in issuer, then driving sign-in, device registration, the location API and the map as two members and an outsider. Use before shipping a change to src/ or db/; skip for docs-only or test-only changes.
---

# Verify garmin-friend-finder

`pnpm run ci` covers the suites. This drives the running app as real members, through its production sign-in code. `test/shared-auth-transport.ts` sends shared Auth requests to a local issuer and refuses every other outbound request from the server. No secrets. Do not use `pnpm dev` here: it loads real ones through Varlock.

## Launch

Run every block from the repository root, in one shell (zsh or bash). It needs Node 26, pnpm, `curl`, `jq`, `lsof`, `sqlite3` and Google Chrome. Each run has its own database, proxy, ports and browser. The run builds a copy of your working tree without ignored files, so a local `.env.local` cannot change it, and runs can share a machine and a checkout. Packages install from an empty temporary home, so your own pnpm store stays untouched.

```sh
RUN=$(mktemp -d) && : > "$RUN/.verify-run" || RUN=; EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d)}; APP= SERVER= APP_PORT= ISSUER= ISSUER_URL=; REPO=$PWD COPY=$RUN/app; mkdir -p "$EVIDENCE" "$RUN/home" "$COPY"
NAME=verify.garmin-friend-finder
free_port() { node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }
until_ok() { for _ in $(seq 90); do "$@" > /dev/null 2>&1 && return 0; sleep 1; done; echo "timed out: $*" >&2; return 1; }
files() { (cd "$REPO" && comm -23 <(git ls-files -co --exclude-standard | sort -u) <(git ls-files -d | sort -u)); }
sums() { files | (cd "$REPO" && tr '\n' '\0' | xargs -0 shasum 2> /dev/null); }
iso() { env -u PNPM_HOME -u XDG_CONFIG_HOME -u XDG_CACHE_HOME -u XDG_DATA_HOME -u XDG_STATE_HOME HOME="${RUN:?}/home" CI=1 NEXT_TELEMETRY_DISABLED=1 "$@"; }
build() { SUMS=$(sums); files | tar -C "$REPO" -cf - -T - | tar -xf - -C "$COPY" && (cd "$COPY" && iso pnpm install --frozen-lockfile && iso pnpm build); }
unset PORTLESS_PORT; export PORTLESS_STATE_DIR=$RUN/portless PORTLESS_HTTPS=0 PORTLESS_SYNC_HOSTS=0
portless() { [ -n "$PORTLESS_PORT" ] || { echo 'no proxy was started' >&2; return 1; }; "$COPY/node_modules/.bin/portless" "$@"; }
issuer() { cd "$COPY" && exec node --input-type=module -e 'const { mockIssuer } = await import(process.cwd() + "/test/issuer.ts"); console.log((await mockIssuer()).issuer)'; }
app() { cd "$COPY" && exec env HOME="$RUN/home" NEXT_TELEMETRY_DISABLED=1 DATABASE_PATH="$RUN/friends.db" BETTER_AUTH_SECRET=disposable-local-secret-for-verification BETTER_AUTH_URL="$URL" BETTER_AUTH_CLIENT_ID=test BETTER_AUTH_CLIENT_SECRET=fixture ALLOWED_USER_SUBS=member-A,member-B E2E_LOCAL_AUTH= SEED_DEMO_DATA= VERIFY_ISSUER_URL="$ISSUER_URL" node_modules/.bin/portless run --no-worktree --name $NAME env NODE_OPTIONS="--import $COPY/test/shared-auth-transport.ts" node_modules/.bin/next start --hostname 127.0.0.1; }
gone() { ! kill -0 "$1" 2> /dev/null; }
up() { ! kill -0 "$APP" 2> /dev/null || curl -sf "$URL/"; }
launch() {
  build > "$EVIDENCE/build.log" 2>&1 < /dev/null || { echo 'STOP: build failed' >&2; tail -20 "$EVIDENCE/build.log"; return 1; }
  export PORTLESS_PORT=$(free_port)
  URL=http://$NAME.localhost:$PORTLESS_PORT
  issuer > "$RUN/issuer" 2> "$EVIDENCE/issuer.log" < /dev/null & ISSUER=$!
  until_ok test -s "$RUN/issuer" || return 1; ISSUER_URL=$(cat "$RUN/issuer")
  app > "$EVIDENCE/app.log" 2>&1 < /dev/null & APP=$!
  until_ok up && curl -sf "$URL/" > /dev/null || { tail -20 "$EVIDENCE/app.log"; return 1; }
  APP_PORT=$(portless list --json | jq -r '.routes[0].port'); SERVER=$(lsof -t -nP -iTCP:"$APP_PORT" -sTCP:LISTEN)
}
launch && echo "serving $URL"
```

The first request creates the database and runs every migration. There is nothing to seed.

## Doctor

It changes nothing. It exits non-zero when any check fails, and `pw`, `api` and `login` refuse to run until it has passed. Run it again whenever something looks wrong.

```sh
check() { local what=$1; shift; if "$@" > /dev/null 2>&1; then echo "ok    $what"; else echo "FAIL  $what"; BAD=1; fi; }
route() { portless list --json | jq -e --arg host "$NAME.localhost" --argjson pid "$APP" '.routes[] | select(.hostname == $host and .pid == $pid)'; }
listeners() { lsof -nP -iTCP:"$PORTLESS_PORT,$APP_PORT,${ISSUER_URL##*:}" -sTCP:LISTEN -Fn | grep '^n' | sort -u; }
loopback() { [ "$(listeners | wc -l)" -ge 3 ] && ! listeners | grep -v -E '^n(127\.0\.0\.1|\[::1\]):'; }
fresh() { [ -n "$SUMS" ] && [ "$SUMS" = "$(sums)" ]; }
serves_build() { curl -sf "$URL/" | grep -qF "$(cat "$COPY/.next/BUILD_ID")"; }
issuer_up() { kill -0 "$ISSUER" && curl -sf "$ISSUER_URL/keys"; }
signed_out() { [ "$(curl -s -o /dev/null -w '%{http_code}' "$URL/api/friends")" = 401 ]; }
doctor() { BAD=0; rm -f "$RUN/ready"; check 'app is running' kill -0 "$APP"; check 'proxy is ours' portless doctor; check 'route belongs to our process' route; check 'every server is on loopback' loopback; check 'build matches the source' fresh; check 'serving this build' serves_build; check 'local issuer answers' issuer_up; check 'signed-out API is closed' signed_out; [ "$BAD" = 0 ] && touch "$RUN/ready"; }
ready() { [ -f "$RUN/ready" ] || { echo 'refused: run doctor first' >&2; return 1; }; }
pw() { ready && (cd "$EVIDENCE" && HOME="$RUN/home" npx -y @playwright/cli@0.1.27 -s="ff-$PORTLESS_PORT" "$@"); }
quiet() { local out; out=$(pw "$@") || { echo "$out"; return 1; }; ! grep -A3 '^### Error' <<< "$out"; }
api() { ready && curl -s -w ' %{http_code}\n' "$@"; }
doctor && pw open "$URL/" | head -1
```

## Drive

Follow the [feature map](features/README.md) in order. For a narrow change, drive the features it touches and their preconditions. For a new file in `db/migrations/`, also start the app on a copy of a database made by the previous version and check that its devices are still listed.

## Evidence

`$EVIDENCE` holds the logs and screenshots, outside the repository. Open every screenshot. Check the rows with `rows` too, not only the page.

## Clean up

This works when a server has already died. It stops the app by its own process ID too, because it outlives a killed Portless wrapper.

```sh
touch "$RUN/ready"; pw close
for pid in "$APP" "$SERVER" "$ISSUER"; do [ -z "$pid" ] || ! kill "$pid" 2> /dev/null || until_ok gone "$pid"; done
[ -z "$PORTLESS_PORT" ] || { portless list --json | jq -c .routes; [ -s "$PORTLESS_STATE_DIR/proxy.pid" ] && portless proxy stop; }
[ -z "$PORTLESS_PORT" ] || lsof -nP -iTCP:"$PORTLESS_PORT${APP_PORT:+,$APP_PORT}${ISSUER_URL:+,${ISSUER_URL##*:}}" -sTCP:LISTEN || echo 'ports free'
[ -f "${RUN:?}/.verify-run" ] && rm -rf "$RUN"; git status --short; ls "$EVIDENCE" && echo "evidence: $EVIDENCE"
```

Expect `[]`, `ports free` and no new changes.

## Report

List the features driven, the values printed and the screenshot paths. Say that sign-in used the local issuer. Not covered: real shared Auth, Garmin hardware and the deployed database. If launch failed, quote `build.log` or `app.log`.
