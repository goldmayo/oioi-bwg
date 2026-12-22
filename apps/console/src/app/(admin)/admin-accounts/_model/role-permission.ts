import { ACTION, PERMISSION_MATRIX, SUBJECT } from "@oioi-bwg/contracts/authorization";

import type { AdminOverview } from "@/entities/console-admin";

export type Permission = AdminOverview["roles"][number]["permission"];
const carousel = PERMISSION_MATRIX[SUBJECT.HOME_CAROUSEL];
const waveform = PERMISSION_MATRIX[SUBJECT.WAVEFORM_SOURCE];
type CarouselAction = (typeof carousel.delegatable)[number];
const required: readonly CarouselAction[] = carousel.required;
const labels = {
  [SUBJECT.HOME_CAROUSEL]: {
    [ACTION.READ]: "홈 캐러셀 조회",
    [ACTION.UPDATE]: "초안 저장",
    [ACTION.UPLOAD]: "이미지 업로드",
  } satisfies Record<CarouselAction, string>,
  [SUBJECT.WAVEFORM_SOURCE]: "파형 조회·등록",
} satisfies Record<keyof Permission, string | Record<string, string>>;
export const operatorLabel = labels.WaveformSource;
export const carouselOptions = carousel.delegatable.map((action) => ({
  action,
  label: labels.HomeCarousel[action],
  required: required.includes(action),
}));

export function describePermission(permission: Permission) {
  return [
    ...(permission.HomeCarousel ?? []).map((action) => labels.HomeCarousel[action]),
    ...(permission.WaveformSource ? [operatorLabel] : []),
  ].join(" · ");
}

export function initialPermission(): Permission {
  return { HomeCarousel: [...required] };
}

export function toggleCarousel(permission: Permission, action: CarouselAction): Permission {
  const { HomeCarousel, ...other } = permission;
  if (required.includes(action)) return HomeCarousel ? other : { ...other, ...initialPermission() };
  if (!HomeCarousel) return permission;
  const actions = HomeCarousel.includes(action)
    ? HomeCarousel.filter((item) => item !== action)
    : [...HomeCarousel, action];
  return { ...other, HomeCarousel: actions };
}

export function toggleOperator(permission: Permission): Permission {
  const { WaveformSource, ...other } = permission;
  return WaveformSource ? other : { ...other, WaveformSource: [...waveform.required] };
}
