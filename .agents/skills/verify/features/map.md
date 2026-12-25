# Map

The dashboard shows each friend's last saved position as a pin and as coordinates in a list.

## Sub-features

- List every located device with its coordinates and age.
- One pin per device; choosing a pin shows its short name.
- Open at a zoom that shows where the pins are.
- Keep the list readable when map tiles do not load.

## How to get to it (user POV)

**Dashboard** in the top menu. Positions are read when the page loads; refresh to see newer ones.

## Driving it with Playwright CLI

Preconditions: `watch-1` registered and moved by [Devices](devices.md), its `move` helper, and member A signed in in the browser.

1. Open the dashboard with one friend. Expect `Location: 0.000000, -122.500000`, one pin, and zoom 15: close enough to be useful, with something around the pin.

   ```sh
   map() { pw --raw run-code "async page => { await page.locator('.leaflet-marker-icon').first().waitFor({ timeout: 20000 }); return page.evaluate(() => ({ pins: document.querySelectorAll('.leaflet-marker-icon').length, zooms: [...new Set([...document.querySelectorAll('.leaflet-tile')].map((t) => t.src.split('/')[3]))] })) }"; }
   move member-A watch-1 47.6 -122.33 && move member-A watch-1 0 -122.5; quiet goto "$URL/dashboard"; map
   pw --raw eval "document.querySelector('[aria-label=\"Friends list\"]').innerText"
   ```

2. Add a second friend across the country. Expect two pins, both in view, and a zoom below 6.

   ```sh
   move member-A watch-1 47.6 -122.33; api -b "$RUN/member-B" -H 'content-type: application/json' -d '{"id":"watch-2","shortName":"Trail B"}' "$URL/api/account/register"; move member-B watch-2 40.7 -74
   quiet goto "$URL/dashboard"; map; quiet click "getByRole('button', { name: 'Trail B' })"; says_popup() { pw --raw eval "document.querySelector('.leaflet-popup-content')?.innerText"; }; says_popup
   pw screenshot --filename=dashboard.png > /dev/null
   ```

3. Block the map tiles. Expect two pins and both names in the list.

   ```sh
   quiet route '**/*.tile.openstreetmap.org/**' --status=503; quiet goto "$URL/dashboard"; map; sees 'Trail B'; quiet unroute
   ```

## Gotchas

- Tiles come from OpenStreetMap in the browser. Without network the map is grey, and the pins and list still work.
- The transport blocks the server's outbound requests only, not the browser's.
