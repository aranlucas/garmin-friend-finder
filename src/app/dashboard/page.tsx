import { MapWrapper } from "@/components/map-wrapper";
import { groupMemberIds } from "@/lib/group";
import { currentMemberId } from "@/lib/member";
import { getGroupFriendsWithLocations } from "@/services/friends";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const relativeTime = new Intl.RelativeTimeFormat("en");

function locationAge(updatedAt: number | null, now: number) {
  if (updatedAt === null) {
    return "Last update unknown";
  }

  const seconds = Math.max(0, Math.floor((now - updatedAt) / 1000));

  if (seconds < 60) {
    return `Updated ${relativeTime.format(-seconds, "second")}`;
  }

  if (seconds < 3600) {
    return `Updated ${relativeTime.format(-Math.floor(seconds / 60), "minute")}`;
  }

  if (seconds < 86400) {
    return `Updated ${relativeTime.format(-Math.floor(seconds / 3600), "hour")}`;
  }

  return `Updated ${relativeTime.format(-Math.floor(seconds / 86400), "day")}`;
}

export default async function DashboardPage() {
  if (!(await currentMemberId())) {
    redirect("/");
  }

  const friends = await getGroupFriendsWithLocations(groupMemberIds());
  const now = Date.now();

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-8 sm:px-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-4xl font-bold">Friend Locations</h1>
        <p className="text-muted-foreground">Last shared positions from your group’s devices.</p>
      </header>

      <section className="w-full" aria-label="Map showing friend locations">
        <div className="h-80 overflow-hidden rounded-lg border sm:h-96">
          <MapWrapper friends={friends} />
        </div>
      </section>

      <section className="w-full" aria-label="Friends list">
        <div className="divide-y">
          {friends.map((friend) => (
            <div key={friend.id} className="grid gap-1 py-4 sm:grid-cols-2 sm:items-baseline">
              <h2 className="text-lg font-semibold wrap-anywhere">{friend.short_name}</h2>
              <div className="text-muted-foreground tabular-nums">
                <p>
                  Location: {friend.latitude.toFixed(6)}, {friend.longitude.toFixed(6)}
                </p>
                <p>{locationAge(friend.updated_at, now)}</p>
              </div>
            </div>
          ))}
        </div>

        {friends.length === 0 && (
          <p className="text-center text-muted-foreground">
            No saved positions yet. Friends appear here once their registered device shares
            coordinates.
          </p>
        )}
      </section>
    </div>
  );
}
