import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { auth } from "@/auth";

export default async function SignIn() {
  const session = await auth();

  if (session) {
    return (
      <Link href="/account/register" className={buttonVariants()}>
        Register Device
      </Link>
    );
  }

  return (
    <Link href="/api/auth/signin" className={buttonVariants()}>
      Sign in with GitHub
    </Link>
  );
}
