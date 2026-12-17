"use client";

import { type ReactNode } from "react";
import { type UseFormRegisterReturn } from "react-hook-form";
import Image from "next/image";
import QRCode from "qrcode";

import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

export async function createAuthenticatorQr(secret: string) {
  const issuer = "oioi-bwg Console";
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  const uri = "otpauth://totp/" + encodeURIComponent(issuer + ":Admin") + "?" + params.toString();
  // QR을 표시할 수 없어도 인증기에서 직접 키를 입력할 수 있다.
  return QRCode.toDataURL(uri, { width: 208, margin: 4 }).catch(() => null);
}

type Props = {
  setup: { secret: string; qr: string | null };
  otp: UseFormRegisterReturn<"otp">;
  invalid: boolean;
  children?: ReactNode;
};

export function AuthenticatorFields({ setup, otp, invalid, children }: Props) {
  return (
    <>
      <div className="space-y-2 text-sm">
        {setup.qr && (
          <>
            <p role="status">인증기 앱에서 QR 코드를 스캔해 주세요.</p>
            <Image
              unoptimized
              src={setup.qr}
              width={208}
              height={208}
              alt="인증기 등록 QR 코드"
              className="mx-auto"
            />
          </>
        )}
        <details open={!setup.qr}>
          <summary className="text-muted-foreground cursor-pointer py-1">
            인증기에 키 직접 입력
          </summary>
          <p className="my-2">시간 기반 키로 등록합니다. 키를 다른 사람과 공유하지 마세요.</p>
          <code className="break-all select-all">{setup.secret}</code>
        </details>
      </div>
      {children}
      <div className="space-y-2">
        <Label htmlFor="otp">인증 코드</Label>
        <Input
          id="otp"
          inputMode="numeric"
          maxLength={6}
          className="h-11 text-center tracking-[0.3em] tabular-nums"
          placeholder="6자리"
          autoComplete="one-time-code"
          aria-invalid={invalid}
          {...otp}
        />
      </div>
    </>
  );
}
