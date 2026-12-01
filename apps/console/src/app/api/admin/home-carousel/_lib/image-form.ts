export class ImageFormError extends Error {
  constructor(readonly status: number) {
    super("AVIF, JPEG, PNG, WebP 이미지 한 개를 5MB 이하로 선택해 주세요.");
  }
}

/** multipart framing까지 포함해 실제 byte 수와 읽기 시간을 제한한다. */
export async function readCarouselImage(request: Request): Promise<File> {
  const maximum = 6 * 1024 * 1024;
  const contentType = request.headers.get("content-type");
  if (!contentType?.toLowerCase().startsWith("multipart/form-data;")) throw new ImageFormError(415);
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maximum))
    throw new ImageFormError(413);
  const reader = request.body?.getReader();
  if (!reader) throw new ImageFormError(400);
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ImageFormError(408)), 10_000);
  });
  try {
    const bytes = new Uint8Array(maximum);
    let length = 0;
    while (true) {
      const chunk = await Promise.race([reader.read(), deadline]);
      if (chunk.done) break;
      if (length + chunk.value.byteLength > maximum) throw new ImageFormError(413);
      bytes.set(chunk.value, length);
      length += chunk.value.byteLength;
    }
    const form = await new Request("http://localhost", {
      method: "POST",
      headers: { "content-type": contentType },
      body: bytes.slice(0, length),
    }).formData();
    const entries = [...form.entries()];
    const file = form.get("file");
    if (entries.length !== 1 || !(file instanceof File) || !file.size)
      throw new ImageFormError(400);
    if (file.size > 5 * 1024 * 1024) throw new ImageFormError(413);
    return file;
  } catch (error) {
    throw error instanceof ImageFormError ? error : new ImageFormError(400);
  } finally {
    clearTimeout(timer!);
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
