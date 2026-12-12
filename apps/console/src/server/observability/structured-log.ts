import "server-only";

import { pino } from "pino";

// 이벤트별 허용 목록을 통과한 값만 전달한다. 필드 제거는 실수로 추가된 값에 대한 이중 방어다.
const sensitiveFields = [
  "authorization",
  "cookie",
  "headers",
  "body",
  "password",
  "passwordHash",
  "otp",
  "otpHash",
  "secret",
  "token",
  "accessToken",
  "refreshToken",
  "email",
  "ip",
];

export const serverLog = pino(
  {
    base: { app: "console", runtime: "node" },
    formatters: { level: (level) => ({ level }) },
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
    redact: {
      paths: sensitiveFields.flatMap((field) => [field, `*.${field}`]),
      remove: true,
    },
  },
  pino.multistream(
    [
      { level: "info", stream: process.stdout },
      { level: "error", stream: process.stderr },
    ],
    { dedupe: true },
  ),
);
