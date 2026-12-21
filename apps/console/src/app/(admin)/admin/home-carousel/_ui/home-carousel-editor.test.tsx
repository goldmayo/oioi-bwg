import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApiError } from "@/shared/api/http-errors";

import { HomeCarouselEditor } from "./home-carousel-editor";
import { HomeCarouselScreen } from "./home-carousel-screen";

const state = vi.hoisted(() => ({
  ability: vi.fn(),
  upload: vi.fn(),
  save: vi.fn(),
  publish: vi.fn(),
  hide: vi.fn(),
}));
vi.mock("@/features/auth/api/actions", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/features/auth/api/api", () => ({ getCurrentAbility: state.ability }));
const empty = {
  id: null,
  lockVersion: 0,
  draftSlides: [],
  publishedSlides: [],
  updatedAt: null,
  publishedAt: null,
};
vi.mock("@/entities/home-carousel/api", () => ({
  homeCarouselQueries: {
    admin: () => ({
      queryKey: ["home-carousel", "admin"],
      queryFn: async () => empty,
      staleTime: Infinity,
    }),
  },
  homeCarouselMutations: {
    upload: () => ({ mutationFn: state.upload }),
    save: () => ({ mutationFn: state.save }),
    publish: () => ({ mutationFn: state.publish }),
    unpublish: () => ({ mutationFn: state.hide }),
  },
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.clearAllMocks();
  state.upload.mockResolvedValue({
    url: "https://assets.example.test/banner.webp",
    width: 1600,
    height: 600,
  });
});
const readOnly = {
  canView: true,
  canSaveDraft: false,
  canUploadImage: false,
  canReplaceDraftImage: false,
  canPublish: false,
  canUnpublish: false,
};
const fullAccess = {
  canView: true,
  canSaveDraft: true,
  canUploadImage: true,
  canReplaceDraftImage: true,
  canPublish: true,
  canUnpublish: true,
};
const existing = {
  ...empty,
  lockVersion: 1,
  draftSlides: [
    {
      name: "첫 이미지",
      alt: "첫 안내",
      href: null,
      isEnabled: true,
      image: { url: "https://assets.example.test/banner.webp", width: 1600, height: 600 },
    },
  ],
};

function renderEditor(access: typeof fullAccess, data: typeof existing | typeof empty) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(["home-carousel", "admin"], data);
  return render(
    <QueryClientProvider client={client}>
      <HomeCarouselEditor access={access} />
    </QueryClientProvider>,
  );
}

it("세션이 만료되면 캐러셀 조작을 차단하고 같은 계정의 재인증 후 입력을 복원한다", async () => {
  const client = new QueryClient();
  const admin = {
    accountId: "019a0170-0000-7000-8000-000000000001",
    rules: [{ action: "manage", subject: "all" }],
  };
  client.setQueryData(["auth", "ability"], admin);
  client.setQueryData(["home-carousel", "admin"], existing);
  state.ability.mockResolvedValue({ accountId: null, rules: [] });
  state.save.mockRejectedValueOnce(
    new ApiError(401, { code: "UNAUTHENTICATED", message: "로그인이 필요합니다." }),
  );
  render(
    <QueryClientProvider client={client}>
      <HomeCarouselScreen />
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByLabelText("관리용 이름"), { target: { value: "미저장 초안" } });
  fireEvent.click(screen.getByRole("button", { name: "초안 저장" }));
  await screen.findByRole("link", { name: "다시 로그인" });
  expect(screen.queryByLabelText("관리용 이름")).toBeNull();
  expect(
    screen.queryByRole("button", { name: /초안 저장|초안 공개|전체 숨김|이미지 추가|이미지 교체/ }),
  ).toBeNull();
  await waitFor(() => expect(state.ability).toHaveBeenCalled());
  state.ability.mockResolvedValue(admin);
  fireEvent.click(screen.getByRole("button", { name: "로그인 상태 확인" }));
  await screen.findByDisplayValue("미저장 초안");
  expect(screen.getByRole("button", { name: "초안 저장" }).matches(":disabled")).toBe(false);
  expect(state.save).toHaveBeenCalledOnce();
});

it("조회 권한으로는 업로드·편집·공개를 제공하지 않고 미리보기를 유지한다", () => {
  renderEditor(readOnly, existing);
  expect(screen.getByLabelText("관리용 이름").matches(":disabled")).toBe(true);
  expect(
    screen.queryByRole("button", {
      name: /초안 저장|초안 공개|전체 숨김|이미지 추가|이미지 교체|초안에서 제거/,
    }),
  ).toBeNull();
  expect(screen.queryByLabelText("홈 이미지 파일")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "현재 공개본" }));
  expect(screen.getByText("공개된 이미지가 없습니다.")).toBeTruthy();
});

it("조회와 업로드만 가능하면 초안이 가득 차도 주소를 복사하고 기존 초안은 유지한다", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  renderEditor(
    { ...readOnly, canUploadImage: true },
    {
      ...existing,
      draftSlides: Array.from({ length: 10 }, () => existing.draftSlides[0]!),
    },
  );
  expect(screen.getByRole("button", { name: "이미지 업로드" }).matches(":disabled")).toBe(false);
  const url = "https://assets.example.test/uploaded.webp";
  state.upload.mockResolvedValueOnce({ url, width: 600, height: 300 });
  fireEvent.change(screen.getByLabelText("홈 이미지 파일"), {
    target: { files: [new File(["banner"], "업로드.png", { type: "image/png" })] },
  });
  const address = await screen.findByLabelText("업로드한 이미지 주소 (600 × 300)");
  expect((address as HTMLInputElement).value).toBe(url);
  fireEvent.click(screen.getByRole("button", { name: "주소 복사" }));
  await screen.findByText("이미지 주소를 복사했습니다.");
  expect(writeText).toHaveBeenCalledWith(url);
  expect(screen.getAllByLabelText("관리용 이름")).toHaveLength(10);
  expect(
    screen.queryByRole("button", {
      name: /초안 저장|초안 공개|전체 숨김|이미지 추가|이미지 교체|초안에서 제거/,
    }),
  ).toBeNull();
  expect(state.save).not.toHaveBeenCalled();
  expect(state.publish).not.toHaveBeenCalled();
  expect(state.hide).not.toHaveBeenCalled();
});

it("초안 편집자는 이미지 업로드·공개 권한이 없어도 기존 내용을 저장할 수 있다", async () => {
  renderEditor({ ...readOnly, canSaveDraft: true }, existing);
  expect(
    screen.queryByRole("button", { name: /초안 공개|전체 숨김|이미지 추가|이미지 교체/ }),
  ).toBeNull();
  expect(screen.queryByLabelText("홈 이미지 파일")).toBeNull();
  state.save.mockResolvedValueOnce({ ...existing, lockVersion: 2 });
  fireEvent.change(screen.getByLabelText("관리용 이름"), { target: { value: "여름 공연" } });
  fireEvent.click(screen.getByRole("button", { name: "초안 저장" }));
  await screen.findByText(/초안을 저장했습니다. 공개하려면 슈퍼 관리자에게 요청/);
  expect(state.save).toHaveBeenCalledOnce();
});

it("업로드 직후 새 행을 안전하게 표시하고 필수 설명·포함 여부를 저장 전까지 폼에 보존한다", async () => {
  renderEditor(fullAccess, empty);
  fireEvent.change(screen.getByLabelText("홈 이미지 파일"), {
    target: { files: [new File(["fixture"], "새 안내.png", { type: "image/png" })] },
  });
  await screen.findByRole("region", { name: "이미지 1 편집" });
  expect((screen.getByLabelText("공개에 포함") as HTMLInputElement).checked).toBe(false);
  expect((screen.getByLabelText("관리용 이름") as HTMLInputElement).value).toBe("새 안내");
  fireEvent.change(screen.getByLabelText("이미지 설명", { exact: false }), {
    target: { value: "팬을 위한 안내" },
  });
  fireEvent.click(screen.getByLabelText("공개에 포함"));
  expect(
    (screen.getByRole("button", { name: "저장된 초안 공개" }) as HTMLButtonElement).disabled,
  ).toBe(true);
  state.save.mockRejectedValueOnce(new Error("test failure"));
  fireEvent.click(screen.getByRole("button", { name: "초안 저장" }));
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0]![0]).toMatchObject({
    expectedLockVersion: 0,
    items: [{ name: "새 안내", alt: "팬을 위한 안내", isEnabled: true, href: null }],
  });
  expect((screen.getByLabelText("이미지 설명", { exact: false }) as HTMLInputElement).value).toBe(
    "팬을 위한 안내",
  );
  expect(state.publish).not.toHaveBeenCalled();
});
