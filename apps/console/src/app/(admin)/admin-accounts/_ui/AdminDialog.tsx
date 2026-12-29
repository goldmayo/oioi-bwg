import { type ReactNode, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { adminCommandSchema } from "@oioi-bwg/contracts/console-admin";
import { toast } from "sonner";

import { type AdminCommand, type AdminOverview, useAdminCommand } from "@/entities/console-admin";

import { ApiError } from "@/shared/api/http-errors";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";

import {
  carouselOptions,
  initialPermission,
  operatorLabel,
  type Permission,
  toggleCarousel,
  toggleOperator,
} from "../_model/role-permission";

type Role = AdminOverview["roles"][number];
type Task =
  | { action: "createRole" | "invite" }
  | { action: "updateRole" | "deleteRole"; role: Role }
  | { action: "revoke" | "assign"; member: AdminOverview["members"][number] }
  | { action: "resend" | "cancel"; invitation: AdminOverview["invitations"][number] };
type Props = { task: Task; data: AdminOverview };
type Fields = {
  email: string;
  role: string;
  permission: Permission;
};
const copy = {
  invite: [
    "관리자 초대",
    "선택한 역할로 초대 메일을 보냅니다. 초대를 수락하려면 다단계 인증을 등록해야 합니다.",
    "초대장을 만들었습니다.",
  ],
  resend: ["초대 재발송", "이전 초대 링크를 새 링크로 교체합니다.", "초대장을 다시 만들었습니다."],
  cancel: ["초대 취소", "초대 링크를 더 이상 사용할 수 없습니다.", "초대를 취소했습니다."],
  createRole: ["역할 만들기", "허용할 작업을 하나 이상 선택합니다.", "역할을 만들었습니다."],
  updateRole: [
    "권한 수정",
    "기존 관리자와 초대를 수락할 관리자에게 변경한 권한이 적용됩니다.",
    "역할 권한을 변경했습니다.",
  ],
  deleteRole: ["역할 삭제", "이 역할을 삭제하면 되돌릴 수 없습니다.", "역할을 삭제했습니다."],
  assign: ["역할 배정", "선택한 역할의 권한이 기존 권한을 대체합니다.", "역할을 배정했습니다."],
  revoke: [
    "역할 회수",
    "관리 권한이 사라지고 현재 관리 세션이 종료됩니다.",
    "역할을 회수했습니다.",
  ],
};

function command(task: Task, fields: Fields): AdminCommand {
  const { action } = task;
  const { role, email, permission } = fields;
  switch (action) {
    case "invite":
      return { action, email: email.trim(), role };
    case "cancel":
    case "resend":
      return { action, invitationId: task.invitation.id };
    case "assign":
      return { action, userId: task.member.userId, role };
    case "revoke":
      return { action, userId: task.member.userId };
    case "deleteRole":
      return { action, role: task.role.role };
    case "createRole":
    case "updateRole":
      return {
        action,
        role: task.action === "updateRole" ? task.role.role : role,
        permission,
      };
  }
}

export function AdminDialog({ data, task, children }: Props & { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const listPanel = useRef<HTMLElement | null>(null);
  const primary = task.action === "invite" || task.action === "createRole";
  const danger = ["revoke", "cancel", "deleteRole"].includes(task.action);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next)
          listPanel.current = trigger.current?.closest<HTMLElement>('[role="tabpanel"]') ?? null;
        if (!busy) setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          ref={trigger}
          type="button"
          variant={primary ? "default" : "ghost"}
          className={
            primary
              ? "max-md:h-11"
              : "px-2 max-md:h-11 " + (danger ? "text-destructive hover:text-destructive" : "")
          }
        >
          {children}
        </Button>
      </DialogTrigger>
      {open && (
        <DialogContent
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            // 초대 취소나 역할 삭제로 원래 버튼이 사라진 경우에만 목록으로 복귀한다.
            if (!trigger.current?.isConnected && listPanel.current?.isConnected) {
              event.preventDefault();
              listPanel.current.focus();
            }
          }}
          className="max-h-[90dvh] overflow-y-auto motion-reduce:animate-none sm:max-w-md"
        >
          <ActionForm
            data={data}
            task={task}
            danger={danger}
            setBusy={setBusy}
            close={() => setOpen(false)}
          />
        </DialogContent>
      )}
    </Dialog>
  );
}

function ActionForm({
  data,
  task,
  danger,
  setBusy,
  close,
}: Props & { danger: boolean; setBusy: (busy: boolean) => void; close: () => void }) {
  const { action } = task;
  const [title, description, success] = copy[action];
  const assigned = "member" in task ? task.member.role : null;
  const target =
    "member" in task
      ? task.member.email
      : "invitation" in task
        ? task.invitation.email
        : "role" in task
          ? task.role.role
          : null;
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({
    defaultValues: {
      role: "",
      permission: task.action === "updateRole" ? task.role.permission : initialPermission(),
    },
  });
  const mutation = useAdminCommand();
  async function submit(fields: Fields) {
    const parsed = adminCommandSchema.safeParse(command(task, fields));
    if (!parsed.success) {
      if (parsed.error.issues.some(({ path }) => path[0] === "permission")) {
        setError("root", { message: "허용할 작업을 하나 이상 선택해 주세요." });
        return;
      }
      setError("root", {
        message:
          action === "createRole"
            ? "사용 가능한 역할 이름을 입력해 주세요."
            : "이메일과 역할을 확인해 주세요.",
      });
      return;
    }
    setBusy(true);
    try {
      const result = await mutation.mutateAsync(parsed.data);
      if (result.delivery === "failed")
        toast.error(
          "초대장을 만들었지만 전달 여부를 확인할 수 없습니다. 초대 대기에서 재발송해 주세요.",
        );
      else toast.success(success);
      close();
    } catch (error) {
      const status = error instanceof ApiError ? error.status : undefined;
      setError("root", {
        type: String(status),
        message:
          status === 401
            ? "인증 시간이 지났습니다. 다시 로그인해 주세요."
            : status === 403
              ? "변경할 수 없습니다. 권한과 대상의 현재 상태를 확인해 주세요."
              : "작업을 완료하지 못했습니다. 목록을 확인한 후 다시 시도해 주세요.",
      });
    } finally {
      mutation.reset();
      setBusy(false);
    }
  }
  return (
    <form className="space-y-5 text-sm" onSubmit={handleSubmit(submit)} aria-busy={isSubmitting}>
      <DialogHeader className="text-left">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {target && (
        <p className="bg-muted rounded-md p-3 font-medium [overflow-wrap:anywhere]">
          {target} {assigned && " · " + assigned}
          {"invitation" in task && " · " + task.invitation.role}
          {"member" in task && " · #" + task.member.userId.slice(-8)}
          {"invitation" in task && " · #" + task.invitation.id.slice(-8)}
        </p>
      )}
      {action === "invite" && (
        <div className="grid gap-2">
          <Label htmlFor="admin-email">이메일</Label>
          <Input
            id="admin-email"
            className="h-11 md:h-9"
            type="email"
            placeholder="name@example.com"
            required
            maxLength={254}
            autoComplete="off"
            {...register("email")}
          />
        </div>
      )}
      {(action === "invite" || action === "assign") && (
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="admin-role">역할</Label>
          <Controller
            control={control}
            name="role"
            rules={{ required: "역할을 선택해 주세요." }}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  id="admin-role"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  aria-invalid={!!errors.role}
                  aria-describedby={errors.role ? "admin-role-error" : undefined}
                  className="w-full min-w-0 max-md:data-[size=default]:h-11 [&_[data-slot=select-value]]:truncate"
                >
                  <SelectValue placeholder="역할 선택" />
                </SelectTrigger>
                <SelectContent position="popper">
                  {data.roles
                    .filter((r) => r.role !== assigned)
                    .map((r) => (
                      <SelectItem
                        key={r.id}
                        value={r.role}
                        className="max-w-[var(--radix-select-trigger-width)] [overflow-wrap:anywhere] max-md:min-h-11"
                      >
                        {r.role}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            )}
          />
          {errors.role && (
            <p role="alert" id="admin-role-error" className="text-destructive">
              {errors.role.message}
            </p>
          )}
        </div>
      )}
      {action === "createRole" && (
        <div className="grid gap-2">
          <Label htmlFor="role-name">역할 이름</Label>
          <Input
            id="role-name"
            className="h-11 md:h-9"
            required
            maxLength={63}
            placeholder="carousel-editor"
            {...register("role")}
            aria-describedby="role-hint"
          />
          <p id="role-hint" className="text-muted-foreground text-xs">
            영문자로 시작하고 영문, 숫자, 하이픈, 밑줄만 사용합니다. 소문자로 저장됩니다.
          </p>
        </div>
      )}
      {(action === "createRole" || action === "updateRole") && (
        <fieldset>
          <legend className="mb-2 font-medium">허용할 작업</legend>
          <Controller
            name="permission"
            control={control}
            render={({ field: { value, onChange } }) => (
              <>
                {carouselOptions.map(({ action, label, required }) => (
                  <Label key={action} className="min-h-11 md:min-h-9">
                    <Checkbox
                      checked={value.HomeCarousel?.includes(action) ?? false}
                      disabled={!required && !value.HomeCarousel}
                      onCheckedChange={() => onChange(toggleCarousel(value, action))}
                    />
                    {label}
                  </Label>
                ))}
                <Label className="min-h-11 md:min-h-9">
                  <Checkbox
                    checked={!!value.WaveformSource}
                    onCheckedChange={() => onChange(toggleOperator(value))}
                  />
                  {operatorLabel} (Operator CLI)
                </Label>
              </>
            )}
          />
          <p className="text-muted-foreground text-xs">
            파형 권한을 회수하면 승인한 CLI 연결도 종료됩니다.
          </p>
        </fieldset>
      )}
      {errors.root && (
        <p role="alert" className="text-destructive">
          {errors.root.message}{" "}
          {errors.root.type === "401" && (
            <a className="underline" href="/admin-access">
              다시 로그인
            </a>
          )}
        </p>
      )}
      <DialogFooter>
        <Button
          className="max-md:h-11"
          disabled={isSubmitting}
          type="button"
          variant="outline"
          onClick={close}
        >
          닫기
        </Button>
        <Button
          className="max-md:h-11"
          disabled={isSubmitting}
          type="submit"
          variant={danger ? "destructive" : "q"}
        >
          {isSubmitting ? "처리 중…" : action === "invite" ? "초대 메일 보내기" : title}
        </Button>
      </DialogFooter>
    </form>
  );
}
