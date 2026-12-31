import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AdminAlbumSummary } from "@/entities/album";

import { ApiError } from "@/shared/api/http-errors";

import { AlbumForm } from "./AlbumForm";

vi.mock("@/shared/ui/switch", () => ({
  Switch: ({ checked }: { checked?: boolean }) => (
    <button type="button" role="switch" aria-checked={checked} />
  ),
}));
const album: AdminAlbumSummary = {
  id: "019a0170-0000-7000-8000-000000000001",
  name: "Original album",
  slug: "original-album",
  imgUrl: "https://assets.example.com/album.webp",
  color: "#000000",
  releaseDate: null,
  isVisible: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};
afterEach(cleanup);

describe("AlbumForm edit session", () => {
  it("reopens with the saved DTO and submits its current name", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const props = { onCancel: vi.fn(), onSaved: vi.fn(), onUploadImage: vi.fn(), onSubmit };
    const { rerender } = render(<AlbumForm {...props} album={album} />);
    fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "Saved album" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    const updated = { ...album, name: "Saved album" };
    rerender(<></>);
    rerender(<AlbumForm {...props} album={updated} />);
    expect((screen.getByLabelText("앨범 이름") as HTMLInputElement).value).toBe(updated.name);
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ name: updated.name })),
    );
  });

  it("preserves a dirty name across background DTO refresh", () => {
    const props = {
      onCancel: vi.fn(),
      onSaved: vi.fn(),
      onUploadImage: vi.fn(),
      onSubmit: vi.fn(),
    };
    const { rerender } = render(<AlbumForm {...props} album={album} />);
    fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "Unsaved album" } });
    rerender(<AlbumForm {...props} album={{ ...album, name: "Background album" }} />);
    expect((screen.getByLabelText("앨범 이름") as HTMLInputElement).value).toBe("Unsaved album");
  });

  it("discards a cancelled draft on the next explicit open", () => {
    const props = {
      onCancel: vi.fn(),
      onSaved: vi.fn(),
      onUploadImage: vi.fn(),
      onSubmit: vi.fn(),
    };
    const { rerender } = render(<AlbumForm {...props} album={album} />);
    fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "Cancelled album" } });
    rerender(<></>);
    rerender(<AlbumForm {...props} album={album} />);
    expect((screen.getByLabelText("앨범 이름") as HTMLInputElement).value).toBe(album.name);
  });
});

it("preserves the open draft and blocks submission until authorization returns", async () => {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  const props = { onCancel: vi.fn(), onSaved: vi.fn(), onUploadImage: vi.fn(), onSubmit };
  const { rerender } = render(<AlbumForm {...props} album={album} />);
  fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "Unsaved album" } });
  rerender(
    <AlbumForm
      {...props}
      album={album}
      canSubmit={false}
      submissionNotice={<p role="alert">다시 로그인</p>}
    />,
  );
  expect(screen.getByRole("alert").textContent).toBe("다시 로그인");
  expect((screen.getByLabelText("앨범 이름") as HTMLInputElement).value).toBe("Unsaved album");
  expect((screen.getByRole("button", { name: "저장" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(screen.getByRole("button", { name: "저장" }).closest("form")!);
  await waitFor(() =>
    expect((screen.getByLabelText("앨범 이름") as HTMLInputElement).value).toBe("Unsaved album"),
  );
  expect(onSubmit).not.toHaveBeenCalled();
  rerender(<AlbumForm {...props} album={album} canSubmit />);
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  await waitFor(() =>
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Unsaved album" })),
  );
});

it("취소·앱 내 이탈 확인에서 계속 편집하면 초안을 보존한다", async () => {
  const onCancel = vi.fn();
  render(
    <AlbumForm
      album={album}
      onUploadImage={vi.fn()}
      onSubmit={vi.fn()}
      onSaved={vi.fn()}
      onCancel={onCancel}
    />,
  );
  fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "미저장 앨범" } });
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
  expect(onCancel).not.toHaveBeenCalled();
  expect((screen.getByLabelText("앨범 이름") as HTMLInputElement).value).toBe("미저장 앨범");
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  fireEvent.click(screen.getByRole("button", { name: "저장하지 않고 나가기" }));
  expect(onCancel).toHaveBeenCalledOnce();
});
it("저장 중 중복 제출을 방어하고 실패 후 초안을 유지한다", async () => {
  let reject!: (error: Error) => void;
  const onSubmit = vi.fn(
    () =>
      new Promise<void>((_, fail) => {
        reject = fail;
      }),
  );
  render(
    <AlbumForm
      album={album}
      onUploadImage={vi.fn()}
      onSubmit={onSubmit}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "미저장 앨범" } });
  const form = screen.getByRole("button", { name: "저장" }).closest("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
  expect((screen.getByRole("button", { name: "취소" }) as HTMLButtonElement).disabled).toBe(true);
  reject(new Error("응답 유실"));
  await screen.findByText("앨범 저장 결과를 확인할 수 없습니다.");
  expect(document.activeElement).toBe(screen.getByRole("alert"));
  expect(screen.getByRole("link", { name: "새 탭에서 앨범 확인" })).toHaveProperty(
    "pathname",
    `/admin/albums/${album.id}/edit`,
  );
  expect(screen.getByRole("button", { name: "저장" })).toHaveProperty("disabled", true);
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(onSubmit).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "미반영 확인 후 계속 편집" }));
  expect(screen.getByRole("button", { name: "저장" })).toHaveProperty("disabled", false);
  expect(onSubmit).toHaveBeenCalledOnce();
  expect((screen.getByLabelText("앨범 이름") as HTMLInputElement).value).toBe("미저장 앨범");
});
it("업로드 결과 불명 시 기존 URL을 유지하고 확인 전에는 재업로드와 저장을 막는다", async () => {
  const upload = vi
    .fn()
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({ success: true, url: "https://assets.example.com/new.webp" });
  const { container } = render(
    <AlbumForm
      album={album}
      onUploadImage={upload}
      onSubmit={vi.fn()}
      onSaved={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  const input = container.querySelector('input[type="file"]')!;
  const file = new File(["fixture"], "album.webp", { type: "image/webp" });
  fireEvent.change(input, { target: { files: [file] } });
  await screen.findByText("업로드 결과를 확인할 수 없습니다.");
  expect(document.activeElement).toBe(screen.getByRole("alert"));
  expect(screen.getByLabelText("이미지 URL")).toHaveProperty("value", album.imgUrl);
  expect(screen.getByRole("button", { name: "저장" })).toHaveProperty("disabled", true);
  fireEvent.change(input, { target: { files: [file] } });
  expect(upload).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "기존 URL 유지" }));
  expect(
    (screen.getByRole("button", { name: "앨범 이미지 업로드" }) as HTMLButtonElement).disabled,
  ).toBe(false);
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() =>
    expect((screen.getByLabelText("이미지 URL") as HTMLInputElement).value).toBe(
      "https://assets.example.com/new.webp",
    ),
  );
});

it("업로드 확인 뒤 저장 거절 시 같은 URL로 저장만 다시 실행한다", async () => {
  const url = "https://assets.example.com/new.webp";
  const onUploadImage = vi.fn().mockResolvedValue({ success: true, url });
  const onSubmit = vi
    .fn()
    .mockRejectedValueOnce(
      new ApiError(409, { code: "ALBUM_SLUG_ALREADY_EXISTS", message: "중복된 Slug입니다." }),
    )
    .mockResolvedValueOnce(undefined);
  const onSaved = vi.fn();
  const { container } = render(
    <AlbumForm
      album={album}
      onUploadImage={onUploadImage}
      onSubmit={onSubmit}
      onSaved={onSaved}
      onCancel={vi.fn()}
    />,
  );
  const file = new File(["fixture"], "album.webp", { type: "image/webp" });
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await screen.findByText(/이미지 업로드를 완료했습니다/);
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  await screen.findByText("중복된 Slug입니다.");
  expect(document.activeElement).toBe(screen.getByLabelText("Slug"));
  expect(screen.getByLabelText("이미지 URL")).toHaveProperty("value", url);
  expect(onSaved).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Slug"), { target: { value: "new-album" } });
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(onSubmit).toHaveBeenLastCalledWith(
    expect.objectContaining({ imgUrl: url, slug: "new-album" }),
  );
  expect(onUploadImage).toHaveBeenCalledOnce();
});

it("저장 후 갱신만 실패하면 재제출 없이 목록 복귀만 제공한다", async () => {
  const onSaved = vi.fn();
  const onSubmit = vi.fn().mockResolvedValue("refresh-failed");
  render(
    <AlbumForm
      album={album}
      onUploadImage={vi.fn()}
      onSubmit={onSubmit}
      onSaved={onSaved}
      onCancel={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText("앨범 이름"), { target: { value: "저장한 앨범" } });
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  await screen.findByText("앨범을 저장했지만 관련 목록을 갱신하지 못했습니다.");
  expect(document.activeElement).toBe(screen.getByRole("alert"));
  expect(screen.queryByText("저장 안 됨")).toBeNull();
  expect(screen.queryByRole("button", { name: "저장" })).toBeNull();
  expect(screen.getByLabelText("앨범 이름").matches(":disabled")).toBe(true);
  expect(onSaved).not.toHaveBeenCalled();
  const back = screen.getByRole("button", { name: "앨범 목록으로" });
  await act(async () => {
    fireEvent.submit(back.closest("form")!);
  });
  expect(onSaved).not.toHaveBeenCalled();
  fireEvent.click(back);
  expect(onSaved).toHaveBeenCalledOnce();
  expect(onSubmit).toHaveBeenCalledOnce();
});
