"use client";

import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname } from "next/navigation";

import { getAdminPageId } from "@/shared/config/admin-routes";

import { getAdminNavigation } from "../_config/admin-navigation";

type PageLocation = { title: string; parentHref?: string; guideSongId?: string };
type Location = (PageLocation & { pathname: string }) | null;
const context = createContext<{
  location: Location;
  setLocation: Dispatch<SetStateAction<Location>>;
} | null>(null);

export function AdminLocationProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<Location>(null);
  const value = useMemo(() => ({ location, setLocation }), [location]);
  return <context.Provider value={value}>{children}</context.Provider>;
}

/** 페이지에서 확인한 제목과 복귀 정보를 전달한다. 헤더는 도메인 데이터를 다시 조회하지 않는다. */
export function AdminPageLocation({ title, parentHref, guideSongId }: PageLocation) {
  const owner = useContext(context);
  const pathname = usePathname();
  const setLocation = owner?.setLocation;
  useEffect(() => {
    const entry = { pathname, title, parentHref, guideSongId };
    setLocation?.(entry);
    return () => setLocation?.((current) => (current === entry ? null : current));
  }, [setLocation, pathname, title, parentHref, guideSongId]);
  return null;
}

export function useAdminNavigation() {
  const owner = useContext(context);
  const pathname = usePathname();
  const page = owner?.location?.pathname === pathname ? owner.location : null;
  return getAdminNavigation(
    getAdminPageId(pathname),
    page?.title,
    page?.parentHref,
    page?.guideSongId,
  );
}
