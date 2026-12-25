import { Login } from "./login";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button-variants";
import { auth } from "@/auth";

interface SignInProps {
  failed: boolean;
}

export default async function SignIn({ failed }: SignInProps) {
  const session = await auth();

  if (session) {
    return (
      <Link href="/account/register" className={buttonVariants()}>
        Register Device
      </Link>
    );
  }

  return (
    <>
      <Login />
      {failed && (
        <p role="alert" className="border-s-2 border-destructive ps-3 text-sm">
          Sign-in failed. Check that your account belongs to this group, then try again.
        </p>
      )}
    </>
  );
}
