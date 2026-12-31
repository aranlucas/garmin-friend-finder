const EARTH_RADIUS_FEET = 20902231; // 6371 km * 3280.84 feet/km

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const startLat = radians(lat1);
  const destLat = radians(lat2);
  const dLon = radians(lon2) - radians(lon1);

  const y = Math.sin(dLon) * Math.cos(destLat);

  const x =
    Math.cos(startLat) * Math.sin(destLat) -
    Math.sin(startLat) * Math.cos(destLat) * Math.cos(dLon);

  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a =
    Math.sin(radians(lat2 - lat1) / 2) ** 2 +
    Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(radians(lon2 - lon1) / 2) ** 2;

  // Roundoff at antipodal points can put the haversine just above one.
  const haversine = Math.max(0, Math.min(1, a));
  const c = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));

  return EARTH_RADIUS_FEET * c;
}
