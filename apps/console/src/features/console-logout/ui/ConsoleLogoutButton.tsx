"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";

import { logoutAdmin } from "@/entities/console-admin";

import { Button } from "@/shared/ui/button";

export function ConsoleLogoutButton() {
  const [leaving, setLeaving] = useState(false);
  async function logout() {
    setLeaving(true);
    try {
      await logoutAdmin();
      window.location.replace("/admin-access");
    } catch {
      setLeaving(false);
      toast.error("로그아웃하지 못했습니다. 다시 시도해 주세요.");
    }
  }
  return (
    <Button type="button" variant="ghost" disabled={leaving} onClick={logout}>
      <LogOut aria-hidden="true" />
      로그아웃
    </Button>
  );
}
