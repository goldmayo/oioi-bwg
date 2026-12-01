import "client-only";

import {
  adminHomeCarouselSchema,
  homeCarouselImageSchema,
  type HomeCarouselVersionInput,
  type SaveHomeCarouselDraft,
} from "@oioi-bwg/contracts/home-carousel";

import { http } from "@/shared/api/http-client";
import { parseClientResponse } from "@/shared/api/http-errors";

const path = "/api/admin/home-carousel";
export async function getAdminCarousel(signal?: AbortSignal) {
  return parseClientResponse(adminHomeCarouselSchema, await http.get(path, { signal }));
}
export async function saveCarouselDraft(input: SaveHomeCarouselDraft) {
  return parseClientResponse(
    adminHomeCarouselSchema,
    await http.put(`${path}/draft`, { json: input }),
  );
}
export async function publishCarousel(input: HomeCarouselVersionInput) {
  return parseClientResponse(
    adminHomeCarouselSchema,
    await http.post(`${path}/publish`, { json: input }),
  );
}
export async function unpublishCarousel(input: HomeCarouselVersionInput) {
  return parseClientResponse(
    adminHomeCarouselSchema,
    await http.post(`${path}/unpublish`, { json: input }),
  );
}
export async function uploadCarouselImage(file: File) {
  const body = new FormData();
  body.set("file", file);
  return parseClientResponse(
    homeCarouselImageSchema,
    await http.post(`${path}/images`, { body, timeout: 30_000 }),
  );
}
