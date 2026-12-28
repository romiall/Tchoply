-- Jalon J5 (V1 Extended activable par instance : EP-14 Campagnes & Devis, EP-15 Dépenses)

CREATE TYPE "CampaignStatus" AS ENUM ('draft', 'audience_ready', 'pending_approval', 'approved', 'sending', 'completed', 'paused', 'cancelled');
CREATE TYPE "CampaignRecipientStatus" AS ENUM ('pending', 'sent', 'skipped_opt_out', 'skipped_error', 'failed');
CREATE TYPE "QuoteStatus" AS ENUM ('draft', 'sent', 'accepted', 'expired', 'converted', 'cancelled');
CREATE TYPE "ExpenseStatus" AS ENUM ('draft', 'validated', 'compensated');

CREATE TABLE "campaign" (
  "id" UUID NOT NULL,
  "code" VARCHAR(80) NOT NULL,
  "name" VARCHAR(180) NOT NULL,
  "template_name" VARCHAR(128) NOT NULL,
  "template_language" VARCHAR(16) NOT NULL DEFAULT 'fr',
  "audience_filter" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status" "CampaignStatus" NOT NULL DEFAULT 'draft',
  "revision" INTEGER NOT NULL DEFAULT 1,
  "approved_revision" INTEGER,
  "approved_by_id" UUID,
  "approved_at" TIMESTAMPTZ(6),
  "scheduled_at" TIMESTAMPTZ(6),
  "started_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaign_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "campaign_code_key" ON "campaign"("code");
CREATE INDEX "idx_campaign_status_created" ON "campaign"("status", "created_at");

CREATE TABLE "campaign_recipient" (
  "id" UUID NOT NULL,
  "campaign_id" UUID NOT NULL,
  "contact_id" UUID NOT NULL,
  "status" "CampaignRecipientStatus" NOT NULL DEFAULT 'pending',
  "consent_snapshot" "ConsentStatus" NOT NULL DEFAULT 'unknown',
  "skip_or_error_reason" VARCHAR(300),
  "external_message_id" VARCHAR(180),
  "sent_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaign_recipient_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "campaign_recipient_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "campaign_recipient_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_campaign_recipient_contact" ON "campaign_recipient"("campaign_id", "contact_id");
CREATE INDEX "idx_campaign_recipient_status" ON "campaign_recipient"("campaign_id", "status");

CREATE TABLE "quote" (
  "id" UUID NOT NULL,
  "quote_number" VARCHAR(64) NOT NULL,
  "contact_id" UUID NOT NULL,
  "conversation_id" UUID,
  "assigned_to_id" UUID,
  "status" "QuoteStatus" NOT NULL DEFAULT 'draft',
  "valid_until" TIMESTAMPTZ(6) NOT NULL,
  "currency_code" CHAR(3) NOT NULL,
  "currency_exponent" INTEGER NOT NULL DEFAULT 0,
  "subtotal_minor" INTEGER NOT NULL DEFAULT 0,
  "discount_minor" INTEGER NOT NULL DEFAULT 0,
  "delivery_fee_minor" INTEGER NOT NULL DEFAULT 0,
  "total_minor" INTEGER NOT NULL DEFAULT 0,
  "delivery_zone_id" UUID,
  "delivery_address" VARCHAR(300),
  "notes" VARCHAR(500),
  "converted_order_id" UUID,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "quote_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quote_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "quote_quote_number_key" ON "quote"("quote_number");
CREATE INDEX "idx_quote_status_valid" ON "quote"("status", "valid_until");
CREATE INDEX "idx_quote_contact" ON "quote"("contact_id");

CREATE TABLE "quote_line" (
  "id" UUID NOT NULL,
  "quote_id" UUID NOT NULL,
  "variant_id" UUID NOT NULL,
  "location_id" UUID,
  "sku_snapshot" VARCHAR(80) NOT NULL,
  "product_name_snapshot" VARCHAR(200) NOT NULL,
  "quantity" DECIMAL(14,3) NOT NULL,
  "unit_price_minor" INTEGER NOT NULL,
  "price_type_snapshot" "ProductPriceType" NOT NULL DEFAULT 'sale',
  "discount_minor" INTEGER NOT NULL DEFAULT 0,
  "line_total_minor" INTEGER NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "quote_line_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "quote_line_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quote"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_quote_line_quote" ON "quote_line"("quote_id");

CREATE TABLE "expense" (
  "id" UUID NOT NULL,
  "category" VARCHAR(80) NOT NULL,
  "label" VARCHAR(200) NOT NULL,
  "amount_minor" INTEGER NOT NULL CHECK ("amount_minor" > 0),
  "currency_code" CHAR(3) NOT NULL,
  "currency_exponent" INTEGER NOT NULL DEFAULT 0,
  "expense_date" TIMESTAMPTZ(6) NOT NULL,
  "proof_media_asset_id" UUID,
  "status" "ExpenseStatus" NOT NULL DEFAULT 'draft',
  "reason" VARCHAR(500),
  "created_by_id" UUID NOT NULL,
  "validated_by_id" UUID,
  "validated_at" TIMESTAMPTZ(6),
  "compensated_by_id" UUID,
  "compensated_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expense_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_expense_status_date" ON "expense"("status", "expense_date");
CREATE INDEX "idx_expense_category" ON "expense"("category");
