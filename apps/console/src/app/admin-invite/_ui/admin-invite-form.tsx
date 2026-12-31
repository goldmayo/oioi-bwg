"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { completeSignupSchema } from "@oioi-bwg/contracts/signup";

import {
  AdminSetupCard,
  type AdminSetupStep,
  AuthenticatorFields,
  beginEnrollment,
  createAuthenticatorQr,
  finishEnrollment,
  getAccessRateLimitMessage,
} from "@/entities/console-admin";

import { isMutationOutcomeUnknown } from "@/shared/api/http-errors";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

const passwordHint = "영문, 숫자, 특수문자를 포함해 10~32자로 입력해 주세요.";
type Fields = { password: string; confirm: string; otp: string };
type Setup = Awaited<ReturnType<typeof beginEnrollment>> & { qr: string | null };

export function AdminInviteForm() {
  return (
    <AdminSetupCard
      title="관리자 초대 수락"
      missing="이메일에서 최신 관리자 초대 링크를 열어 주세요."
      success="관리자 등록을 마쳤습니다. 인증기 앱에 다음 코드가 표시되면 초대받은 이메일로 로그인해 주세요."
    >
      {(props) => <Enrollment {...props} />}
    </AdminSetupCard>
  );
}

function Enrollment({ token, finish }: AdminSetupStep) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<Fields>();

  useEffect(() => {
    if (setup && !isSubmitting && errors.root) setFocus("otp");
  }, [setup, isSubmitting, errors.root, setFocus]);

  const submit = handleSubmit(async ({ password, otp }) => {
    try {
      if (!setup) {
        const enrollment = await beginEnrollment(token);
        setSetup({ ...enrollment, qr: await createAuthenticatorQr(enrollment.secret) });
        return;
      }
      await finishEnrollment({
        token,
        secret: setup.secret,
        signature: setup.signature,
        password,
        otp,
      });
      finish({ status: "done" });
    } catch (failure) {
      const limited = getAccessRateLimitMessage(failure);
      const unknown = !limited && isMutationOutcomeUnknown(failure);
      if (setup && unknown) {
        finish({
          status: "unknown",
          message:
            "관리자 등록 결과를 확인하지 못했습니다. 인증기 앱에 다음 코드가 표시되면 초대받은 이메일로 로그인해 보세요. 로그인할 수 없다면 초대자에게 가입 여부와 초대 상태를 확인해 주세요.",
        });
        return;
      }
      if (setup) resetField("otp");
      setError("root", {
        message:
          limited ??
          (unknown
            ? "등록 정보를 받지 못했습니다. 연결 상태를 확인한 뒤 등록을 다시 시작해 주세요."
            : setup
              ? "등록을 완료하지 못했습니다. 새 인증 코드를 입력해 주세요. 계속 실패하면 초대자에게 초대 상태를 확인해 주세요."
              : "초대를 확인하지 못했습니다. 최신 초대 링크를 확인해 주세요. 만료됐다면 초대자에게 문의해 주세요."),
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
          <AuthenticatorFields
            setup={setup}
            invalid={!!errors.otp}
            otp={register("otp", {
              validate: (value) => /^\d{6}$/.test(value) || "인증 코드 6자리를 입력해 주세요.",
            })}
          >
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
          </AuthenticatorFields>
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
