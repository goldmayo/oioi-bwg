import { buildSuperAdminAbility } from "../auth/console-ability";
import { adminAlbumListSchema } from "@oioi-bwg/contracts/album";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "../errors/app-error";
import { createEntityId } from "../db/entity-id";
import { AlbumSlugConflictError, CheerGuideReferenceError } from "../repositories/repository-error";

const findAllAlbums = vi.hoisted(() => vi.fn());
const removeAlbum = vi.hoisted(() => vi.fn());
const insertAlbum = vi.hoisted(() => vi.fn());
const updateAlbum = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("../auth/request-context", () => ({
  requireUser: (ctx: { user: unknown }) => {
    if (!ctx.user) throw new AppError("UNAUTHENTICATED");
  },
}));
vi.mock("../db", () => ({
  getDatabase: () => ({ transaction: (work: (tx: object) => unknown) => work({}) }),
}));
vi.mock("../repositories/song-repository", () => ({
  lockSongDeletionImpact: vi.fn(async () => ({ songCount: 0 })),
}));
vi.mock("../repositories/album-repository", () => ({
  findAlbumBySlug: vi.fn(),
  findAllAlbums,
  findVisibleAlbumsWithSongs: vi.fn(),
  insertAlbum,
  lockAlbumForMutation: vi.fn(async () => input),
  removeAlbum,
  updateAlbum,
}));

import { createAlbum, deleteAlbum, editAlbum, listAdminAlbums } from "./album-service";

const context = {
  organizationId: createEntityId(),
  user: { id: "019a0170-0000-7000-8000-000000000001" },
  ability: buildSuperAdminAbility(),
};
const input = {
  color: "#000000",
  imgUrl: "https://assets.oioibawige.com/images/albums/test.webp",
  isVisible: true,
  name: "Test Album",
  releaseDate: null,
  slug: "test-album",
};

describe("album-service admin list DTO", () => {
  beforeEach(() => vi.clearAllMocks());

  it("maps the full admin result to the domain list contract", async () => {
    const album = {
      ...input,
      createdAt: "2026-01-01T00:00:00.000Z",
      id: "019a0170-0000-7000-8000-000000000001",
    };
    findAllAlbums.mockResolvedValue([album]);

    const result = await listAdminAlbums(context);

    expect(adminAlbumListSchema.parse(result)).toEqual({
      items: [album],
      nextCursor: null,
    });
  });
});

describe("album-service unique conflicts", () => {
  beforeEach(() => vi.clearAllMocks());

  it("maps create and edit repository slug conflicts to the album AppError", async () => {
    insertAlbum.mockRejectedValueOnce(new AlbumSlugConflictError());
    updateAlbum.mockRejectedValueOnce(new AlbumSlugConflictError());

    await expect(createAlbum(context, input)).rejects.toMatchObject({
      code: "ALBUM_SLUG_ALREADY_EXISTS",
    });
    await expect(
      editAlbum(context, "019a0170-0000-7000-8000-000000000001", input),
    ).rejects.toMatchObject({
      code: "ALBUM_SLUG_ALREADY_EXISTS",
    });
  });

  it("preserves an unrelated repository failure as an unexpected error", async () => {
    const error = new Error("unexpected repository failure");
    insertAlbum.mockRejectedValueOnce(error);

    const caught = await createAlbum(context, input).catch((cause: unknown) => cause);

    expect(caught).toBe(error);
  });
});

it("Domain §8.0 maps referenced album deletion and preserves unexpected failures", async () => {
  removeAlbum.mockRejectedValueOnce(new CheerGuideReferenceError());
  await expect(deleteAlbum(context, "019a0170-0000-7000-8000-000000000001")).rejects.toMatchObject({
    code: "CONTENT_HAS_CHEER_GUIDE",
  });
  const error = new Error("unexpected persistence failure");
  removeAlbum.mockRejectedValueOnce(error);
  await expect(deleteAlbum(context, "019a0170-0000-7000-8000-000000000001")).rejects.toBe(error);
  removeAlbum.mockResolvedValueOnce([]);
  await expect(deleteAlbum(context, "019a0170-0000-7000-8000-000000000001")).rejects.toMatchObject({
    code: "ALBUM_NOT_FOUND",
  });
});
