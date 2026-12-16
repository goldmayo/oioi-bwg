"use client";

import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { consoleMfaSetupSchema } from "@oioi-bwg/contracts/console-mfa";

import {
  AdminSetupCard,
  AuthenticatorFields,
  beginMfaRecovery,
  createAuthenticatorQr,
  replaceMfa,
} from "@/entities/console-admin";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

type Setup = Awaited<ReturnType<typeof beginMfaRecovery>> & { qr: string | null };

export function AdminRecoveryForm() {
  return (
    <AdminSetupCard
      title="관리자 인증기 복구"
      missing="운영자에게 받은 최신 복구 링크를 열어 주세요."
      success="새 인증기를 등록하고 기존 로그인 세션을 종료했습니다. 앱에 다음 코드가 표시되면 다시 로그인해 주세요."
    >
      {(props) => <Recovery {...props} />}
    </AdminSetupCard>
  );
}

function Recovery({ token, complete }: { token: string; complete: () => void }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [expired, setExpired] = useState(false);
  const request = useRef<AbortController | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<{ password: string; otp: string }>({ shouldUnregister: true });

  useLayoutEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!setup) return;
    const timer = window.setTimeout(
      () => {
        setSetup(null);
        setExpired(true);
      },
      Math.max(0, Date.parse(setup.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [setup]);
  useEffect(() => {
    if (!isSubmitting && (setup || errors.root)) setFocus(setup ? "otp" : "password");
  }, [setup, isSubmitting, setFocus, errors.root]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    try {
      await handleSubmit(async ({ password, otp }) => {
        if (signal.aborted) return;
        if (!setup) {
          resetField("password", { defaultValue: "" });
          const enrollment = await beginMfaRecovery({ token, password }, signal);
          if (signal.aborted) return;
          const qr = await createAuthenticatorQr(enrollment.secret);
          if (!signal.aborted) setSetup({ ...enrollment, qr });
          return;
        }
        await replaceMfa({ token, secret: setup.secret, signature: setup.signature, otp }, signal);
        if (!signal.aborted) complete();
      })(event);
    } catch {
      if (signal.aborted) return;
      if (setup) resetField("otp");
      setError("root", {
        message: setup
          ? "인증기를 등록하지 못했습니다. 새 코드로 다시 시도하거나 운영자에게 새 복구 링크를 요청해 주세요."
          : "복구 링크와 현재 비밀번호를 확인해 주세요. 링크가 만료되었다면 운영자에게 다시 요청해 주세요.",
      });
    } finally {
      request.current = null;
    }
  }
  if (expired)
    return <p role="alert">복구 시간이 지났습니다. 운영자에게 새 복구 링크를 요청해 주세요.</p>;
  const error = errors.password?.message ?? errors.otp?.message ?? errors.root?.message;
  return (
    <form method="post" noValidate onSubmit={submit}>
      <fieldset disabled={isSubmitting} className="min-w-0 space-y-4">
        {setup ? (
          <AuthenticatorFields
            setup={setup}
            invalid={!!errors.otp}
            otp={register("otp", {
              validate: (value) => /^\d{6}$/.test(value) || "인증 코드 6자리를 입력해 주세요.",
            })}
          >
            <p className="text-muted-foreground text-sm">
              링크 발급 후 10분 안에 등록해 주세요. 등록을 마치면 이전 인증기와 기존 로그인 세션을
              사용할 수 없습니다.
            </p>
          </AuthenticatorFields>
        ) : (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">
              비밀번호를 확인한 뒤 새 인증기를 등록합니다. 비밀번호와 인증 코드는 본인만 입력해
              주세요.
            </p>
            <Label htmlFor="password">현재 비밀번호</Label>
            <Input
              id="password"
              className="h-11"
              type="password"
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby={error ? "recovery-error" : undefined}
              {...register("password", {
                validate: (value) =>
                  consoleMfaSetupSchema.shape.password.safeParse(value).success ||
                  "현재 비밀번호를 입력해 주세요.",
              })}
            />
          </div>
        )}
        {error && (
          <p role="alert" id="recovery-error" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" className="h-11 w-full font-semibold">
          {isSubmitting ? "확인 중…" : setup ? "새 인증기 등록" : "비밀번호 확인"}
        </Button>
      </fieldset>
    </form>
  );
}
