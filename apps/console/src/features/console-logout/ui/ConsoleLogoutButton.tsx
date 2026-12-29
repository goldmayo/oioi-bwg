"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";

import { getLogoutErrorMessage, logoutAdmin } from "@/entities/console-admin";

import { Button } from "@/shared/ui/button";

export function ConsoleLogoutButton() {
  const [leaving, setLeaving] = useState(false);
  async function logout() {
    setLeaving(true);
    try {
      await logoutAdmin();
      window.location.replace("/admin-access");
    } catch (error) {
      setLeaving(false);
      toast.error(getLogoutErrorMessage(error));
    }
  }
  return (
    <Button type="button" variant="ghost" disabled={leaving} onClick={logout}>
      <LogOut aria-hidden="true" />
      로그아웃
    </Button>
  );
}
