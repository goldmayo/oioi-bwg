CREATE TABLE "console_admin_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"target_id" uuid NOT NULL,
	"role" text,
	"actions" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_admin_event_action" CHECK ("console_admin_event"."action" in ('bootstrap','invite','cancel','accept','createRole','updateRole','deleteRole','assign','revoke'))
);
--> statement-breakpoint
CREATE TABLE "console_admin_registration" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"invitation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_admin_registration_invitation_id_unique" UNIQUE("invitation_id")
);
--> statement-breakpoint
CREATE INDEX "console_admin_event_org_time" ON "console_admin_event" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "console_admin_first_super" ON "console_admin_registration" USING btree ("organization_id") WHERE "console_admin_registration"."invitation_id" is null;