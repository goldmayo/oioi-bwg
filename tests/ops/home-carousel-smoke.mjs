import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";

const requireServer = createRequire(new URL("../../packages/server/package.json", import.meta.url));
const sharp = requireServer("sharp");
const { v7: uuidv7 } = requireServer("uuid");
const assetBase = "https://assets.carousel.example.test";

/** 기존 runner의 격리 DB·MFA 세션만 사용한다. R2 쓰기와 CDN 응답은 브라우저에서 대체한다. */
export async function assertHomeCarousel(browser, origins, context, sql, artifacts) {
  assert.match(new URL(process.env.DATABASE_URL).pathname, /^\/oioi_m7_test_[a-z0-9_]+$/);
  const png = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="600"><rect width="1600" height="600" fill="#244252"/><rect x="16" y="16" width="1568" height="568" fill="none" stroke="#e4eeee" stroke-width="8"/><text x="100" y="270" font-size="96" font-family="sans-serif" fill="#ffffff">CAROUSEL TEST IMAGE</text><text x="100" y="390" font-size="54" font-family="sans-serif" fill="#c4d7dd">1600 × 600 · browser fixture</text></svg>',
    ),
  )
    .png()
    .toBuffer();
  await context.route(`${assetBase}/**`, (route) =>
    route.fulfill({ contentType: "image/png", body: png }),
  );
  await context.route("**/api/admin/home-carousel/images", (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        url: `${assetBase}/images/home-carousel/${uuidv7()}.webp`,
        width: 1600,
        height: 600,
      }),
    }),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error("Carousel browser error:", error.message);
  });
  const api = `${origins.console}/api/admin/home-carousel`;
  // APIRequestContext는 브라우저의 upload 대체를 거치지 않아 실제 multipart·decoder 경계를 검사한다.
  const invalidImage = await context.request.post(`${api}/images`, {
    headers: { Origin: origins.console },
    multipart: {
      file: { name: "spoof.png", mimeType: "image/png", buffer: Buffer.from("<svg/>") },
    },
  });
  assert.equal(invalidImage.status(), 400, await invalidImage.text());
  const mutation = async (button, endpoint, status = 200) => {
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/admin/home-carousel/${endpoint}`) && r.request().method() !== "GET",
    );
    await page.getByRole("button", { name: button, exact: true }).click();
    const result = await response;
    assert.equal(result.status(), status, await result.text());
    return result.json();
  };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origins.console}/admin/home-carousel`);
  await page.getByRole("heading", { name: "홈 이미지 관리", exact: true }).waitFor();
  await page.screenshot({
    path: path.join(artifacts, "carousel-console-empty.png"),
    fullPage: true,
  });
  for (const [index, description] of [
    "브라우저 검증용 첫째 이미지 안내",
    "브라우저 검증용 둘째 이미지 안내",
  ].entries()) {
    await page.getByLabel("홈 이미지 파일", { exact: true }).setInputFiles({
      name: `검증용 이미지 ${index + 1}.png`,
      mimeType: "image/png",
      buffer: png,
    });
    const section = page.getByRole("region", { name: `이미지 ${index + 1} 편집`, exact: true });
    await section.getByLabel("이미지 설명", { exact: false }).fill(description);
    await section.getByLabel("공개에 포함", { exact: true }).check();
    if (index === 0) await section.getByLabel("이동 링크", { exact: false }).fill("/more/notice");
  }
  assert.equal(
    await page.getByRole("button", { name: "저장된 초안 공개", exact: true }).isDisabled(),
    true,
  );
  await mutation("초안 저장", "draft");
  const publicContext = await browser.newContext({ hasTouch: true, reducedMotion: "reduce" });
  await publicContext.route(`${assetBase}/**`, (route) =>
    route.fulfill({ contentType: "image/png", body: png }),
  );
  const web = await publicContext.newPage();
  await web.goto(origins.web);
  assert.equal(await web.getByRole("region", { name: "홈 소식", exact: true }).count(), 0);
  await mutation("저장된 초안 공개", "publish");
  await web.reload();
  const carousel = web.getByRole("region", { name: "홈 소식", exact: true });
  await carousel.getByRole("img", { name: "브라우저 검증용 첫째 이미지 안내" }).waitFor();
  assert.equal(await carousel.getByRole("link").getAttribute("href"), "/more/notice");
  await carousel.getByRole("button", { name: "다음 이미지" }).focus();
  await web.keyboard.press("Enter");
  await carousel.getByRole("img", { name: "브라우저 검증용 둘째 이미지 안내" }).waitFor();
  await web.screenshot({ path: path.join(artifacts, "carousel-web-desktop.png"), fullPage: true });
  await web.setViewportSize({ width: 390, height: 844 });
  const picture = carousel.getByRole("group", { name: "2 / 2", exact: true });
  await picture.evaluate((element) =>
    element.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  const box = await picture.boundingBox();
  assert.ok(
    Math.abs(box.height - (box.width * 3) / 8) < 2,
    "slide stays inside its reserved aspect ratio",
  );
  const touch = await publicContext.newCDPSession(web);
  const y = box.y + box.height / 2;
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + box.width * 0.8, y }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: box.x + box.width * 0.2, y }],
  });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();
  await carousel.getByRole("img", { name: "브라우저 검증용 첫째 이미지 안내" }).waitFor();
  assert.equal(await web.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await web.screenshot({ path: path.join(artifacts, "carousel-web-mobile.png"), fullPage: true });

  // 순서·초안 입력은 공개본과 분리되며 네트워크 실패 뒤에도 보존한다.
  await page.getByRole("button", { name: "이미지 2 위로", exact: true }).click();
  await page
    .getByRole("region", { name: "이미지 1 편집", exact: true })
    .getByLabel("관리용 이름", { exact: true })
    .fill("저장 실패 뒤에도 보존할 이름");
  await context.route(
    "**/api/admin/home-carousel/draft",
    (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ code: "INTERNAL_SERVER_ERROR", message: "검증용 저장 실패" }),
      }),
    { times: 1 },
  );
  await mutation("초안 저장", "draft", 500);
  assert.equal(
    await page
      .getByRole("region", { name: "이미지 1 편집", exact: true })
      .getByLabel("관리용 이름", { exact: true })
      .inputValue(),
    "저장 실패 뒤에도 보존할 이름",
  );
  await mutation("초안 저장", "draft");
  await page.getByText(/초안을 저장했습니다/).waitFor();
  await web.reload();
  await carousel.getByRole("img", { name: "브라우저 검증용 첫째 이미지 안내" }).waitFor();
  await mutation("저장된 초안 공개", "publish");
  await page.getByText(/저장된 초안을 공개했습니다/).waitFor();
  await web.reload();
  await carousel.getByRole("img", { name: "브라우저 검증용 둘째 이미지 안내" }).waitFor();
  await page.screenshot({
    path: path.join(artifacts, "carousel-console-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "모바일", exact: true }).click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({
    path: path.join(artifacts, "carousel-console-mobile.png"),
    fullPage: true,
  });
  await page.evaluate(() => localStorage.setItem("theme", "light"));
  await page.reload();
  await page.getByRole("heading", { name: "홈 이미지 관리", exact: true }).waitFor();
  await page.screenshot({
    path: path.join(artifacts, "carousel-console-light.png"),
    fullPage: true,
  });

  // 다른 탭의 저장과 충돌해도 입력을 자동 재시도하거나 버리지 않는다.
  const latest = await (await context.request.get(api)).json();
  const field = page
    .getByRole("region", { name: "이미지 1 편집", exact: true })
    .getByLabel("관리용 이름", { exact: true });
  await field.fill("충돌 뒤 보존된 입력");
  const external = await context.request.put(`${api}/draft`, {
    headers: { Origin: origins.console },
    data: {
      expectedLockVersion: latest.lockVersion,
      items: latest.draftSlides.map((item) => ({ ...item, name: "다른 관리자의 저장" })),
    },
  });
  assert.equal(external.status(), 200, await external.text());
  const delayed = Promise.withResolvers();
  let failures = 0;
  await page.route(api, async (route) => {
    await delayed.promise;
    failures++;
    await route.fulfill({
      status: 503,
      json: { code: "INTERNAL_SERVER_ERROR", message: "검증용 조회 실패" },
    });
  });
  await mutation("초안 저장", "draft", 409);
  await page.getByText(/최신 초안을 조회하고 있습니다/).waitFor();
  assert.equal(await field.inputValue(), "충돌 뒤 보존된 입력");
  await field.fill("조회 중 추가 입력");
  delayed.resolve();
  await page.getByText(/최신 초안을 조회하지 못했습니다/).waitFor();
  assert.ok(failures >= 2);
  assert.equal(await field.inputValue(), "조회 중 추가 입력");
  await page.setViewportSize({ width: 390, height: 960 });
  await page
    .getByRole("heading", { name: "홈 이미지 관리", exact: true })
    .evaluate((heading) => heading.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.screenshot({ path: path.join(artifacts, "carousel-conflict-retry.png") });
  const review = page.getByRole("button", { name: "최신 초안 확인", exact: true });
  assert.equal(await review.count(), 0);
  await page.unroute(api);
  await page.getByRole("button", { name: "최신 초안 다시 조회" }).click();
  await review.click();
  const dialog = page.getByRole("dialog", { name: "최신 초안으로 바꿀까요?" });
  await dialog.getByText(/저장하지 않은 변경 사항은 사라집니다/).waitFor();
  await dialog.getByText(/달라지는 항목 · 관리용 이름/).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({
    path: path.join(artifacts, "carousel-conflict-mobile.png"),
    animations: "disabled",
  });
  const stay = await dialog.getByRole("button", { name: "계속 편집" }).boundingBox();
  assert.ok(stay);
  const mobile = await context.newCDPSession(page);
  await mobile.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: stay.x + stay.width / 2, y: stay.y + stay.height / 2 }],
  });
  await mobile.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await mobile.detach();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(await field.inputValue(), "조회 중 추가 입력");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "다크 모드로 전환" }).click();
  await page.locator("html.dark").waitFor();
  await review.press("Enter");
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await review.evaluate((element) => element === document.activeElement));
  assert.equal(await field.inputValue(), "조회 중 추가 입력");
  await page.keyboard.press("Enter");
  await dialog.waitFor();
  await page.screenshot({
    path: path.join(artifacts, "carousel-conflict-desktop.png"),
    animations: "disabled",
  });
  await dialog.getByRole("button", { name: "최신 초안으로 교체" }).press("Enter");
  await page.getByText("최신 초안으로 교체했습니다.").waitFor();
  await page.waitForFunction(() =>
    [...document.querySelectorAll("input")].some((input) => input.value === "다른 관리자의 저장"),
  );
  await mutation("전체 숨김", "unpublish");
  await page.getByText(/홈 이미지를 모두 숨겼습니다/).waitFor();
  await web.reload();
  assert.equal(await web.getByRole("region", { name: "홈 소식", exact: true }).count(), 0);
  const hidden = await (await context.request.get(api)).json();
  assert.equal(hidden.draftSlides.length, 2);
  // 한 개 공개 시 조작기를 숨긴다.
  const single = await context.request.put(`${api}/draft`, {
    headers: { Origin: origins.console },
    data: {
      expectedLockVersion: hidden.lockVersion,
      items: hidden.draftSlides.map((item, index) => ({ ...item, isEnabled: index === 0 })),
    },
  });
  const singleDto = await single.json();
  assert.equal(
    (
      await context.request.post(`${api}/publish`, {
        headers: { Origin: origins.console },
        data: { expectedLockVersion: singleDto.lockVersion },
      })
    ).status(),
    200,
  );
  await web.reload();
  await carousel.getByRole("img").waitFor();
  assert.equal(await carousel.getByRole("button").count(), 0);
  const [stored] = await sql`select draft_slides, published_slides from home_carousel`;
  assert.equal(stored.draft_slides.length, 2);
  assert.equal(stored.published_slides.length, 1);
  assert.equal("name" in stored.published_slides[0], false);
  // 잘못된 DB 공개본도 정상 빈 결과로 숨기지 않고 해당 영역에서 격리한다.
  await sql`update home_carousel set published_slides='[{}]'::jsonb`;
  await web.reload();
  await web.getByRole("alert").filter({ hasText: "홈 이미지를 불러오지 못했어요." }).waitFor();
  assert.equal(await web.getByRole("heading", { level: 1 }).count(), 1);
  assert.deepEqual(errors, []);
  await sql`delete from home_carousel`;
  await page.close();
  await publicContext.close();
  console.log(
    "Home carousel smoke passed: upload adapter, draft/save failures, public snapshot, reorder, keyboard/swipe, 0/1/2 images, stale edit recovery, hide and 390/1440px layouts (R2/CDN mocked)",
  );
}
