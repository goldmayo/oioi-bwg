import {
  AudioLines,
  Bell,
  Disc3,
  Headphones,
  Image,
  LayoutDashboard,
  Megaphone,
  Users,
} from "lucide-react";

import { type AdminPageId, adminPaths } from "@/shared/config/admin-routes";
import { safeReturnPath } from "@/shared/lib/safe-return-path";

const sections = {
  homeCarousel: { href: adminPaths.homeCarousel, label: "홈 이미지 관리", icon: Image },
  dashboard: { href: adminPaths.dashboard, label: "대시보드", icon: LayoutDashboard },
  albums: { href: adminPaths.albumList, label: "앨범 관리", icon: Disc3 },
  songs: { href: adminPaths.songList, label: "곡 관리", icon: Headphones },
  guides: { href: adminPaths.guideList, label: "응원법 관리", icon: Megaphone },
  notifications: { href: adminPaths.notificationList, label: "알림 내역", icon: Bell },
};
type SectionId = keyof typeof sections;
const menuOrder: readonly SectionId[] = [
  "dashboard",
  "homeCarousel",
  "albums",
  "songs",
  "guides",
  "notifications",
];
export interface WorkspaceAccess {
  canManage: boolean;
  consoleSession: boolean;
  canUseOperator: boolean;
}

export function getAdminMenu({ canManage, consoleSession, canUseOperator }: WorkspaceAccess) {
  const items: { href: string; label: string; icon: typeof Image }[] = canManage
    ? menuOrder.map((id) => sections[id])
    : [sections.homeCarousel];
  if (consoleSession && canManage)
    items.push({ href: "/admin-accounts", label: "관리자 관리", icon: Users });
  if (canUseOperator)
    items.push({ href: "/operator-connect", label: "Operator 연결", icon: AudioLines });
  return items;
}

const pages: Record<AdminPageId, { section: SectionId; title?: string }> = {
  homeCarousel: { section: "homeCarousel" },
  dashboard: { section: "dashboard" },
  dashboardSettings: { section: "dashboard", title: "대시보드 관리" },
  albumList: { section: "albums" },
  albumCreate: { section: "albums", title: "앨범 추가" },
  albumEdit: { section: "albums", title: "앨범 정보 수정" },
  songList: { section: "songs" },
  songCreate: { section: "songs", title: "곡 추가" },
  songDetail: { section: "songs", title: "곡 정보" },
  songLyrics: { section: "songs", title: "가사 편집" },
  guideList: { section: "guides" },
  guideCreate: { section: "guides", title: "응원법 추가" },
  guideEdit: { section: "guides", title: "응원법 편집" },
  notificationList: { section: "notifications" },
  waveformJob: { section: "notifications", title: "파형 생성 결과" },
};
export interface AdminBreadcrumb {
  label: string;
  href?: string;
}

export function getAdminNavigation(
  pageId: AdminPageId | undefined,
  pageTitle?: string,
  parentHref?: string,
) {
  const root = { label: "콘솔", href: adminPaths.dashboard };
  if (!pageId) return { section: undefined, breadcrumbs: [root, { label: "관리자 페이지" }] };

  const page = pages[pageId];
  const section = sections[page.section];
  const ancestors: AdminBreadcrumb[] = page.section === "dashboard" ? [] : [root];
  if (!page.title) {
    return { section, breadcrumbs: [...ancestors, { label: section.label }] };
  }

  const backLink = {
    label: section.label,
    href: safeReturnPath(parentHref, section.href, [section.href]),
  };
  return {
    section,
    backLink,
    breadcrumbs: [...ancestors, backLink, { label: pageTitle ?? page.title }],
  };
}
