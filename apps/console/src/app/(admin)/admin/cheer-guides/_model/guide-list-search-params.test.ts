import { expect, it } from "vitest";

import { adminLinks, adminPaths } from "@/shared/config/admin-routes";

import { getGuideListReturn } from "./guide-list-search-params";

const list = adminPaths.guideList;
it("추가 링크에 목록 조건만 보존하고 첫 화면은 짧은 주소를 쓴다", () => {
  expect(adminLinks.guideCreateFromList(list)).toBe(adminPaths.guideCreate);
  const params = new URLSearchParams({
    search: "첫 곡 & 다음 #1",
    mode: "CONCERT",
    source: "FANDOM",
    publication: "UNPUBLISH",
    sort: JSON.stringify([{ id: "song", desc: true }]),
    page: "2",
    size: "20",
  });
  const href = adminLinks.guideCreateFromList(`${list}?${params}&selection=secret#row`);
  const input = new URL(href, "https://example.test").searchParams.get("returnTo");
  const result = new URL(getGuideListReturn(input ?? undefined), "https://example.test");
  expect(result.pathname).toBe(list);
  expect(result.searchParams.toString()).toBe(params.toString());
  expect(result.hash).toBe("");
});

it("다른 경로와 모호한 복귀 주소 또는 잘못된 조건은 쓰지 않는다", () => {
  for (const input of [
    undefined,
    [list, list],
    "//example.test",
    "/admin/songs",
    `${list}?page=-1&mode=X&size=1`,
  ]) {
    expect(getGuideListReturn(input)).toBe(list);
  }
});
