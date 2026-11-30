-- 再設計（docs/spec.md）。承認・提出・リマインド・業績・書き込みPDF・コメントをなくし、
-- 原稿と版は残す。著者は人の一覧（people）から、原稿に持たせる一覧へ写す。
ALTER TABLE "documents" ADD COLUMN "authors" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "documents" d SET "authors" = COALESCE(
	(
		SELECT jsonb_agg(jsonb_build_object('slack_user_id', p."slack_user_id", 'name', p."name") ORDER BY a."position")
		FROM "document_authors" a JOIN "people" p ON p."id" = a."person_id"
		WHERE a."document_id" = d."id"
	),
	'[]'::jsonb
);--> statement-breakpoint
ALTER TABLE "versions" ADD COLUMN "slack_user_id" text;--> statement-breakpoint
ALTER TABLE "versions" ADD COLUMN "thread_url" text;--> statement-breakpoint
ALTER TABLE "versions" ADD COLUMN "abstract" text;--> statement-breakpoint
DROP TABLE "approvals";--> statement-breakpoint
DROP TABLE "reminders_sent";--> statement-breakpoint
DROP TABLE "comments";--> statement-breakpoint
DROP TABLE "copies";--> statement-breakpoint
DROP TABLE "document_authors";--> statement-breakpoint
DROP TABLE "person_names";--> statement-breakpoint
DROP TABLE "people";--> statement-breakpoint
DROP INDEX IF EXISTS "documents_title";--> statement-breakpoint
ALTER TABLE "documents"
	DROP COLUMN "normalized_title",
	DROP COLUMN "created_by",
	DROP COLUMN "title_manual",
	DROP COLUMN "authors_confirmed",
	DROP COLUMN "venue",
	DROP COLUMN "deadline",
	DROP COLUMN "submitted_at",
	DROP COLUMN "submitted_by",
	DROP COLUMN "submitted_version_id",
	DROP COLUMN "receipt_key",
	DROP COLUMN "receipt_name",
	DROP COLUMN "skip_reason",
	DROP COLUMN "rejected",
	DROP COLUMN "published_month",
	DROP COLUMN "volume",
	DROP COLUMN "number",
	DROP COLUMN "pages",
	DROP COLUMN "paper_no",
	DROP COLUMN "note";--> statement-breakpoint
ALTER TABLE "versions"
	DROP COLUMN "uploaded_by",
	DROP COLUMN "layout",
	DROP COLUMN "suggested_document_id",
	DROP COLUMN "header";--> statement-breakpoint
CREATE TABLE "acm_papers" (
	"doi" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"venue" text NOT NULL,
	"year" integer,
	"pages" integer NOT NULL,
	"fetched_at" text NOT NULL
);
