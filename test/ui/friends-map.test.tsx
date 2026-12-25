import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import FriendsMap from "@/components/friends-map";
import type { LocatedFriend } from "@/types";

// jsdom has no layout. Leaflet picks its zoom from the size of the map on the page.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(400);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function friend(id: string, latitude: number, longitude: number): LocatedFriend {
  return { id, short_name: id, latitude, longitude, updated_at: null };
}

/** Zoom levels of the map tiles on screen; tile URLs end in /zoom/x/y.png. */
function shownZooms(friends: LocatedFriend[]) {
  const { container } = render(<FriendsMap friends={friends} />);

  const zooms = Array.from(
    container.querySelectorAll<HTMLImageElement>("img.leaflet-tile"),
    (tile) => Number(new URL(tile.src).pathname.split("/")[1]),
  );

  return [...new Set(zooms)];
}

test.each([
  ["one friend", [friend("a", 47.6, -122.3)]],
  ["friends at the same spot", [friend("a", 47.6, -122.3), friend("b", 47.6, -122.3)]],
])("shows the surroundings of %s, not the closest zoom", (_case, friends) => {
  expect(shownZooms(friends)).toEqual([15]);
});

test("still zooms out until distant friends all fit", () => {
  const [zoom] = shownZooms([friend("a", 47.6, -122.3), friend("b", 40.7, -74)]);

  expect(zoom).toBeLessThan(6);
});
