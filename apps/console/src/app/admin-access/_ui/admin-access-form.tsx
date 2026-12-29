"use client";

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { consoleMfaSetupSchema } from "@oioi-bwg/contracts/console-mfa";
import { useRouter } from "next/navigation";

import {
  announceSessionChange,
  beginAdminLogin,
  finishAdminLogin,
  getAccessRateLimitMessage,
} from "@/entities/console-admin";

import { isMutationOutcomeUnknown } from "@/shared/api/http-errors";
import { AppLogo } from "@/shared/ui/app-logo";
import { Button } from "@/shared/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

const subscribe = () => () => undefined;
type Fields = { email: string; password: string; otp: string };

export function AdminAccessForm({ operator = false }: { operator?: boolean }) {
  const router = useRouter();
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [step, setStep] = useState<"login" | "otp" | "done" | "unknown">("login");
  const {
    register,
    handleSubmit,
    reset,
    resetField,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({ shouldUnregister: true });
  const attempt = useRef(0);
  const otp = step === "otp";

  useEffect(() => {
    function forgetRequest() {
      attempt.current++;
    }
    function discard() {
      forgetRequest();
      reset();
      setStep("login");
    }
    window.addEventListener("pagehide", discard);
    return () => {
      forgetRequest();
      window.removeEventListener("pagehide", discard);
    };
  }, [reset]);

  useEffect(() => {
    if (!isSubmitting && (otp || errors.root)) setFocus(otp ? "otp" : "password");
  }, [otp, isSubmitting, errors.root, setFocus]);

  function submit(event: FormEvent<HTMLFormElement>) {
    return handleSubmit(async (values) => {
      const id = ++attempt.current;
      try {
        if (otp) await finishAdminLogin(values.otp);
        else await beginAdminLogin({ email: values.email.trim(), password: values.password });
        if (id !== attempt.current) return;
        reset();
        setStep(otp ? "done" : "otp");
        if (otp) router.replace(operator ? "/operator-connect" : "/");
      } catch (failure) {
        if (id !== attempt.current) return;
        const limited = getAccessRateLimitMessage(failure);
        const unknown = !limited && isMutationOutcomeUnknown(failure);
        if (otp && unknown) {
          reset();
          setStep("unknown");
          // 인증 응답만 유실됐다면 다른 탭의 세션도 바뀌었을 수 있다.
          announceSessionChange();
          return;
        }
        resetField(otp ? "otp" : "password");
        setError("root", {
          message:
            limited ??
            (unknown
              ? "비밀번호 확인 결과를 받지 못했습니다. 연결 상태를 확인한 뒤 비밀번호를 다시 입력해 주세요."
              : otp
                ? "인증하지 못했습니다. 새 코드를 입력하거나 처음부터 다시 로그인해 주세요."
                : "로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요."),
        });
      }
    })(event);
  }

  const error =
    errors.email?.message ??
    errors.password?.message ??
    errors.otp?.message ??
    errors.root?.message;
  return (
    <Card className="w-full max-w-md">
      <CardHeader className="justify-items-center">
        <AppLogo className="text-2xl" />
        <h1 className="text-lg font-semibold">관리자 로그인</h1>
      </CardHeader>
      <CardContent>
        {step === "unknown" ? (
          <div className="space-y-4">
            <p role="alert" className="text-sm leading-relaxed">
              로그인 결과를 확인하지 못했습니다. 로그인 상태를 먼저 확인해 주세요. 로그인되지
              않았다면 처음부터 다시 시작합니다.
            </p>
            <Button asChild className="h-11 w-full">
              <a href={operator ? "/admin-login?next=operator" : "/admin-login"}>
                로그인 상태 확인
              </a>
            </Button>
          </div>
        ) : step === "done" ? (
          <p role="status">
            {operator ? "로컬 CLI 연결 화면으로 이동합니다." : "관리 화면으로 이동합니다."}
          </p>
        ) : (
          <form method="post" noValidate onSubmit={submit}>
            <fieldset disabled={!ready || isSubmitting} className="min-w-0 space-y-4">
              {otp ? (
                <div className="space-y-2" key="otp">
                  <p id="otp-hint" className="text-muted-foreground mb-4 text-sm">
                    인증기 앱의 6자리 코드를 입력해 주세요.
                  </p>
                  <Label htmlFor="otp">인증 코드</Label>
                  <Input
                    id="otp"
                    className="h-11 text-center tracking-[0.3em] tabular-nums"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    aria-invalid={!!errors.otp}
                    aria-describedby="otp-hint"
                    {...register("otp", {
                      validate: (value) =>
                        /^\d{6}$/.test(value) || "인증 코드 6자리를 입력해 주세요.",
                    })}
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="email">이메일</Label>
                    <Input
                      id="email"
                      className="h-11"
                      type="email"
                      autoComplete="username"
                      aria-invalid={!!errors.email}
                      {...register("email", {
                        validate: (email) =>
                          consoleMfaSetupSchema.shape.email.safeParse(email.trim()).success ||
                          "올바른 이메일을 입력해 주세요.",
                      })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password">비밀번호</Label>
                    <Input
                      id="password"
                      type="password"
                      className="h-11"
                      autoComplete="current-password"
                      aria-invalid={!!errors.password}
                      {...register("password", {
                        validate: (value) =>
                          consoleMfaSetupSchema.shape.password.safeParse(value).success ||
                          "비밀번호를 확인해 주세요.",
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
                {isSubmitting ? "확인 중…" : otp ? "로그인" : "다음"}
              </Button>
              {otp && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  onClick={() => {
                    reset();
                    setStep("login");
                  }}
                >
                  처음부터 다시 로그인
                </Button>
              )}
            </fieldset>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
