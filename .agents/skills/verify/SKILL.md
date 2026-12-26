---
name: verify
description: Verify Garmin Friend Finder by running the production build with a disposable database and the repo's local sign-in issuer, then driving sign-in, device registration, the location API and the map as two members and an outsider. Use before shipping a change to src/ or db/; skip for docs-only or test-only changes.
---

# Verify garmin-friend-finder

`pnpm run ci` covers the suites. This drives the running app as real members, through its production sign-in code. `test/shared-auth-transport.ts` sends shared Auth requests to a local issuer and refuses every other outbound request from the server. No secrets. Do not use `pnpm dev` here: it loads real ones through Varlock.

## Launch

Use bash or zsh with `ps`, `lsof` and `jq`. Keep the shell open. Logs go in a private session under `VERIFY_EVIDENCE` or a temporary directory.

Run every block from the repository root, in one shell (zsh or bash). It needs Node 26, pnpm, `curl`, `jq`, `lsof`, `sqlite3` and Google Chrome. Each run has its own database, proxy, ports and browser. The run builds a copy of your working tree without ignored files, so a local `.env.local` cannot change it, and runs can share a machine and a checkout. Packages install from an empty temporary home, so your own pnpm store stays untouched.

```sh
stamp() { printf '%s\0' "${PROXY-unset}" "$RUN" "$EVIDENCE" "$PWD" "$PORTLESS_STATE_DIR" "$PORTLESS_HTTPS" "$PORTLESS_SYNC_HOSTS" "${APP-unset}" "${SERVER-unset}" "${ISSUER-unset}" "${PORTLESS_PORT-unset}" "${APP_PORT-unset}" "${ISSUER_URL-unset}" "${URL-unset}" "${COPY-unset}"; }
save_run() { stamp > "$RUN/.verify-run"; }
valid_run() {
  [ -n "$RUN" ] && [ "$RUN" = "$ROOT_DIR" ] && [ -d "$EVIDENCE" ] && [ ! -L "$PORTLESS_STATE_DIR" ] && [ "$PORTLESS_STATE_DIR" = "$RUN/portless" ] &&
  [ ! -L "$RUN/.verify-run" ] && [ -f "$RUN/.verify-run" ] && stamp | cmp -s - "$RUN/.verify-run" &&
  [ "$(cd "$RUN" && pwd -P)" = "$RUN" ] && [ "$(cd "$EVIDENCE" && pwd -P)" = "$EVIDENCE" ]
}
setup_run() {
  RUN= ROOT_DIR= PROXY= EVIDENCE= APP= SERVER= ISSUER= PORTLESS_PORT= APP_PORT= ISSUER_URL= URL= COPY=
  RUN=$(mktemp -d "${TMPDIR:-/tmp}/verify.XXXXXXXX") && [ -n "$RUN" ] && RUN=$(cd "$RUN" && pwd -P) || return 1
  ROOT_DIR=$RUN
  EVIDENCE=${VERIFY_EVIDENCE:-$(mktemp -d "${TMPDIR:-/tmp}/verify.XXXXXXXX")} && [ -n "$EVIDENCE" ] && mkdir -p "$EVIDENCE" &&
  EVIDENCE=$(cd "$EVIDENCE" && pwd -P) && EVIDENCE=$(mktemp -d "$EVIDENCE/session.XXXXXXXX") || return 1
  case "$EVIDENCE/" in "$RUN/"*|"$PWD/"*) return 1;; esac
  export PORTLESS_STATE_DIR="$RUN/portless" PORTLESS_HTTPS=0 PORTLESS_SYNC_HOSTS=0 PORTLESS_PORT
  REPO=$PWD COPY=$RUN/app; mkdir "$RUN/home" "$COPY" && save_run && echo "run $RUN evidence $EVIDENCE"
}
snapshot() {
  local uid
  valid_run && uid=$(id -u) && [ -n "$uid" ] || return 1
  procs=$(ps -axo pid=,ppid=,comm=) && awk -v p="$$" 'NF>=3 {seen[$1]=1; if ($1==p) parent=$2} END{exit !seen[parent]}' <<< "$procs" || return 1
  { handles=$(lsof -nP -a -u "$uid" -d cwd,1,2,9 -Fpfan); } 9< "$RUN/.verify-run" &&
  awk -v p="$$" -v dir="$PWD" -v mark="$RUN/.verify-run" '/^p/{pid=substr($0,2)} /^f/{fd=$0} pid==p && fd=="fcwd" && $0=="n"dir {cwd=1} pid==p && fd=="f9" && $0=="n"mark {ok=1} END{exit !(ok && cwd)}' <<< "$handles"
}
owns() {
  awk -v p="$1" -v server="$SERVER" '$1==p && ($0 ~ /[[:space:]\/]node$/ || (p==server && $3=="next-server" && $4 ~ /^\(v[0-9.]+\)$/)) {ok=1} END{exit !ok}' <<< "$procs" &&
  awk -v p="$1" -v dir="$COPY" -v file="$2" '
    /^p/{pid=substr($0,2)} /^f/{fd=$0; mode=""} /^a/{mode=$0}
    pid==p && fd=="fcwd" && $0=="n"dir {cwd=1}
    pid==p && fd=="f2" && mode=="aw" && $0=="n"file {logfile=1}
    END{exit !(cwd && logfile)}' <<< "$handles"
}
proxy_ok() { local report; report=$(portless doctor) && grep -q 'PID file points to the responding proxy' <<< "$report"; }
remember_proxy() { proxy_ok && PROXY=$(cat "$PORTLESS_STATE_DIR/proxy.pid") && [ -n "$PROXY" ] && save_run; }
listener() { lsof -nP -t -a -iTCP:"$1" -sTCP:LISTEN; }
each_server() { "$1" "$APP" "$EVIDENCE/app.log" && "$1" "$SERVER" "$EVIDENCE/app.log" && "$1" "$ISSUER" "$EVIDENCE/issuer.log"; }
live_run() { snapshot && each_server owns && [ "$(cat "$PORTLESS_STATE_DIR/proxy.pid")" = "$PROXY" ] && owns "$PROXY" "$PORTLESS_STATE_DIR/proxy.log" && proxy_ok; }
NAME=verify.garmin-friend-finder
free_port() { node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }
until_ok() { for _ in $(seq 90); do "$@" > /dev/null 2>&1 && return 0; sleep 1; done; echo "timed out: $*" >&2; return 1; }
files() { (cd "$REPO" && comm -23 <(git ls-files -co --exclude-standard | sort -u) <(git ls-files -d | sort -u)); }
sums() { files | (cd "$REPO" && tr '\n' '\0' | xargs -0 shasum 2> /dev/null); }
iso() { env -u PNPM_HOME -u XDG_CONFIG_HOME -u XDG_CACHE_HOME -u XDG_DATA_HOME -u XDG_STATE_HOME HOME="${RUN:?}/home" CI=1 NEXT_TELEMETRY_DISABLED=1 "$@"; }
build() { SUMS=$(sums); files | tar -C "$REPO" -cf - -T - | tar -xf - -C "$COPY" && (cd "$COPY" && iso pnpm install --frozen-lockfile && iso pnpm build); }
portless() { [ -n "$PORTLESS_PORT" ] && HOME="$RUN/home" "$COPY/node_modules/.bin/portless" "$@"; }
issuer() { cd "$COPY" && exec node --input-type=module -e 'const { mockIssuer } = await import(process.cwd() + "/test/issuer.ts"); console.log((await mockIssuer()).issuer)'; }
app() { cd "$COPY" && exec env HOME="$RUN/home" NEXT_TELEMETRY_DISABLED=1 DATABASE_PATH="$RUN/friends.db" BETTER_AUTH_SECRET=disposable-local-secret-for-verification BETTER_AUTH_URL="$URL" BETTER_AUTH_CLIENT_ID=test BETTER_AUTH_CLIENT_SECRET=fixture ALLOWED_USER_SUBS=member-A,member-B E2E_LOCAL_AUTH= SEED_DEMO_DATA= VERIFY_ISSUER_URL="$ISSUER_URL" node_modules/.bin/portless run --no-worktree --name "$NAME" env NODE_OPTIONS="--import $COPY/test/shared-auth-transport.ts" node_modules/.bin/next start --hostname 127.0.0.1; }
up() { ! kill -0 "$APP" 2> /dev/null || curl -sf "$URL/"; }
launch() {
  build > "$EVIDENCE/build.log" 2>&1 < /dev/null || { echo 'STOP: build failed' >&2; tail -20 "$EVIDENCE/build.log"; return 1; }
  PORTLESS_PORT=$(free_port) && [ -n "$PORTLESS_PORT" ] || return 1
  URL=http://$NAME.localhost:$PORTLESS_PORT; save_run || return 1
  issuer > "$RUN/issuer" 2> "$EVIDENCE/issuer.log" < /dev/null & ISSUER=$!
  save_run && until_ok test -s "$RUN/issuer" || return 1; ISSUER_URL=$(cat "$RUN/issuer") && save_run || return 1
  app > "$EVIDENCE/app.log" 2>&1 < /dev/null & APP=$!
  save_run && until_ok up && remember_proxy && curl -sf "$URL/" > /dev/null || { tail -20 "$EVIDENCE/app.log"; return 1; }
  data=$(portless list --json) && APP_PORT=$(jq -er --argjson p "$APP" '.routes[] | select(.pid==$p) | .port' <<< "$data") &&
  save_run && SERVER=$(listener "$APP_PORT") && save_run && live_run
}
setup_run && launch && echo "serving $URL"
```

The first request creates the database and runs every migration. There is nothing to seed.

## Doctor

It changes nothing. It exits non-zero when any check fails, and `pw`, `api` and `login` refuse to run until it has passed. Run it again whenever something looks wrong.

```sh
check() { local what=$1; shift; if "$@" > /dev/null 2>&1; then echo "ok    $what"; else echo "FAIL  $what"; BAD=1; fi; }
route() { portless list --json | jq -e --arg host "$NAME.localhost" --argjson pid "$APP" '.routes[] | select(.hostname == $host and .pid == $pid)'; }
listeners() { local info; info=$(lsof -nP -iTCP:"$PORTLESS_PORT,$APP_PORT,${ISSUER_URL##*:}" -sTCP:LISTEN -Fn) && grep '^n' <<< "$info" | sort -u; }
loopback() { [ "$(listeners | wc -l)" -ge 3 ] && ! listeners | grep -v -E '^n(127\.0\.0\.1|\[::1\]):'; }
fresh() { [ -n "$SUMS" ] && [ "$SUMS" = "$(sums)" ]; }
serves_build() { curl -sf "$URL/" | grep -qF "$(cat "$COPY/.next/BUILD_ID")"; }
issuer_up() { kill -0 "$ISSUER" && curl -sf "$ISSUER_URL/keys"; }
signed_out() { [ "$(curl -s -o /dev/null -w '%{http_code}' "$URL/api/friends")" = 401 ]; }
doctor() { valid_run && rm -f "$RUN/ready" && live_run || return 1; BAD=0; check 'app is running' kill -0 "$APP"; check 'route belongs to our process' route; check 'every server is on loopback' loopback; check 'build matches the source' fresh; check 'serving this build' serves_build; check 'local issuer answers' issuer_up; check 'signed-out API is closed' signed_out; [ "$BAD" = 0 ] && touch "$RUN/ready"; }
ready() { valid_run && [ -f "$RUN/ready" ] || { echo 'refused: run doctor first' >&2; return 1; }; }
pw() { ready && (cd "$EVIDENCE" && HOME="$RUN/home" npx -y @playwright/cli@0.1.27 -s="ff-${EVIDENCE##*.}" "$@"); }
quiet() { local out; out=$(pw "$@") || { echo "$out"; return 1; }; ! grep -A3 '^### Error' <<< "$out"; }
api() { ready && curl -s -w ' %{http_code}\n' "$@"; }
doctor && printf '%s\n' '{"browser":{"launchOptions":{"args":["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1"]}}}' > "$RUN/browser" &&
pw open "$URL/" --config="$RUN/browser"
```

## Drive

Follow the [feature map](features/README.md) in order. For a narrow change, drive the features it touches and their preconditions. For a new file in `db/migrations/`, also start the app on a copy of a database made by the previous version and check that its devices are still listed.

## Evidence

`$EVIDENCE` holds the logs and screenshots, outside the repository. Open every screenshot. Check the rows with `rows` too, not only the page.

## Clean up

Use the same shell even after a failed launch. A stopped server is fine. On any error keep the run and evidence for inspection. Each live PID must be running Node in `$COPY` with this session’s log open for writing.

```sh
safe_pid() {
  [ -z "$1" ] && return 0
  [[ "$1" =~ ^[1-9][0-9]*$ ]] && [ "$1" -gt 1 ] || return 1
  if kill -0 "$1" 2>/dev/null; then owns "$1" "$2"; else ! awk -v p="$1" '$1==p {found=1} END{exit !found}' <<< "$procs"; fi
}
stop_pid() {
  [ -n "$1" ] && kill -0 "$1" 2>/dev/null || return 0
  snapshot && owns "$1" "$2" && kill "$1" || return 1
  for i in $(seq 50); do kill -0 "$1" 2>/dev/null || return 0; sleep .2; done; return 1
}
clean_up() {
  local proxy= log i routes
  snapshot || return 1
  log=$PORTLESS_STATE_DIR/proxy.log
  if [ -n "$PROXY" ] || [ -e "$PORTLESS_STATE_DIR/proxy.pid" ]; then
    proxy=$(cat "$PORTLESS_STATE_DIR/proxy.pid") && [ -n "$proxy" ] && [ "$proxy" = "${PROXY:-$proxy}" ] && owns "$proxy" "$log" && proxy_ok || return 1
  fi
  each_server safe_pid || return 1
  if [ -f "$RUN/browser" ]; then (cd "$EVIDENCE" && HOME="$RUN/home" npx -y @playwright/cli@0.1.27 -s="ff-${EVIDENCE##*.}" close) || return 1; fi
  each_server stop_pid || return 1
  if [ -n "$proxy" ]; then
    routes=$(portless list --json) && jq -e '.routes == []' <<< "$routes" && snapshot && owns "$proxy" "$log" &&
    [ "$(cat "$PORTLESS_STATE_DIR/proxy.pid")" = "$proxy" ] && portless proxy stop || return 1
  fi
  snapshot && awk -v e="n$EVIDENCE/" -v l="n$log" '/^f/{fd=$0} fd=="f2" && (index($0,e)==1 || $0==l) {busy=1} END{exit busy}' <<< "$handles" &&
  node -e 'for(const p of process.argv.slice(1).filter(Boolean)) {const s=require("net").createServer();s.listen(+p,"127.0.0.1",()=>s.close())}' "$PORTLESS_PORT" "$APP_PORT" "${ISSUER_URL##*:}" &&
  valid_run && rm -rf "${RUN:?}" && [ -d "$EVIDENCE" ] && git status --short && echo "ports free; evidence: $EVIDENCE"
}
clean_up
```

## Report

List the features driven, the values printed and the screenshot paths. Say that sign-in used the local issuer. Not covered: real shared Auth, Garmin hardware and the deployed database. If launch failed, quote `build.log` or `app.log`.
