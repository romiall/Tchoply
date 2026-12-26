-- Tchoply — Migration initiale J0 (EP-01 : US-01.02 & US-01.03)
-- Stratégie expand/contract : création des tables socles techniques par instance dédiée.

CREATE TYPE "OutboxStatus" AS ENUM ('pending', 'processing', 'published', 'failed');
CREATE TYPE "IdempotencyStatus" AS ENUM ('in_progress', 'completed', 'failed');
CREATE TYPE "AuditActorType" AS ENUM ('user', 'system', 'worker', 'integration', 'ai');
CREATE TYPE "MediaCategory" AS ENUM ('product', 'whatsapp', 'delivery_proof', 'expense', 'import_file', 'export_file');
CREATE TYPE "MediaAssetStatus" AS ENUM ('pending_upload', 'ready', 'expired', 'deleted');

CREATE TABLE "outbox_event" (
    "id" UUID NOT NULL,
    "aggregate_type" VARCHAR(80) NOT NULL,
    "aggregate_id" VARCHAR(128) NOT NULL,
    "event_type" VARCHAR(120) NOT NULL,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "payload" JSONB NOT NULL,
    "correlation_id" VARCHAR(128) NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),

    CONSTRAINT "outbox_event_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "idempotency_record" (
    "id" UUID NOT NULL,
    "scope" VARCHAR(120) NOT NULL,
    "idempotency_key" VARCHAR(160) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "status" "IdempotencyStatus" NOT NULL DEFAULT 'in_progress',
    "response_status" INTEGER,
    "response_body" JSONB,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_record_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_event" (
    "id" UUID NOT NULL,
    "actor_type" "AuditActorType" NOT NULL,
    "actor_id" VARCHAR(128),
    "action" VARCHAR(120) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" VARCHAR(128) NOT NULL,
    "before_state" JSONB,
    "after_state" JSONB,
    "reason" VARCHAR(500),
    "correlation_id" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "media_asset" (
    "id" UUID NOT NULL,
    "object_key" VARCHAR(255) NOT NULL,
    "original_filename" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(120) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "category" "MediaCategory" NOT NULL,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'ready',
    "owner_entity_type" VARCHAR(80),
    "owner_entity_id" VARCHAR(128),
    "uploaded_by_id" VARCHAR(128),
    "retention_until" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_asset_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_outbox_event_status_next_attempt" ON "outbox_event"("status", "next_attempt_at");
CREATE INDEX "idx_outbox_event_aggregate" ON "outbox_event"("aggregate_type", "aggregate_id");

CREATE UNIQUE INDEX "uq_idempotency_scope_key" ON "idempotency_record"("scope", "idempotency_key");
CREATE INDEX "idx_idempotency_expires_at" ON "idempotency_record"("expires_at");

CREATE INDEX "idx_audit_event_entity" ON "audit_event"("entity_type", "entity_id");
CREATE INDEX "idx_audit_event_created_at" ON "audit_event"("created_at");
CREATE INDEX "idx_audit_event_correlation" ON "audit_event"("correlation_id");

CREATE UNIQUE INDEX "media_asset_object_key_key" ON "media_asset"("object_key");
CREATE INDEX "idx_media_asset_owner" ON "media_asset"("owner_entity_type", "owner_entity_id");
CREATE INDEX "idx_media_asset_category_status" ON "media_asset"("category", "status");
CREATE INDEX "idx_media_asset_retention" ON "media_asset"("retention_until");
