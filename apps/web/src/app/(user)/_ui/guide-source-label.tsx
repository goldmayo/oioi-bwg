import { BadgeCheck, Users } from "lucide-react";

export function GuideSourceLabel({ official }: { official?: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 text-xs ${official ? "text-guide-official" : "text-guide-fandom"}`}
    >
      {official ? (
        <BadgeCheck aria-hidden="true" className="text-guide-official-icon size-4" />
      ) : (
        <Users aria-hidden="true" className="size-4" />
      )}
      {official ? "공식" : "팬덤"}
    </span>
  );
}
