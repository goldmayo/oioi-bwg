import { expect, it } from "vitest";

import { buildDelegatedConsoleAbility } from "./console-ability";

it.each([
  null,
  {},
  { HomeCarousel: "read" },
  { HomeCarousel: ["update", "upload"] },
  { HomeCarousel: ["read", "manage"] },
  { HomeCarousel: ["read", "publish"] },
  { HomeCarousel: ["read", "unpublish"] },
  { HomeCarousel: ["read"], Account: ["suspend"] },
  { HomeCarousel: ["read"], ac: ["create"] },
  { HomeCarousel: ["read"], role: "SUPER_ADMIN" },
  { WaveformSource: ["register"] },
  { WaveformSource: ["read", "read"] },
  { HomeCarousel: ["read"], WaveformSource: ["read", "manage"] },
])("유효하지 않은 역할 묶음은 전체를 거부한다 (%j)", (permission) => {
  expect(buildDelegatedConsoleAbility(permission).rules).toEqual([]);
});

it("권한을 다시 구성할 때 회수한 권한과 기존 계정의 공개 조회·관리 권한을 물려받지 않는다", () => {
  const before = buildDelegatedConsoleAbility({ HomeCarousel: ["read", "update"] });
  const after = buildDelegatedConsoleAbility({ HomeCarousel: ["read"] });
  expect(before.can("update", "HomeCarousel")).toBe(true);
  expect(after.can("read", "HomeCarousel")).toBe(true);
  expect(after.can("update", "HomeCarousel")).toBe(false);
  expect(after.can("read", "Song")).toBe(false);
  expect(after.can("manage", "all")).toBe(false);
  expect(after.can("read", "AuditLog")).toBe(false);
});
