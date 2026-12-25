# Sign-in

Members sign in with a shared Auth account. The server lets in only the account IDs on its allowlist, on every request.

## Sub-features

- Signed-out visitors see the home page and a sign-in button, and no member data.
- An allowlisted member lands on the dashboard.
- An account outside the group gets no session.
- Signing out ends the session.

## How to get to it (user POV)

Open the site and choose **Sign in with shared Auth**, or the person icon at the top right. When signed in, that icon is **User menu**, with **Sign out**.

## Driving it with Playwright CLI

Preconditions: baseline only.

1. Ask for member data signed out. Expect `401`, and the dashboard sending the browser back to `/`.

   ```sh
   api "$URL/api/friends"; quiet goto "$URL/dashboard"; pw --raw eval location.pathname
   ```

2. Read the request the sign-in button starts. Expect the local issuer, `S256`, and this app's own callback.

   ```sh
   ready && until_ok auth_url probe; jq -Rr '[(split("?")[0]), (capture("code_challenge_method=(?<m>[^&]*)").m), (capture("redirect_uri=(?<r>[^&]*)").r | @urid)] | .[]' "$RUN/auth-url"
   ```

3. Sign in as somebody outside the group. Expect `saw: Sign-in did not finish. If your account belongs to this group` on `/`, and `401` for their session.

   ```sh
   as outsider; quiet goto "$URL/"; quiet click "getByRole('button', { name: 'Sign in with shared Auth' })"; sees 'Sign-in did not finish. If your account belongs to this group'
   pw --raw eval location.pathname; pw --raw eval "fetch('/api/friends').then((r) => r.status)"; pw screenshot --filename=refused.png > /dev/null
   ```

4. Sign in as member A in the browser. Expect `saw: Friend Locations` and `/dashboard`.

   ```sh
   as member-A; quiet goto "$URL/"; quiet click "getByRole('button', { name: 'Sign in with shared Auth' })"; sees 'Friend Locations'; pw --raw eval location.pathname
   pw screenshot --filename=signed-in.png > /dev/null
   ```

5. Sign out. Expect the sign-in button on `/`, and `401` from the page's own cookies.

   ```sh
   quiet click "getByRole('button', { name: 'User menu' })"; quiet click "getByRole('menuitem', { name: 'Sign out' })"; sees 'Sign in with shared Auth'
   pw --raw eval "fetch('/api/friends').then((r) => r.status)"
   ```

## Gotchas

- Better Auth allows three sign-ins per 10 seconds. `login` retries until it is let through. The button shows `Unable to sign in. Please try again.` instead.
- The issuer signs in whoever `as` named last. Call `as` right before each sign-in.
