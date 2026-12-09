"use client";

import { useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";

import { MoreBackButton, MoreHeader } from "../_ui/more-common";

/**
 * [RENEWAL] 오류 제보 페이지 (디자인 토큰 정화)
 * Iframe 로딩 상태 제어를 위해 "use client" 유지
 */
export default function ReportPage() {
  const [isLoading, setIsLoading] = useState(true);

  // 실제 구글 폼 주소
  const GOOGLE_FORM_URL =
    "https://docs.google.com/forms/d/e/1FAIpQLSdu_sIk6G7OQOKV_NwkmCbtVCfSqupewtf7qi_kRGFTmIB-gw/viewform?usp=dialog";

  return (
    <div className="mx-auto min-h-[75vh] w-full max-w-[1168px] px-5 py-6 md:px-9 md:py-9">
      <MoreBackButton />

      <MoreHeader title="오류 제보" subTitle="Feedback" className="mt-7" />

      {/* 구글 폼 임베드 영역 */}
      <div className="border-border bg-card relative min-h-[600px] w-full overflow-hidden rounded-xl border">
        {/* 로딩 상태 표시 */}
        {isLoading && (
          <div className="bg-background/80 absolute inset-0 z-10 flex flex-col items-center justify-center gap-4">
            <RefreshCw
              className="text-muted-foreground/30 animate-spin motion-reduce:animate-none"
              size={32}
            />
            <span className="text-muted-foreground text-sm">제보 양식을 불러오고 있어요.</span>
          </div>
        )}

        {/* Iframe 컨텐츠 */}
        <iframe
          src={GOOGLE_FORM_URL}
          className="h-[800px] w-full border-none lg:h-[900px]"
          title="오류 제보 양식"
          onLoad={() => setIsLoading(false)}
        />

        {/* 폼 하단 보조 텍스트 (모바일용) */}
        <div className="mt-4 flex items-center justify-center gap-4 pb-12">
          <a
            href={GOOGLE_FORM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground text-muted-foreground focus-visible:outline-ring flex items-center gap-2 text-xs font-bold transition-[color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 active:opacity-75 motion-reduce:transition-none"
          >
            새 창에서 열기
            <ExternalLink size={14} />
          </a>
        </div>
      </div>
    </div>
  );
}
