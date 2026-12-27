ALTER TABLE "console_audit_event" DROP CONSTRAINT "console_audit_event_scope";--> statement-breakpoint
ALTER TABLE "console_audit_event" ADD CONSTRAINT "console_audit_event_scope" CHECK ("console_audit_event"."organization_id" is not null
        or ("console_audit_event"."channel" = 'anonymous' and "console_audit_event"."action" in ('auth.limited'))
        or ("console_audit_event"."channel" = 'console' and "console_audit_event"."action" in ('login.succeeded') and "console_audit_event"."details"->>'method' is not distinct from 'authJs')
        or ("console_audit_event"."channel" in ('console', 'operator') and "console_audit_event"."action" in ('access.denied'))
        or ("console_audit_event"."channel" = 'host' and "console_audit_event"."action" in ('account.suspended', 'account.restored', 'account.roleChanged', 'account.sessionsRevoked', 'mfa.reset', 'guide.transferred', 'operator.revoked'))
        or ("console_audit_event"."channel" = 'console' and "console_audit_event"."action" in ('song.created', 'song.updated', 'song.deleted', 'album.created', 'album.updated', 'album.deleted', 'image.requested', 'image.storage', 'carousel.draft', 'carousel.published', 'carousel.hidden', 'guide.emptyDeleted', 'operator.approved', 'operator.revoked', 'waveform.registered'))
        or ("console_audit_event"."channel" = 'operator' and "console_audit_event"."action" in ('operator.exchanged', 'operator.released', 'waveform.registered'))
        or ("console_audit_event"."channel" = 'worker' and "console_audit_event"."action" in ('operator.revoked', 'waveform.registered')));