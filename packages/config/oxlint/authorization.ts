import type { Oxlintrc } from "oxlint";
import { nodeConfig } from "./node.ts";

export const authorizationConfig: Oxlintrc = {
  ...nodeConfig,
  overrides: [
    ...(nodeConfig.overrides ?? []),
    {
      files: ["src/**/*.ts"],
      excludeFiles: ["src/**/*.test.ts"],
      rules: {
        "core-js/no-restricted-imports": [
          2,
          {
            patterns: [
              {
                regex: "^(?!@oioi-bwg/contracts/authorization$|\\./|\\.\\./)",
                message: "인가 정책은 권한 계약과 내부 정책만 참조합니다.",
              },
              {
                group: ["**/apps/**", "**/server/**"],
                message: "인가 정책은 앱이나 서버 구현을 참조하지 않습니다.",
              },
            ],
          },
        ],
        "core-js/no-restricted-syntax": [
          2,
          "ImportExpression",
          "CallExpression[callee.name='require']",
        ],
      },
    },
  ],
};

export default authorizationConfig;
