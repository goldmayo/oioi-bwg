ALTER TABLE "operator_session" ADD COLUMN "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "operator_session" ADD COLUMN "console_session_id" uuid;--> statement-breakpoint
ALTER TABLE "operator_session" ADD CONSTRAINT "operator_session_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."console_auth_organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operator_session" ADD CONSTRAINT "operator_session_console_session_id_console_auth_session_id_fk" FOREIGN KEY ("console_session_id") REFERENCES "public"."console_auth_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "operator_session_console_session_idx" ON "operator_session" USING btree ("console_session_id");--> statement-breakpoint
ALTER TABLE "operator_session" ADD CONSTRAINT "operator_session_console_approval_check" CHECK (("operator_session"."console_session_id" is not null) = ("operator_session"."organization_id" is not null and "operator_session"."approved_at" is not null));
