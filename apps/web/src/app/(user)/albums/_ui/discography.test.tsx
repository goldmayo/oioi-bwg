import "@testing-library/jest-dom/vitest";

import { type ComponentProps, createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

import { Discography } from "./discography";

vi.mock("next/link", () => ({
  default: ({ prefetch: _prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a {...props} />
  ),
}));
vi.mock("next/image", () => ({
  default: ({ priority: _priority, ...props }: ComponentProps<"img"> & { priority?: boolean }) =>
    createElement("img", props),
}));
const albums = [
  {
    name: "4th Mini Album CEREMONY",
    imageSlug: "ceremony",
    imgUrl: "/ceremony.jpg",
    color: "#ab8ac7",
    releaseDate: "2026-01-01",
    songs: [{ title: "CEREMONY", slug: "ceremony", youtubeId: "video" }],
  },
  {
    name: "1st Mini Album MANITO",
    imageSlug: "manito",
    imgUrl: "/manito.jpg",
    color: "#e85a9a",
    releaseDate: "2024-04-01",
    songs: [{ title: "고민중독", slug: "t-b-h", youtubeId: "video" }],
  },
];
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("이전·다음과 이웃 커버·키보드가 같은 선택과 상세 주소를 갱신한다", () => {
  render(
    <NuqsTestingAdapter hasMemory>
      <Discography albums={albums} />
    </NuqsTestingAdapter>,
  );
  const cover = screen.getByRole("link", { name: /^CEREMONY$/ });
  const title = screen.getByRole("heading", { name: "CEREMONY" });
  fireEvent.click(screen.getByRole("button", { name: "다음 앨범" }));
  expect(screen.getByRole("link", { name: "CEREMONY 선택" })).toBe(cover);
  expect(screen.getByRole("heading", { name: "MANITO" })).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
  expect(screen.getByRole("heading", { name: "CEREMONY", hidden: true })).toBe(title);
  expect(title.closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByRole("link", { name: /^MANITO$/ })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "응원법 보기" })).toHaveAttribute(
    "href",
    "/albums/manito",
  );
  fireEvent.keyDown(screen.getByRole("region", { name: "입체 앨범 갤러리" }), { key: "ArrowLeft" });
  expect(screen.getByRole("heading", { name: "CEREMONY" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "MANITO 선택" }));
  expect(screen.getByRole("status")).toHaveTextContent("2 / 2");
});
it("연도와 보기 방식을 URL에 남기고 복원한다", async () => {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter
      hasMemory
      searchParams="?view=list&year=2024&keep=1"
      onUrlUpdate={onUrlUpdate}
    >
      <Discography albums={albums} />
    </NuqsTestingAdapter>,
  );
  expect(screen.queryByRole("region", { name: "입체 앨범 갤러리" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: /MANITO/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "2026" }));
  await waitFor(() =>
    expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("year")).toBe("2026"),
  );
  expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("view")).toBe("list");
  expect(onUrlUpdate.mock.calls.at(-1)?.[0].searchParams.get("keep")).toBe("1");
});
it("없는 연도의 빈 결과에서 전체로 돌아간다", () => {
  render(
    <NuqsTestingAdapter hasMemory searchParams="?year=2020">
      <Discography albums={albums} />
    </NuqsTestingAdapter>,
  );
  expect(screen.getByText("이 연도에 공개된 앨범이 없어요.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "전체" }));
  expect(screen.getByRole("heading", { name: "CEREMONY" })).toBeInTheDocument();
});

it("드래그 도중 포인터 캡처를 잃으면 이동량을 복구하고 앨범 선택을 유지한다", () => {
  vi.stubGlobal(
    "PointerEvent",
    class extends MouseEvent {
      pointerId = 1;
      isPrimary = true;
    },
  );
  HTMLElement.prototype.setPointerCapture = vi.fn();
  render(
    <NuqsTestingAdapter hasMemory>
      <Discography albums={albums} />
    </NuqsTestingAdapter>,
  );
  const stage = screen.getByRole("region", { name: "입체 앨범 갤러리" });
  fireEvent.pointerDown(stage, { clientX: 220, clientY: 100 });
  fireEvent.pointerMove(stage, { clientX: 140, clientY: 100 });
  expect(stage.style.getPropertyValue("--drag")).toBe("-80px");
  fireEvent.lostPointerCapture(stage);
  expect(stage.style.getPropertyValue("--drag")).toBe("0px");
  expect(screen.getByRole("heading", { name: "CEREMONY" })).toBeInTheDocument();
  fireEvent.keyDown(stage, { key: "ArrowRight" });
  expect(screen.getByRole("heading", { name: "MANITO" })).toBeInTheDocument();
});
