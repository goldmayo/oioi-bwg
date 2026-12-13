CREATE TABLE "console_auth_transfer" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"operator_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"role" text NOT NULL,
	"mfa_version" integer NOT NULL,
	"email_verified_at" timestamp with time zone NOT NULL,
	"password_changed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
