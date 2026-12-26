"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Session } from "next-auth";
import { getSession } from "next-auth/react";
import { Avatar } from "@nextui-org/avatar";
import { Button } from "@nextui-org/button";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

// Loaded in the browser so the public pages can be served as static files.
export const NavUser = () => {
  const pathname = usePathname();
  const [user, setUser] = useState<Session["user"] | null>(null);

  useEffect(() => {
    // Signed-in visitors never see the home page: proxy.ts sends them on.
    if (pathname === "/") return;

    getSession().then((session) => setUser(session?.user ?? null));
  }, [pathname]);

  return user ? (
    <Avatar
      src={user.image ?? ""}
      size="sm"
      showFallback
      name={user.name ?? ""}
    />
  ) : (
    <Button
      className={cn(buttonVariants({ size: "sm" }), "rounded-full")}
      as={Link}
      href="/sign-in"
    >
      Sign In
    </Button>
  );
};
