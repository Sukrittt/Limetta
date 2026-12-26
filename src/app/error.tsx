"use client";
import { signOut } from "next-auth/react";

import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { ErrorCard } from "@/components/ui/error-card";

export default function ErrorPage() {
  return (
    <Shell variant="centered" className="mt-0 h-screen">
      <ErrorCard
        title="We could not load your data"
        description="Something on our side did not respond. Try again in a moment, or sign out and back in if this keeps happening."
      />
      <div className="flex justify-center gap-x-2">
        <Button onClick={() => window.location.reload()}>Try again</Button>
        <Button
          variant="ghost"
          onClick={() => signOut({ callbackUrl: "/sign-in" })}
        >
          Sign out
        </Button>
      </div>
    </Shell>
  );
}
