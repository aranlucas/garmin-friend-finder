# Garmin Friend Finder features

| Feature               | Covers                                                             |
| --------------------- | ------------------------------------------------------------------ |
| [Sign-in](sign-in.md) | Sign in through shared Auth, refused outsiders, sign out           |
| [Devices](devices.md) | Register a device, duplicate IDs, share and protect a location     |
| [Map](map.md)         | The dashboard list and map, one or many friends, map without tiles |

## Baseline

Launch and Doctor from [SKILL.md](../SKILL.md) have passed in this shell, and `pw open` has run. Drive the files in this order: each one uses the state the one before it leaves. Define these helpers first:

```sh
rows() { sqlite3 "$RUN/friends.db" 'SELECT u.id, owner_sub, latitude, longitude FROM users u LEFT JOIN locations l ON l.user_id = u.id ORDER BY 1'; }
as() { ready && curl -sf "$ISSUER_URL/next-subject?sub=$1" > /dev/null; }
sees() { pw --raw run-code "async page => { await page.getByText('$1').first().waitFor({ timeout: 20000 }); return 'saw: $1' }"; }
auth_url() { ready && curl -s -c "$RUN/$1" -H 'content-type: application/json' -H "origin: $URL" -d '{"provider":"sidequest","callbackURL":"/dashboard"}' "$URL/api/auth/sign-in/social" | jq -er .url > "$RUN/auth-url"; }
login() { ready && as "$1" && until_ok auth_url "$1" && curl -s -L -b "$RUN/$1" -c "$RUN/$1" -o /dev/null -w "$1 %{http_code} %{url_effective}\n" "$(cat "$RUN/auth-url")"; }
```

## Proof rules

- A message on the page is not proof. Read `rows`, or ask the API as another member.
- A refused request must leave `rows` as it was. Print it before and after.
- Never sleep for a fixed time. Wait for a text with `sees`.
