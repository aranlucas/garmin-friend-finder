"use client";

import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { LatLngBounds, LatLngTuple } from "leaflet";
import { icon, latLngBounds } from "leaflet";
import type { LocatedFriend } from "@/types";

const MAP_CONFIG = {
  SEATTLE: {
    position: [47.6062, -122.3321] satisfies LatLngTuple,
    zoom: 12,
  },
  BOUNDS_PADDING: 0.2,
  // One friend, or several at one spot, has no extent: without a limit the map opens fully zoomed
  // in, with nothing around the pin to show where it is.
  BOUNDS_OPTIONS: { maxZoom: 15 },
  ATTRIBUTION:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  TILE_URL: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
} as const;

const FRIEND_ICON = icon({
  iconUrl: "/friend-marker.svg",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});

function calculateBounds(friends: LocatedFriend[]): LatLngBounds | null {
  if (friends.length === 0) {
    return null;
  }

  const coordinates = friends.map((friend): LatLngTuple => [friend.latitude, friend.longitude]);

  return latLngBounds(coordinates).pad(MAP_CONFIG.BOUNDS_PADDING);
}

interface FriendsMapProps {
  friends: LocatedFriend[];
}

export default function FriendsMap({ friends }: Readonly<FriendsMapProps>) {
  const bounds = calculateBounds(friends);

  return (
    <MapContainer
      bounds={bounds ?? undefined}
      boundsOptions={MAP_CONFIG.BOUNDS_OPTIONS}
      zoom={bounds ? undefined : MAP_CONFIG.SEATTLE.zoom}
      center={bounds ? undefined : MAP_CONFIG.SEATTLE.position}
      className="z-0 size-full rounded-lg"
    >
      <TileLayer attribution={MAP_CONFIG.ATTRIBUTION} url={MAP_CONFIG.TILE_URL} />
      {friends.map((friend) => (
        <Marker
          key={friend.id}
          alt={friend.short_name}
          position={[friend.latitude, friend.longitude]}
          icon={FRIEND_ICON}
        >
          <Popup className="text-sm font-medium">{friend.short_name}</Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
