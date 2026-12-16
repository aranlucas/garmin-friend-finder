import { z } from "zod";
import { getDb } from "@/lib/db";
import { currentMemberId, memberRequired } from "@/lib/member";
import { reportServerError } from "@/lib/server-errors";
import { findAccount } from "@/services/accounts";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const idSchema = z.string().refine((id) => id.trim().length > 0);

export async function GET(request: NextRequest) {
  if (!(await currentMemberId())) {
    return memberRequired();
  }

  const id = idSchema.safeParse(request.nextUrl.searchParams.get("id"));

  if (!id.success) {
    return NextResponse.json({ error: "bad request" }, { status: 400 });
  }

  try {
    const user = await findAccount(await getDb(), id.data);

    return user ? NextResponse.json({}, { status: 200 }) : new Response(null, { status: 204 });
  } catch (error) {
    reportServerError(
      "account_failed",
      error instanceof Error ? error : new Error("Non-error value thrown"),
    );

    return NextResponse.json({ error: "database error" }, { status: 500 });
  }
}
