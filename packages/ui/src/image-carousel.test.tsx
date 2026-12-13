import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { ImageCarousel } from "./image-carousel";

afterEach(cleanup);
const items = [1, 2].map((i) => ({
  id: String(i),
  image: { url: `https://assets.example.test/${i}.webp`, width: 1600, height: 600 },
  alt: `안내 ${i}`,
  href: i === 1 ? "/albums/example" : "https://example.test",
}));
it("0개는 영역을 만들지 않고 1개는 조작 버튼 없이 전체 이미지를 보여준다", () => {
  const { container, rerender } = render(<ImageCarousel items={[]} label="소식" />);
  expect(container.childElementCount).toBe(0);
  rerender(<ImageCarousel items={items.slice(0, 1)} label="소식" />);
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.getByRole("img").getAttribute("alt")).toBe("안내 1");
  expect(screen.getByRole("link").getAttribute("href")).toBe("/albums/example");
});
it("키보드로 다음·이전 이미지를 순환하고 순서 변경 후에도 현재 항목을 유지한다", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<ImageCarousel items={items} label="소식" />);
  screen.getByRole("button", { name: "다음 이미지" }).focus();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("img").getAttribute("alt")).toBe("안내 2");
  expect(screen.getByText("2 / 2")).toBeTruthy();
  rerender(<ImageCarousel items={[...items].reverse()} label="소식" />);
  expect(screen.getByRole("img").getAttribute("alt")).toBe("안내 2");
  await user.click(screen.getByRole("button", { name: "이전 이미지" }));
  expect(screen.getByRole("img").getAttribute("alt")).toBe("안내 1");
});
it("깨진 이미지의 설명과 탐색을 유지하며 미리보기의 링크 이동은 막는다", () => {
  render(<ImageCarousel items={items} label="미리보기" preview />);
  expect(screen.queryByRole("link")).toBeNull();
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByRole("img", { name: "안내 1" }).textContent).toContain("불러오지 못했어요");
  fireEvent.click(screen.getByRole("button", { name: "다음 이미지" }));
  expect(screen.getByRole("img").getAttribute("alt")).toBe("안내 2");
});

it("기존 이미지의 src를 유지하고 파생본에만 srcset과 화면의 sizes를 적용한다", () => {
  const { rerender } = render(<ImageCarousel items={items} label="소식" eager sizes="500px" />);
  const image = screen.getByRole("img");
  expect(image.getAttribute("srcset")).toBeNull();
  expect(image.getAttribute("sizes")).toBeNull();
  const variants = [
    { ...items[0].image, url: "https://assets.example.test/1-w480.webp", width: 480, height: 180 },
    items[0].image,
  ];
  rerender(
    <ImageCarousel
      items={[{ ...items[0], image: { ...items[0].image, variants } }, items[1]]}
      label="소식"
      eager
      sizes="500px"
    />,
  );
  expect(image.getAttribute("srcset")).toBe(`${variants[0].url} 480w, ${variants[1].url} 1600w`);
  expect(image.getAttribute("sizes")).toBe("500px");
  expect(image.getAttribute("fetchpriority")).toBe("high");
  expect(screen.getAllByRole("img")).toHaveLength(1);
  fireEvent.error(image);
  expect(image.getAttribute("srcset")).toBeNull();
  expect(image.getAttribute("src")).toBe(items[0].image.url);
  fireEvent.error(image);
  expect(screen.getByRole("img").textContent).toContain("불러오지 못했어요");
  fireEvent.click(screen.getByRole("button", { name: "다음 이미지" }));
  expect(screen.getByRole("img").getAttribute("fetchpriority")).toBe("auto");
  expect(screen.getByRole("img").getAttribute("loading")).toBe("lazy");
});
