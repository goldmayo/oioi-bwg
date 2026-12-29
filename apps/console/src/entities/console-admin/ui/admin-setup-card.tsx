"use client";

import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { adminAccessSchema } from "@oioi-bwg/contracts/console-admin";
import Link from "next/link";

import { AppLogo } from "@/shared/ui/app-logo";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";

type SetupResult = { status: "done" } | { status: "unknown" | "stopped"; message: string };
export type AdminSetupStep = {
  token: string;
  finish: (result: SetupResult) => void;
};

type Props = {
  title: string;
  missing: string;
  success: string;
  children: (props: AdminSetupStep) => ReactNode;
};

export function AdminSetupCard({ title, missing, success, children }: Props) {
  const [link, setLink] = useState<{ token: string; id: number } | SetupResult | null>(null);
  const sequence = useRef(0);
  useLayoutEffect(() => {
    function readLink() {
      const fragment = location.hash;
      if (!fragment) return;
      history.replaceState(history.state, "", location.pathname);
      const values = new URLSearchParams(fragment.slice(1)).getAll("token");
      const value = values[0];
      setLink(
        values.length === 1 &&
          value &&
          adminAccessSchema.safeParse({ action: "enroll", token: value }).success
          ? { token: value, id: ++sequence.current }
          : null,
      );
    }
    function discard() {
      setLink(null);
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    window.addEventListener("pagehide", discard);
    return () => {
      window.removeEventListener("hashchange", readLink);
      window.removeEventListener("pagehide", discard);
    };
  }, []);

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="justify-items-center">
        <AppLogo className="text-2xl" />
        <h1 className="text-lg font-semibold">{title}</h1>
      </CardHeader>
      <CardContent>
        {link && "status" in link ? (
          <div className="space-y-4">
            <p
              role={link.status === "done" ? "status" : "alert"}
              className="text-sm leading-relaxed"
            >
              {link.status === "done" ? success : link.message}
            </p>
            {link.status !== "stopped" && (
              <Button asChild className="h-11 w-full">
                <Link href="/admin-access">관리자 로그인</Link>
              </Button>
            )}
          </div>
        ) : link ? (
          <Fragment key={link.id}>
            {children({
              token: link.token,
              finish: (result) => setLink((current) => (current === link ? result : current)),
            })}
          </Fragment>
        ) : (
          <p className="text-muted-foreground text-center text-sm">{missing}</p>
        )}
      </CardContent>
    </Card>
  );
}
