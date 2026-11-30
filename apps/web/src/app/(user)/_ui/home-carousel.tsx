import { getPublicHomeCarousel } from "@oioi-bwg/server/services/home-carousel-service";

import { reportServerError } from "@/server/observability/server-error-reporter";

import { HomeConcertCarousel } from "./home-concert-carousel";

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
      <div className="home-hero home-hero-empty">
        <h1 className="home-slogan">
          응원은 자유롭게
          <br />
          같이 하면 더 즐겁게
        </h1>
        <p role="alert" className="home-carousel-status">
          홈 이미지를 불러오지 못했어요.{" "}
          {/* oxlint-disable-next-line nextjs-js/no-html-link-for-pages -- 오류 복구는 새 서버 요청으로 공개본을 다시 조회한다. */}
          <a href="/" className="underline underline-offset-4">
            다시 불러오기
          </a>
        </p>
      </div>
    );
  }
  if (!items.length)
    return (
      <div className="home-hero home-hero-empty">
        <h1 className="home-slogan">
          응원은 자유롭게
          <br />
          같이 하면 더 즐겁게
        </h1>
      </div>
    );
  return <HomeConcertCarousel items={items} />;
}
