"use client";

import Link from "next/link";
import { client } from "@/lib/auth-client";
import { Login } from "./login";
import type { Session } from "@/auth";
import { navigationMenuTriggerStyle } from "./ui/navigation-menu-trigger-style";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@/components/ui/navigation-menu";
import { ModeToggle } from "./mode-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "./ui/button";

import { User } from "lucide-react";
import { useState } from "react";

interface NavProps {
  user?: Session["user"];
}

export function MainNav({ user }: NavProps) {
  const [signOutFailed, setSignOutFailed] = useState(false);

  return (
    <div className="relative mbs-2 flex w-full items-center justify-between">
      <NavigationMenu>
        <NavigationMenuList>
          <NavigationMenuItem>
            <NavigationMenuLink render={<Link href="/" />} className={navigationMenuTriggerStyle}>
              Home
            </NavigationMenuLink>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuLink
              render={<Link href="/dashboard" />}
              className={navigationMenuTriggerStyle}
            >
              Dashboard
            </NavigationMenuLink>
          </NavigationMenuItem>
        </NavigationMenuList>
      </NavigationMenu>
      <div className="flex items-center gap-2">
        <ModeToggle />
        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" />}>
              <User />
              <span className="sr-only">User menu</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuItem className="font-normal">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm leading-none font-medium">{user.name}</p>
                    <p className="text-xs leading-none text-muted-foreground">{user.email}</p>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setSignOutFailed(false);
                    void client
                      .signOut()
                      .then(({ error }) => {
                        return error ? setSignOutFailed(true) : window.location.assign("/");
                      })
                      .catch(() => setSignOutFailed(true));
                  }}
                >
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Login>
            <User />
            <span className="sr-only">Sign in</span>
          </Login>
        )}
      </div>
      {signOutFailed && (
        <p
          role="alert"
          className="absolute inset-x-0 inset-bs-full z-50 rounded-md border bg-background p-2 text-sm text-destructive shadow-sm"
        >
          Unable to sign out. Please try again.
        </p>
      )}
    </div>
  );
}
