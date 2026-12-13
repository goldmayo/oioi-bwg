"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { adminAccessSchema } from "@oioi-bwg/contracts/console-admin";
import { completeSignupSchema } from "@oioi-bwg/contracts/signup";
import Image from "next/image";
import Link from "next/link";
import QRCode from "qrcode";

import { beginEnrollment, finishEnrollment } from "@/entities/console-admin";

import { AppLogo } from "@/shared/ui/app-logo";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

const passwordHint = "영문, 숫자, 특수문자를 포함해 10~32자로 입력해 주세요.";
type Fields = { password: string; confirm: string; otp: string };
type Setup = Awaited<ReturnType<typeof beginEnrollment>> & { qr: string | null };

async function createQr(secret: string) {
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

export function AdminInviteForm() {
  const [link, setLink] = useState<{ token: string; id: number } | "done" | null>(null);
  const sequence = useRef(0);
  useLayoutEffect(() => {
    function readLink() {
      const fragment = location.hash;
      if (!fragment) return;
      history.replaceState(history.state, "", location.pathname);
      const values = new URLSearchParams(fragment.slice(1)).getAll("token");
      const value = values[0];
      setLink(
        values.length === 1 &&
          value &&
          adminAccessSchema.safeParse({ action: "enroll", token: value }).success
          ? { token: value, id: ++sequence.current }
          : null,
      );
    }
    function discard() {
      setLink(null);
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    window.addEventListener("pagehide", discard);
    return () => {
      window.removeEventListener("hashchange", readLink);
      window.removeEventListener("pagehide", discard);
    };
  }, []);

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="justify-items-center">
        <AppLogo className="text-2xl" />
        <h1 className="text-lg font-semibold">관리자 초대 수락</h1>
      </CardHeader>
      <CardContent>
        {link === "done" ? (
          <div className="space-y-4">
            <p role="status" className="text-sm">
              관리자 등록을 마쳤습니다. 인증기 앱에 다음 코드가 표시되면 초대받은 이메일로 로그인해
              주세요.
            </p>
            <Button asChild className="h-11 w-full">
              <Link href="/admin-access">관리자 로그인</Link>
            </Button>
          </div>
        ) : link ? (
          <Enrollment
            key={link.id}
            token={link.token}
            complete={() => setLink((current) => (current === link ? "done" : current))}
          />
        ) : (
          <p className="text-muted-foreground text-center text-sm">
            이메일에서 최신 관리자 초대 링크를 열어 주세요.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Enrollment({ token, complete }: { token: string; complete: () => void }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<Fields>();
  const submit = handleSubmit(async ({ password, otp }) => {
    try {
      if (!setup) {
        const enrollment = await beginEnrollment(token);
        setSetup({ ...enrollment, qr: await createQr(enrollment.secret) });
        return;
      }
      await finishEnrollment({
        token,
        secret: setup.secret,
        signature: setup.signature,
        password,
        otp,
      });
      complete();
    } catch {
      if (setup) resetField("otp");
      setError("root", {
        message: setup
          ? "등록을 완료하지 못했습니다. 새 인증 코드로 다시 시도해 주세요. 계속 실패하면 새 초대를 요청해 주세요."
          : "초대를 확인하지 못했습니다. 최신 초대 링크를 확인하거나 새 초대를 요청해 주세요.",
      });
    }
  });
  const error =
    errors.password?.message ??
    errors.confirm?.message ??
    errors.otp?.message ??
    errors.root?.message;
  return (
    <form method="post" noValidate onSubmit={submit}>
      <fieldset disabled={isSubmitting} className="min-w-0 space-y-4">
        {!setup ? (
          <p className="text-muted-foreground text-sm">
            관리자 계정에 사용할 비밀번호와 인증기를 등록합니다. 휴대폰에 인증기 앱을 준비해 주세요.
          </p>
        ) : (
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
            <div className="space-y-2">
              <Label htmlFor="password">비밀번호</Label>
              <Input
                id="password"
                type="password"
                className="h-11"
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                aria-describedby="password-hint"
                {...register("password", {
                  validate: (value) =>
                    completeSignupSchema.shape.password.safeParse(value).success || passwordHint,
                })}
              />
              <p id="password-hint" className="text-muted-foreground text-sm">
                {passwordHint}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">비밀번호 확인</Label>
              <Input
                id="confirm"
                type="password"
                className="h-11"
                autoComplete="new-password"
                aria-invalid={!!errors.confirm}
                {...register("confirm", {
                  validate: (value, fields) =>
                    value === fields.password || "비밀번호가 일치하지 않습니다.",
                })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="otp">인증 코드</Label>
              <Input
                id="otp"
                inputMode="numeric"
                maxLength={6}
                className="h-11 text-center tracking-[0.3em] tabular-nums"
                placeholder="6자리"
                autoComplete="one-time-code"
                aria-invalid={!!errors.otp}
                {...register("otp", {
                  validate: (value) => /^\d{6}$/.test(value) || "인증 코드 6자리를 입력해 주세요.",
                })}
              />
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" className="h-11 w-full font-semibold">
          {isSubmitting ? "확인 중…" : setup ? "등록 완료" : "등록 시작"}
        </Button>
      </fieldset>
    </form>
  );
}
