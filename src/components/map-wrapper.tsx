"use client";

import type { LocatedFriend } from "@/types";
import dynamic from "next/dynamic";
import { ErrorBoundary } from "react-error-boundary";

const FriendsMap = dynamic(() => import("./friends-map"), {
  ssr: false,
  loading: () => (
    <div role="status" className="grid size-full place-items-center bg-muted text-muted-foreground">
      Loading map…
    </div>
  ),
});

interface MapWrapperProps {
  friends: LocatedFriend[];
}

export function MapWrapper({ friends }: MapWrapperProps) {
  return (
    <div className="size-full">
      <ErrorBoundary
        fallback={
          <div className="flex size-full items-center justify-center rounded-lg bg-muted p-4 text-center text-muted-foreground">
            Map unavailable. Read the saved coordinates in the friends list below.
          </div>
        }
      >
        <FriendsMap friends={friends} />
      </ErrorBoundary>
    </div>
  );
}
