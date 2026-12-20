import { useQueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ConsoleSessionBoundary } from "./ConsoleSessionBoundary";

afterEach(cleanup);

const first = "019a0170-0000-7000-8000-000000000001";
const second = "019a0170-0000-7000-8000-000000000002";
const rules = [{ action: ["read", "update"], subject: "HomeCarousel" }];

function Editor() {
  const client = useQueryClient();
  const key = ["private"];
  return (
    <input
      aria-label="초안"
      defaultValue={client.getQueryData<string>(key) ?? ""}
      onChange={(e) => client.setQueryData(key, e.target.value)}
    />
  );
}
function view(accountId: string, grants = rules) {
  return (
    <ConsoleSessionBoundary linked initial={{ accountId, rules: grants }}>
      <Editor />
    </ConsoleSessionBoundary>
  );
}

it("동일한 화면을 갱신할 때만 로컬 입력을 보존하고 계정 또는 권한이 바뀌면 캐시도 교체한다", () => {
  const { rerender } = render(view(first));
  const input = () => screen.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(input(), { target: { value: "첫 계정" } });
  rerender(view(first));
  expect(input().value).toBe("첫 계정");
  rerender(view(second));
  expect(input().value).toBe("");
  fireEvent.change(input(), { target: { value: "두 번째 계정" } });
  rerender(view(second, [{ action: ["read"], subject: "HomeCarousel" }]));
  expect(input().value).toBe("");
});
