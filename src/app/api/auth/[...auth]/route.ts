import { getAuth, readMember } from "@/auth";

async function handle(request: Request) {
  const path = new URL(request.url).pathname;

  if (path === "/api/auth/get-session" && request.method === "GET") {
    return Response.json(await readMember(await getAuth(), request.headers), {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  if (
    ![
      "/api/auth/error",
      "/api/auth/callback/aran-auth",
      "/api/auth/sign-in/social",
      "/api/auth/sign-out",
    ].includes(path)
  ) {
    return new Response(null, { status: 404 });
  }

  return (await getAuth()).handler(request);
}

export { handle as GET, handle as POST };
