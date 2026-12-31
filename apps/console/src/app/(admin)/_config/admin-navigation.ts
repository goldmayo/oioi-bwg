import {
  Bell,
  Disc3,
  Headphones,
  History,
  Image,
  LayoutDashboard,
  Megaphone,
  Users,
} from "lucide-react";

import { adminLinks, type AdminPageId, adminPaths } from "@/shared/config/admin-routes";
import { safeReturnPath } from "@/shared/lib/safe-return-path";

const sections = {
  adminAccounts: { href: adminPaths.adminAccounts, label: "관리자 계정", icon: Users },
  audit: { href: adminPaths.audit, label: "감사 이력", icon: History },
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
  canViewCarousel: boolean;
  consoleSession: boolean;
}

export function getAdminMenu({ canManage, canViewCarousel, consoleSession }: WorkspaceAccess) {
  const items = menuOrder
    .filter((id) => (id === "homeCarousel" ? canViewCarousel : canManage))
    .map((id) => sections[id]);
  if (consoleSession && canManage) items.push(sections.adminAccounts, sections.audit);
  return items;
}

const pages: Record<AdminPageId, { section: SectionId; title?: string }> = {
  adminAccounts: { section: "adminAccounts" },
  audit: { section: "audit" },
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
  guideSongId?: string,
) {
  const root = { label: "콘솔", href: adminPaths.dashboard };
  if (!pageId) return { section: undefined, breadcrumbs: [root, { label: "관리자 페이지" }] };

  const page = pages[pageId];
  const section = sections[page.section];
  const ancestors: AdminBreadcrumb[] = page.section === "dashboard" ? [] : [root];
  if (!page.title) {
    return { section, breadcrumbs: [...ancestors, { label: section.label }] };
  }

  // 응원법 편집기에서만 서버가 조회한 원곡을 목록 외 복귀 대상으로 허용한다.
  const songHref = pageId === "guideEdit" && guideSongId ? adminLinks.song(guideSongId) : undefined;
  const href = safeReturnPath(
    parentHref,
    section.href,
    songHref ? [section.href, songHref] : [section.href],
  );
  const backLink = {
    label: href.split(/[?#]/, 1)[0] === songHref ? "곡 정보" : section.label,
    href,
  };
  return {
    section,
    backLink,
    breadcrumbs: [...ancestors, backLink, { label: pageTitle ?? page.title }],
  };
}
