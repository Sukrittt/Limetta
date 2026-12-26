"use client";
import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { Spinner } from "@nextui-org/spinner";

import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { Icons } from "@/components/icons";
import { Button } from "@nextui-org/button";
import { buttonVariants } from "@/components/ui/button";

type LoadingState = "google" | "github";

const AuthForm = () => {
  const [isLoading, setIsLoading] = useState<LoadingState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    // NextAuth sends people back here with ?error= when sign-in fails.
    const failed = new URLSearchParams(window.location.search).has("error");

    fetch("/api/health", { signal: controller.signal })
      .then((response) => {
        if (response.status === 503) {
          setProblem(
            "Sign-in is temporarily unavailable because our database is offline. Please try again later."
          );
        } else if (failed) {
          setProblem("We could not sign you in. Please try again.");
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  const handleGoogleLogin = async () => {
    setIsLoading("google");

    try {
      await signIn("google");
    } catch (error) {
      toast({
        title: "Error",
        description: "Something went wrong.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(null);
    }
  };

  const handleGithubLogin = async () => {
    setIsLoading("github");

    try {
      await signIn("github");
    } catch (error) {
      toast({
        title: "Error",
        description: "Something went wrong.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(null);
    }
  };

  return (
    <div className="grid gap-y-4 tracking-tighter">
      {problem && (
        <p
          role="alert"
          className="rounded-lg border p-3 text-center text-sm text-warning-text"
        >
          {problem}
        </p>
      )}
      <Button
        onClick={handleGoogleLogin}
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "relative bg-transparent border"
        )}
        disabled={isLoading === "google"}
      >
        {isLoading === "google" ? (
          <Spinner color="default" size="sm" className="mr-2 absolute left-3" />
        ) : (
          <Icons.google className="h-5 w-5 absolute left-3" />
        )}{" "}
        Sign in with Google
      </Button>
      <Button
        onClick={handleGithubLogin}
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "relative bg-transparent border"
        )}
        disabled={isLoading === "github"}
      >
        {isLoading === "github" ? (
          <Spinner color="default" size="sm" className="mr-2 absolute left-3" />
        ) : (
          <Icons.gitHub className="h-4 w-4 absolute left-3" />
        )}{" "}
        Sign in with Github
      </Button>
    </div>
  );
};

export default AuthForm;
