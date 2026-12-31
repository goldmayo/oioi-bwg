import { ApiError, getHttpErrorStatus } from "@/shared/api/http-errors";

export function getAccessRateLimitMessage(error: unknown) {
  if (getHttpErrorStatus(error) !== 429) return null;
  const seconds = error instanceof ApiError && error.retryAfterSeconds;
  return seconds
    ? `요청이 너무 많습니다. ${seconds}초 후 다시 시도해 주세요.`
    : "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.";
}

export function getLogoutErrorMessage(error: unknown) {
  return (
    getAccessRateLimitMessage(error) ??
    "로그아웃 결과를 확인하지 못했습니다. 로그인 상태를 확인한 뒤 다시 시도해 주세요."
  );
}
