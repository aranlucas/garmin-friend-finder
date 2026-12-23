import { NextResponse } from "next/server";
import { calculateBearing, calculateDistance } from "@/lib/geo";
import { groupMemberIds } from "@/lib/group";
import { currentMemberId, memberRequired } from "@/lib/member";
import { reportServerError } from "@/lib/server-errors";
import {
  getGroupFriends,
  getGroupFriendsWithLocations,
  updateOwnedDeviceLocation,
} from "@/services/friends";
import { z } from "zod";

const coordinateSchema = z.string().trim().min(1).transform(Number).pipe(z.number());

const locationSchema = z.object({
  id: z.string().min(1),
  lat: coordinateSchema.pipe(z.number().min(-90).max(90)),
  lon: coordinateSchema.pipe(z.number().min(-180).max(180)),
});

export async function GET() {
  if (!(await currentMemberId())) {
    return memberRequired();
  }

  try {
    const friends = await getGroupFriends(groupMemberIds());

    return NextResponse.json(friends);
  } catch (error) {
    return friendsError(error instanceof Error ? error : new Error("Non-error value thrown"));
  }
}

export async function POST(request: Request) {
  const ownerId = await currentMemberId();

  if (!ownerId) {
    return memberRequired();
  }

  const formData = await request.formData().catch(() => null);

  const location = locationSchema.safeParse({
    id: formData?.get("id"),
    lat: formData?.get("lat"),
    lon: formData?.get("lon"),
  });

  if (!location.success) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  const { id, lat, lon } = location.data;

  try {
    // Unknown devices and devices owned by someone else get the same answer.
    if (!(await updateOwnedDeviceLocation(ownerId, id, lat, lon))) {
      return NextResponse.json({ error: "device not found" }, { status: 404 });
    }

    const friends = await getGroupFriendsWithLocations(groupMemberIds());

    return NextResponse.json(
      friends
        .filter((friend) => friend.id !== id)
        .map((friend) => ({
          id: friend.id,
          short_name: friend.short_name,
          latitude: friend.latitude,
          longitude: friend.longitude,
          bearing: calculateBearing(lat, lon, friend.latitude, friend.longitude),
          distance: calculateDistance(lat, lon, friend.latitude, friend.longitude),
        })),
    );
  } catch (error) {
    return friendsError(error instanceof Error ? error : new Error("Non-error value thrown"));
  }
}

function friendsError(error: Error) {
  reportServerError("friends_failed", error);

  return NextResponse.json({ error: "database error" }, { status: 500 });
}
