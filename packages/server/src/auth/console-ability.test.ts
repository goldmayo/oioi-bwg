import { expect, it } from "vitest";

import {
  buildDelegatedConsoleAbility,
  buildSuperAdminAbility,
  createOperatorContext,
  readDelegatedAbility,
} from "./console-ability";

it.each([
  null,
  { HomeCarousel: ["read", "read"] },
  { HomeCarousel: ["upload"] },
  { HomeCarousel: [], WaveformSource: ["read", "register"] },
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

const operator = ["read", "register"];
it.each([
  [undefined, true, false, false],
  [["read"], false, false, false],
  [["read", "update"], false, true, false],
  [["read", "upload"], false, false, true],
  [["read", "update", "upload"], false, true, true],
  [["read"], true, false, false],
  [["read", "update"], true, true, false],
  [["read", "upload"], true, false, true],
  [["read", "update", "upload"], true, true, true],
] as const)(
  "저장된 조합을 정확히 복원한다 (캐러셀 %j, Operator %s)",
  (carousel, waveform, update, upload) => {
    const ability = readDelegatedAbility(
      "editor",
      JSON.stringify({
        HomeCarousel: carousel,
        WaveformSource: waveform ? operator : undefined,
      }),
    );
    expect(ability?.can("read", "HomeCarousel")).toBe(!!carousel);
    expect(ability?.can("update", "HomeCarousel")).toBe(update);
    expect(ability?.can("upload", "HomeCarousel")).toBe(upload);
    expect(ability?.can("read", "WaveformSource")).toBe(waveform);
    expect(ability?.can("register", "WaveformSource")).toBe(waveform);
    expect(ability?.can("publish", "HomeCarousel")).toBe(false);
    expect(ability?.can("unpublish", "HomeCarousel")).toBe(false);
    expect(ability?.can("manage", "all")).toBe(false);
  },
);

it("시스템 역할을 위임으로 복원하지 않고 발급된 연결에는 파형 두 행동만 허용한다", () => {
  expect(
    readDelegatedAbility("super_admin", JSON.stringify({ WaveformSource: operator })),
  ).toBeNull();
  expect(readDelegatedAbility("editor", "{")).toBeNull();
  expect(buildSuperAdminAbility().can("publish", "HomeCarousel")).toBe(true);
  expect(createOperatorContext("actor", null).ability.rules).toEqual([
    { action: operator, subject: "WaveformSource" },
  ]);
});
