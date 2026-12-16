import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isGroupMember } from "@/lib/group";

/** The signed-in group member's shared subject; undefined when signed out or outside the group. */
export async function currentMemberId(): Promise<string | undefined> {
  const session = await auth();
  const subject = session?.user?.id;

  return isGroupMember(subject) ? subject : undefined;
}

export function memberRequired() {
  return NextResponse.json({ error: "unauthorized" }, { status: 401 });
}
