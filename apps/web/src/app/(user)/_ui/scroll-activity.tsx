"use client";
import { useEffect } from "react";
export function ScrollActivity() {
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const mark = () => {
      document.documentElement.dataset.scrolling = "";
      clearTimeout(timeout);
      timeout = setTimeout(() => delete document.documentElement.dataset.scrolling, 900);
    };
    window.addEventListener("scroll", mark, { capture: true, passive: true });
    window.addEventListener("wheel", mark, { passive: true });
    window.addEventListener("pointerdown", mark, { passive: true });
    return () => {
      clearTimeout(timeout);
      delete document.documentElement.dataset.scrolling;
      window.removeEventListener("scroll", mark, true);
      window.removeEventListener("wheel", mark);
      window.removeEventListener("pointerdown", mark);
    };
  }, []);
  return null;
}
