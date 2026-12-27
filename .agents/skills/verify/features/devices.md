# Devices

A member registers a device under its ID and a short name. Only that member can move it; the whole group can see where it is.

## Sub-features

- Register a device in the browser.
- Refuse an ID that is already taken.
- Save a location through the API, for the owner only.
- Refuse coordinates that are missing, blank or off the map.

## How to get to it (user POV)

Signed in, choose **Register Device** on the home page. Devices send locations to `POST /api/friends`; there is no form for it.

## Driving it with Playwright CLI and curl

Preconditions: baseline helpers from the [feature map](README.md).

1. Sign in: member A in the browser and in `curl`, member B in `curl`. Expect `200` and `/dashboard` for both.

   ```sh
   login member-B; login member-A
   as member-A; quiet goto "$URL/"; quiet click "getByRole('button', { name: 'Sign in with shared Auth' })"; sees 'Friend Locations'
   ```

2. Register `watch-1`, then the same ID again. Expect `saw: Register Device` back on the home page, then `saw: This device ID is already registered.` and one row, owned by `member-A`.

   ```sh
   register() { quiet goto "$URL/account/register"; quiet fill "getByLabel('Device ID', { exact: true })" "$1"; quiet fill "getByLabel('Short Name')" "$2"; quiet click "getByRole('button', { name: 'Register', exact: true })"; }
   register watch-1 'Trail A'
   pw --raw run-code "async page => { await page.getByRole('link', { name: 'Register Device', exact: true }).waitFor({ timeout: 20000 }); return 'saw: Register Device' }"
   register watch-1 'Again'; sees 'This device ID is already registered.'; rows
   pw screenshot --filename=register.png > /dev/null
   ```

3. Move it. Expect `404` for member B, who must not learn that it exists, and `200` for member A with latitude 0. Zero is a real coordinate.

   ```sh
   move() { api -b "$RUN/$1" -F "id=$2" -F "lat=$3" -F "lon=$4" "$URL/api/friends"; }
   move member-B watch-1 45 45; move member-A watch-1 0 -122.5; rows
   ```

4. Send bad coordinates. Expect `400` five times and an unchanged row.

   ```sh
   move member-A watch-1 91 0; move member-A watch-1 0 181; move member-A watch-1 ' ' 0; move member-A watch-1 NaN 0
   api -b "$RUN/member-A" -F id=watch-1 -F lat=1 "$URL/api/friends"; rows
   ```

5. Read the list as member B. Expect `watch-1` at `0`, `-122.5`.

   ```sh
   api -b "$RUN/member-B" "$URL/api/friends"
   ```

## Gotchas

- A device without an owner stays hidden and read-only. That is deliberate, for devices from before sign-in.
- `rows` reads a live SQLite file. Never write to it while the app runs.
