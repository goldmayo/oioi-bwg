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
it("업로드 직후 새 행을 안전하게 표시하고 필수 설명·포함 여부를 저장 전까지 폼에 보존한다", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(["home-carousel", "admin"], empty);
  render(
    <QueryClientProvider client={client}>
      <HomeCarouselEditor />
    </QueryClientProvider>,
  );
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
