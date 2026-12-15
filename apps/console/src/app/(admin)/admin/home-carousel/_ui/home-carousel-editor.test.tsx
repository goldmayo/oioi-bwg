import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HomeCarouselEditor } from "./home-carousel-editor";

const state = vi.hoisted(() => ({
  upload: vi.fn(),
  save: vi.fn(),
  publish: vi.fn(),
  hide: vi.fn(),
}));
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
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  state.upload.mockResolvedValue({
    url: "https://assets.example.test/banner.webp",
    width: 1600,
    height: 600,
  });
});
const fullAccess = { canUpdate: true, canUpload: true, canPublish: true, canUnpublish: true };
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

it("조회 권한으로는 업로드·편집·공개를 제공하지 않고 미리보기를 유지한다", () => {
  renderEditor(
    { canUpdate: false, canUpload: true, canPublish: false, canUnpublish: false },
    existing,
  );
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

it("초안 편집자는 이미지 업로드·공개 권한이 없어도 기존 내용을 저장할 수 있다", async () => {
  renderEditor(
    { canUpdate: true, canUpload: false, canPublish: false, canUnpublish: false },
    existing,
  );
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
