import { getPublicHomeCarousel } from "@oioi-bwg/server/services/home-carousel-service";
import { ImageCarousel } from "@oioi-bwg/ui/image-carousel";

import { reportServerError } from "@/server/observability/server-error-reporter";

/** 앨범 조회와 독립적으로 실패를 격리하며 공개 snapshot만 client에 전달한다. */
export async function HomeCarousel() {
  let items;
  try {
    ({ items } = await getPublicHomeCarousel());
  } catch (error) {
    reportServerError(error, {
      event: "server.unhandled_error",
      source: "home-carousel-rsc",
      route: "/",
    });
    return (
      <p role="alert" className="text-muted-foreground mb-8 text-center text-sm">
        홈 이미지를 불러오지 못했어요.{" "}
        {/* oxlint-disable-next-line nextjs-js/no-html-link-for-pages -- 오류 복구는 새 서버 요청으로 공개본을 다시 조회한다. */}
        <a href="/" className="underline underline-offset-4">
          다시 불러오기
        </a>
      </p>
    );
  }
  if (!items.length) return null;
  return (
    <div className="mx-auto mb-10 max-w-5xl">
      <ImageCarousel
        items={items}
        label="홈 소식"
        eager
        sizes="(min-width: 1280px) 1022px, (min-width: 1024px) 990px, (min-width: 768px) 734px, (min-width: 640px) 606px, calc(100vw - 34px)"
      />
    </div>
  );
}
