import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { currentMemberId, memberRequired } from "@/lib/member";
import { reportServerError } from "@/lib/server-errors";
import { registerAccount } from "@/services/accounts";
import { z } from "zod";

const registrationSchema = z.object({
  id: z.string().refine((id) => id.trim().length > 0),
  shortName: z.string().refine((name) => name.trim().length > 0),
});

export async function POST(request: Request) {
  const ownerId = await currentMemberId();

  if (!ownerId) {
    return memberRequired();
  }

  try {
    const body: unknown = await request.json().catch(() => null);
    const registration = registrationSchema.safeParse(body);

    if (!registration.success) {
      return NextResponse.json({ error: "Invalid registration data" }, { status: 400 });
    }

    const { id, shortName } = registration.data;

    const db = await getDb();

    const user = await registerAccount(db, ownerId, id, shortName);

    if (!user) {
      return NextResponse.json({ error: "Device already registered" }, { status: 409 });
    }

    return NextResponse.json(user);
  } catch (error) {
    reportServerError(
      "registration_failed",
      error instanceof Error ? error : new Error("Non-error value thrown"),
    );

    return NextResponse.json({ error: "Failed to register" }, { status: 500 });
  }
}
