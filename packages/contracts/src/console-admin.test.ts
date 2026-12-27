import { expect, it } from "vitest";
import { PERMISSION_MATRIX } from "./authorization";
import { adminCommandSchema, adminOverviewSchema, delegatedPermissions } from "./console-admin";

const id = "019a0170-0000-7000-8000-000000000001";
const role = "editor";
const permission = { HomeCarousel: ["upload", "read"], WaveformSource: ["register", "read"] };
const overview = { roles: [{ id, role, permission }], members: [], invitations: [] };

it.each([
  ["ad***@e***", true],
  ["***@e***", true],
  ["***", true],
  ["admin@example.invalid", false],
  ["ad***@example.invalid", false],
  ["admin***@e***", false],
  ["ad***@e***.invalid", false],
  ["ad***@e***\n", false],
  ["***@***", false],
  ["", false],
] as const)("관리자·초대 응답에서 고정된 마스킹 형식만 허용한다 (%j)", (email, allowed) => {
  const members = [{ userId: id, email, role }];
  const invitations = [{ id, email, role, expiresAt: "2027-01-01T00:00:00.000Z" }];
  expect(adminOverviewSchema.safeParse({ ...overview, members }).success).toBe(allowed);
  expect(adminOverviewSchema.safeParse({ ...overview, invitations }).success).toBe(allowed);
});

it.each(Object.entries(PERMISSION_MATRIX))(
  "%s 위임 범위는 중복이 없고 슈퍼 전용 행동과 겹치지 않는다",
  (subject, { delegatable, required, superOnly }) => {
    const actions = [...delegatable, ...superOnly];
    expect(new Set(actions).size).toBe(actions.length);
    expect(delegatedPermissions.parse({ [subject]: required })).toEqual({ [subject]: required });
    expect(delegatedPermissions.parse({ [subject]: delegatable })).toEqual({
      [subject]: delegatable,
    });
    for (const action of superOnly) {
      expect(delegatedPermissions.safeParse({ [subject]: [...required, action] }).success).toBe(
        false,
      );
    }
  },
);

it("위임 조합의 등록·조회·수정에서 행동과 순서를 보존한다", () => {
  const input = adminCommandSchema.parse({ action: "createRole", role, permission });
  const [current] = adminOverviewSchema.parse(overview).roles;
  expect(current?.permission).toEqual(permission);
  expect(
    adminCommandSchema.parse({ action: "updateRole", role, permission: current?.permission }),
  ).toEqual({ ...input, action: "updateRole" });
});

it.each([" Editor ", "EDITOR", "super_admin", "owner"])(
  "저장된 역할 이름 %s를 다른 이름으로 변환하지 않는다",
  (name) => {
    expect(
      adminOverviewSchema.safeParse({ ...overview, roles: [{ id, role: name, permission }] })
        .success,
    ).toBe(false);
  },
);
it.each([
  {},
  { WaveformSource: ["read"] },
  { WaveformSource: ["read", "register", "register"] },
  { HomeCarousel: ["read", "read"] },
  { HomeCarousel: ["upload"] },
  { ...permission, HomeCarousel: ["read", "publish"] },
  { ...permission, Song: ["read"] },
])("허용되지 않은 묶음은 일부만 반영하지 않는다 (%j)", (invalid) => {
  expect(delegatedPermissions.safeParse(invalid).success).toBe(false);
  expect(
    adminOverviewSchema.safeParse({ ...overview, roles: [{ id, role, permission: invalid }] })
      .success,
  ).toBe(false);
});
