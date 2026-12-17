ALTER TABLE "console_admin_event" DROP CONSTRAINT "console_admin_event_action";--> statement-breakpoint
ALTER TABLE "console_admin_event" ALTER COLUMN "actor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "console_admin_event" ADD COLUMN "operator_uid" integer;--> statement-breakpoint
ALTER TABLE "console_admin_event" ADD COLUMN "recovery_request_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "console_admin_event_recovery" ON "console_admin_event" USING btree ("recovery_request_id","action") WHERE "console_admin_event"."recovery_request_id" is not null;--> statement-breakpoint
ALTER TABLE "console_admin_event" ADD CONSTRAINT "console_admin_event_actor" CHECK (case when "console_admin_event"."action" = 'issueRecovery' then
        "console_admin_event"."actor_id" is null and "console_admin_event"."operator_uid" is not null and "console_admin_event"."operator_uid" >= 0 and "console_admin_event"."recovery_request_id" is not null
      else
        "console_admin_event"."actor_id" is not null and "console_admin_event"."operator_uid" is null and
        (("console_admin_event"."action" = 'recover') = ("console_admin_event"."recovery_request_id" is not null))
      end);--> statement-breakpoint
ALTER TABLE "console_admin_event" ADD CONSTRAINT "console_admin_event_action" CHECK ("console_admin_event"."action" in ('bootstrap','invite','cancel','accept','createRole','updateRole','deleteRole','assign','revoke','issueRecovery','recover'));