"use client";

import { client } from "@/lib/auth-client";
import { useState, type ReactNode } from "react";
import { Button } from "./ui/button";

interface LoginProps {
  children?: ReactNode;
}

export function Login({ children }: LoginProps) {
  const [failed, setFailed] = useState(false);

  const login = async () => {
    setFailed(false);

    const result = await client.signIn.social({
      provider: "sidequest",
      callbackURL: "/dashboard",
    });

    if (result.error) {
      setFailed(true);
    }
  };

  return (
    <>
      <Button
        variant={children ? "ghost" : "default"}
        size={children ? "icon" : "default"}
        onClick={() => {
          void login().catch(() => setFailed(true));
        }}
      >
        {children ?? "Sign in with shared Auth"}
      </Button>
      {failed && <p role="alert">Unable to sign in. Please try again.</p>}
    </>
  );
}
