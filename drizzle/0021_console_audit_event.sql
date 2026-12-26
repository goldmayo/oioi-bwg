CREATE TABLE "console_audit_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"channel" text NOT NULL,
	"actor_id" uuid,
	"operator_uid" integer,
	"action" text NOT NULL,
	"outcome" text NOT NULL,
	"details" jsonb NOT NULL,
	CONSTRAINT "console_audit_event_action" CHECK ("console_audit_event"."action" in ('invitation.resent', 'role.replaced', 'role.revoked', 'account.suspended', 'account.restored', 'mfa.reset', 'sessions.revoked', 'mail.requested', 'mail.submission', 'song.created', 'song.updated', 'song.deleted', 'album.created', 'album.updated', 'album.deleted', 'image.requested', 'image.storage', 'carousel.draft', 'carousel.published', 'carousel.hidden', 'guide.emptyDeleted', 'guide.transferred', 'operator.approved', 'operator.exchanged', 'operator.released', 'operator.revoked', 'waveform.registered', 'admins.response', 'audit.response', 'login.succeeded', 'auth.limited', 'access.denied')),
	CONSTRAINT "console_audit_event_actor" CHECK (case
      when "console_audit_event"."channel" in ('console','operator') then "console_audit_event"."actor_id" is not null and "console_audit_event"."operator_uid" is null
      when "console_audit_event"."channel" = 'host' then "console_audit_event"."actor_id" is null and "console_audit_event"."operator_uid" is not null and "console_audit_event"."operator_uid" >= 0
      when "console_audit_event"."channel" in ('worker','anonymous') then "console_audit_event"."actor_id" is null and "console_audit_event"."operator_uid" is null
      else false end),
	CONSTRAINT "console_audit_event_outcome" CHECK ("console_audit_event"."outcome" in ('success','requested','submitted','failed','responded','limited','denied')),
	CONSTRAINT "console_audit_event_details" CHECK (jsonb_typeof("console_audit_event"."details") = 'object' and octet_length("console_audit_event"."details"::text) <= 8192)
);
--> statement-breakpoint
CREATE INDEX "console_audit_event_org_time" ON "console_audit_event" USING btree ("organization_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "console_audit_event_admin_link" ON "console_audit_event" USING btree ("action",("details"->>'adminEventId')) WHERE "console_audit_event"."details" ? 'adminEventId';--> statement-breakpoint
CREATE UNIQUE INDEX "console_audit_event_request_link" ON "console_audit_event" USING btree (("details"->>'requestId')) WHERE "console_audit_event"."details" ? 'requestId';--> statement-breakpoint
CREATE UNIQUE INDEX "console_audit_event_job_link" ON "console_audit_event" USING btree ("action",("details"->>'jobId')) WHERE "console_audit_event"."details" ? 'jobId';--> statement-breakpoint
-- 기존 migrator의 기본 DML 권한은 새 테이블에도 적용된다. 역할 재설정 전의 변경도 차단한다.
REVOKE ALL ON TABLE public.console_audit_event FROM PUBLIC;--> statement-breakpoint
DO $audit$
DECLARE
  grantee_name name;
BEGIN
  FOR grantee_name IN
    SELECT DISTINCT r.rolname
    FROM pg_class c
    CROSS JOIN LATERAL aclexplode(c.relacl) a
    JOIN pg_roles r ON r.oid = a.grantee
    WHERE c.oid = 'public.console_audit_event'::regclass AND a.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public.console_audit_event FROM %I', grantee_name);
  END LOOP;
END
$audit$;
