-- Tchoply — Migration Suite Entreprise Phase 2 (ADR-0013 — v2.0.0)
-- 100 % additive (Expand) : 12 nouvelles tables, zéro rupture sur v1.x existant.

CREATE TYPE "InstanceTier" AS ENUM ('standard', 'ha');
CREATE TYPE "ManagedInstanceHealth" AS ENUM ('healthy', 'degraded', 'unreachable', 'provisioning');
CREATE TYPE "LicenseStatus" AS ENUM ('trial', 'active', 'suspended', 'expired');
CREATE TYPE "RolloutJobStatus" AS ENUM ('planned', 'running', 'succeeded', 'rolled_back', 'failed');
CREATE TYPE "PaymentGatewayProvider" AS ENUM ('generic_webhook', 'stripe', 'paystack', 'flutterwave', 'cinetpay', 'stub');
CREATE TYPE "PaymentLinkStatus" AS ENUM ('pending', 'paid', 'expired', 'failed', 'cancelled');
CREATE TYPE "DeliveryRouteStatus" AS ENUM ('draft', 'optimized', 'dispatched', 'completed', 'cancelled');
CREATE TYPE "LedgerAccountClass" AS ENUM ('asset', 'liability', 'equity', 'revenue', 'expense');
CREATE TYPE "NormalBalanceSide" AS ENUM ('debit', 'credit');
CREATE TYPE "JournalEntryStatus" AS ENUM ('draft', 'posted', 'reversed');
CREATE TYPE "ExtensionDeliveryStatus" AS ENUM ('delivered', 'failed');

CREATE TABLE "managed_instance" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "company_display_name" VARCHAR(180) NOT NULL,
    "domain" VARCHAR(255) NOT NULL,
    "tier" "InstanceTier" NOT NULL DEFAULT 'standard',
    "current_release_tag" VARCHAR(32) NOT NULL,
    "target_release_tag" VARCHAR(32),
    "health_status" "ManagedInstanceHealth" NOT NULL DEFAULT 'provisioning',
    "license_status" "LicenseStatus" NOT NULL DEFAULT 'active',
    "license_expires_at" TIMESTAMPTZ(6),
    "enabled_modules_snapshot" JSONB NOT NULL DEFAULT '[]',
    "last_heartbeat_at" TIMESTAMPTZ(6),
    "last_latency_ms" INTEGER,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "managed_instance_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "managed_instance_code_key" ON "managed_instance"("code");
CREATE UNIQUE INDEX "managed_instance_domain_key" ON "managed_instance"("domain");
CREATE INDEX "idx_managed_instance_status" ON "managed_instance"("license_status", "health_status");

CREATE TABLE "instance_rollout_job" (
    "id" UUID NOT NULL,
    "instance_id" UUID NOT NULL,
    "from_tag" VARCHAR(32) NOT NULL,
    "to_tag" VARCHAR(32) NOT NULL,
    "status" "RolloutJobStatus" NOT NULL DEFAULT 'planned',
    "started_by_id" UUID,
    "log_summary" VARCHAR(1000),
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    CONSTRAINT "instance_rollout_job_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_rollout_instance_date" ON "instance_rollout_job"("instance_id", "started_at");
ALTER TABLE "instance_rollout_job" ADD CONSTRAINT "instance_rollout_job_instance_id_fkey"
    FOREIGN KEY ("instance_id") REFERENCES "managed_instance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "payment_gateway_config" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "provider" "PaymentGatewayProvider" NOT NULL,
    "display_name" VARCHAR(140) NOT NULL,
    "api_base_url" VARCHAR(300),
    "secret_ref" VARCHAR(128) NOT NULL,
    "webhook_secret_ref" VARCHAR(128) NOT NULL,
    "supported_currencies" JSONB NOT NULL DEFAULT '[]',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "payment_gateway_config_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_gateway_config_code_key" ON "payment_gateway_config"("code");

CREATE TABLE "payment_link" (
    "id" UUID NOT NULL,
    "token" VARCHAR(80) NOT NULL,
    "order_id" UUID NOT NULL,
    "gateway_config_id" UUID NOT NULL,
    "provider_ref" VARCHAR(180),
    "checkout_url" VARCHAR(500) NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "status" "PaymentLinkStatus" NOT NULL DEFAULT 'pending',
    "payment_id" UUID,
    "raw_provider_status" VARCHAR(80),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "paid_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "payment_link_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_link_token_key" ON "payment_link"("token");
CREATE UNIQUE INDEX "payment_link_provider_ref_key" ON "payment_link"("provider_ref");
CREATE INDEX "idx_payment_link_order" ON "payment_link"("order_id", "status");
ALTER TABLE "payment_link" ADD CONSTRAINT "payment_link_gateway_config_id_fkey"
    FOREIGN KEY ("gateway_config_id") REFERENCES "payment_gateway_config"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ad_campaign_spend" (
    "id" UUID NOT NULL,
    "source_code" VARCHAR(64) NOT NULL,
    "external_campaign_id" VARCHAR(128) NOT NULL,
    "campaign_name" VARCHAR(180) NOT NULL,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "spend_minor" INTEGER NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "notes" VARCHAR(400),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ad_campaign_spend_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_ad_spend_source_period" ON "ad_campaign_spend"("source_code", "period_start");

CREATE TABLE "delivery_route" (
    "id" UUID NOT NULL,
    "route_number" VARCHAR(64) NOT NULL,
    "courier_user_id" UUID,
    "planned_date" TIMESTAMPTZ(6) NOT NULL,
    "status" "DeliveryRouteStatus" NOT NULL DEFAULT 'draft',
    "depot_lat" DECIMAL(10,6) NOT NULL,
    "depot_lng" DECIMAL(10,6) NOT NULL,
    "total_distance_km" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "estimated_duration_min" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "delivery_route_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "delivery_route_route_number_key" ON "delivery_route"("route_number");
CREATE INDEX "idx_delivery_route_date_status" ON "delivery_route"("planned_date", "status");

CREATE TABLE "delivery_route_stop" (
    "id" UUID NOT NULL,
    "route_id" UUID NOT NULL,
    "mission_id" UUID NOT NULL,
    "sequence_order" INTEGER NOT NULL,
    "latitude" DECIMAL(10,6) NOT NULL,
    "longitude" DECIMAL(10,6) NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "distance_from_prev_km" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "eta_minutes_from_start" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "delivery_route_stop_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "uq_route_stop_mission" ON "delivery_route_stop"("route_id", "mission_id");
CREATE INDEX "idx_route_stop_order" ON "delivery_route_stop"("route_id", "sequence_order");
ALTER TABLE "delivery_route_stop" ADD CONSTRAINT "delivery_route_stop_route_id_fkey"
    FOREIGN KEY ("route_id") REFERENCES "delivery_route"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ledger_account" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "label" VARCHAR(180) NOT NULL,
    "account_class" "LedgerAccountClass" NOT NULL,
    "normal_side" "NormalBalanceSide" NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ledger_account_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ledger_account_code_key" ON "ledger_account"("code");
CREATE INDEX "idx_ledger_account_class" ON "ledger_account"("account_class", "code");

CREATE TABLE "accounting_journal_entry" (
    "id" UUID NOT NULL,
    "entry_number" VARCHAR(64) NOT NULL,
    "journal_code" VARCHAR(16) NOT NULL,
    "entry_date" TIMESTAMPTZ(6) NOT NULL,
    "reference" VARCHAR(128) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "status" "JournalEntryStatus" NOT NULL DEFAULT 'draft',
    "source_type" VARCHAR(64),
    "source_id" VARCHAR(128),
    "reversed_by_entry_id" UUID,
    "posted_at" TIMESTAMPTZ(6),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "accounting_journal_entry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "accounting_journal_entry_entry_number_key" ON "accounting_journal_entry"("entry_number");
CREATE INDEX "idx_journal_entry_date" ON "accounting_journal_entry"("journal_code", "entry_date");
CREATE INDEX "idx_journal_entry_status" ON "accounting_journal_entry"("status");

CREATE TABLE "accounting_journal_line" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "label" VARCHAR(240) NOT NULL,
    "debit_minor" INTEGER NOT NULL DEFAULT 0,
    "credit_minor" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "accounting_journal_line_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_journal_line_entry" ON "accounting_journal_line"("entry_id");
CREATE INDEX "idx_journal_line_account" ON "accounting_journal_line"("account_id");
ALTER TABLE "accounting_journal_line" ADD CONSTRAINT "accounting_journal_line_entry_id_fkey"
    FOREIGN KEY ("entry_id") REFERENCES "accounting_journal_entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "accounting_journal_line" ADD CONSTRAINT "accounting_journal_line_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "ledger_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "installed_extension" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "version" VARCHAR(32) NOT NULL,
    "category" VARCHAR(64) NOT NULL,
    "description" VARCHAR(400) NOT NULL,
    "webhook_url" VARCHAR(500),
    "webhook_secret_ref" VARCHAR(128),
    "subscribed_events" JSONB NOT NULL DEFAULT '[]',
    "granted_scopes" JSONB NOT NULL DEFAULT '[]',
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "installed_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "installed_extension_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "installed_extension_slug_key" ON "installed_extension"("slug");

CREATE TABLE "extension_webhook_delivery" (
    "id" UUID NOT NULL,
    "extension_id" UUID NOT NULL,
    "outbox_event_id" VARCHAR(128),
    "event_type" VARCHAR(120) NOT NULL,
    "target_url" VARCHAR(500) NOT NULL,
    "http_status" INTEGER,
    "status" "ExtensionDeliveryStatus" NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 1,
    "response_snippet" VARCHAR(400),
    "delivered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "extension_webhook_delivery_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_ext_delivery_ext_date" ON "extension_webhook_delivery"("extension_id", "delivered_at");
ALTER TABLE "extension_webhook_delivery" ADD CONSTRAINT "extension_webhook_delivery_extension_id_fkey"
    FOREIGN KEY ("extension_id") REFERENCES "installed_extension"("id") ON DELETE CASCADE ON UPDATE CASCADE;
