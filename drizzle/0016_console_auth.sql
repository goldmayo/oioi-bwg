CREATE TABLE "console_auth_account" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"password" text,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_auth_provider_account_key" UNIQUE("provider_id","account_id"),
	CONSTRAINT "console_auth_credential_owner_check" CHECK ("console_auth_account"."provider_id" <> 'credential' or
      ("console_auth_account"."account_id" = "console_auth_account"."user_id"::text and "console_auth_account"."password" is not null and "console_auth_account"."password" <> ''))
);
--> statement-breakpoint
CREATE TABLE "console_auth_invitation" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"inviter_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_auth_invitation_status_check" CHECK ("console_auth_invitation"."status" in ('pending','accepted','rejected','canceled'))
);
--> statement-breakpoint
CREATE TABLE "console_auth_member" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_auth_member_org_user_key" UNIQUE("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "console_auth_organization" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"logo" text,
	"metadata" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_auth_organization_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "console_auth_organization_role" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"role" text NOT NULL,
	"permission" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	CONSTRAINT "console_auth_org_role_key" UNIQUE("organization_id","role"),
	CONSTRAINT "console_auth_role_name_check" CHECK ("console_auth_organization_role"."role" = lower(btrim("console_auth_organization_role"."role")) and
      "console_auth_organization_role"."role" not in ('', 'owner', 'super_admin') and strpos("console_auth_organization_role"."role", ',') = 0),
	CONSTRAINT "console_auth_role_permission_check" CHECK (jsonb_typeof("console_auth_organization_role"."permission"::jsonb) = 'object')
);
--> statement-breakpoint
CREATE TABLE "console_auth_session" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"active_organization_id" uuid,
	"mfa_version" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_auth_session_token_unique" UNIQUE("token"),
	CONSTRAINT "console_auth_session_mfa_version_check" CHECK ("console_auth_session"."mfa_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "console_auth_two_factor" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"failed_verification_count" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	CONSTRAINT "console_auth_two_factor_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "console_auth_two_factor_count_check" CHECK ("console_auth_two_factor"."failed_verification_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "console_auth_user" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "console_auth_user_email_unique" UNIQUE("email"),
	CONSTRAINT "console_auth_user_email_check" CHECK ("console_auth_user"."email" <> '' and "console_auth_user"."email" = lower(btrim("console_auth_user"."email")))
);
--> statement-breakpoint
CREATE TABLE "console_auth_verification" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "console_auth_account" ADD CONSTRAINT "console_auth_account_user_id_console_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."console_auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_invitation" ADD CONSTRAINT "console_auth_invitation_inviter_id_console_auth_user_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."console_auth_user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_invitation" ADD CONSTRAINT "console_auth_invitation_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."console_auth_organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_member" ADD CONSTRAINT "console_auth_member_user_id_console_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."console_auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_member" ADD CONSTRAINT "console_auth_member_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."console_auth_organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_organization_role" ADD CONSTRAINT "console_auth_role_org_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."console_auth_organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_session" ADD CONSTRAINT "console_auth_session_user_id_console_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."console_auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_session" ADD CONSTRAINT "console_auth_session_org_fk" FOREIGN KEY ("active_organization_id") REFERENCES "public"."console_auth_organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_two_factor" ADD CONSTRAINT "console_auth_two_factor_user_id_console_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."console_auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "console_auth_user" ADD CONSTRAINT "console_auth_user_id_account_id_fk" FOREIGN KEY ("id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "console_auth_account_user_idx" ON "console_auth_account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "console_auth_invitation_org_email_idx" ON "console_auth_invitation" USING btree ("organization_id","email","status","expires_at");--> statement-breakpoint
CREATE INDEX "console_auth_invitation_inviter_idx" ON "console_auth_invitation" USING btree ("inviter_id");--> statement-breakpoint
CREATE INDEX "console_auth_member_user_idx" ON "console_auth_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "console_auth_session_user_idx" ON "console_auth_session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "console_auth_session_org_idx" ON "console_auth_session" USING btree ("active_organization_id");--> statement-breakpoint
CREATE INDEX "console_auth_session_expiry_idx" ON "console_auth_session" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "console_auth_verification_identifier_idx" ON "console_auth_verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "console_auth_verification_expiry_idx" ON "console_auth_verification" USING btree ("expires_at");