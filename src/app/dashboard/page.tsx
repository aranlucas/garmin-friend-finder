import { MapWrapper } from "@/components/map-wrapper";
import { groupMemberIds } from "@/lib/group";
import { currentMemberId } from "@/lib/member";
import { getGroupFriendsWithLocations } from "@/services/friends";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!(await currentMemberId())) {
    redirect("/");
  }

  const friends = await getGroupFriendsWithLocations(groupMemberIds());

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
              <p className="text-muted-foreground tabular-nums">
                Location: {friend.latitude.toFixed(6)}, {friend.longitude.toFixed(6)}
              </p>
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
