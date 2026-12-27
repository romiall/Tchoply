-- Tchoply — Migration J2 (EP-05 CRM/Consentements/Fusion & EP-06 Commandes/Retours)
-- Stratégie expand/contract : ajout de 18 tables métier sans rupture des tables J0/J1.

CREATE TYPE "ContactType" AS ENUM ('individual', 'business');
CREATE TYPE "ContactLifecycleStatus" AS ENUM ('prospect', 'customer', 'archived');
CREATE TYPE "ContactIdentityType" AS ENUM ('phone', 'whatsapp', 'email', 'social');
CREATE TYPE "OpportunityStatus" AS ENUM ('open', 'won', 'lost');
CREATE TYPE "FollowUpStatus" AS ENUM ('pending', 'completed', 'cancelled');
CREATE TYPE "CommunicationChannel" AS ENUM ('whatsapp', 'sms', 'email', 'other');
CREATE TYPE "ConsentPurpose" AS ENUM ('transactional', 'marketing', 'followup');
CREATE TYPE "ConsentStatus" AS ENUM ('unknown', 'opt_in', 'opt_out');
CREATE TYPE "OrderStatus" AS ENUM ('draft', 'awaiting_confirmation', 'confirmed', 'preparing', 'ready', 'in_delivery', 'delivery_issue', 'delivered', 'cancelled');
CREATE TYPE "OrderReturnStatus" AS ENUM ('none', 'partial', 'full');
CREATE TYPE "ReturnWorkflowStatus" AS ENUM ('requested', 'inspected', 'restocked', 'rejected');
CREATE TYPE "ReturnItemCondition" AS ENUM ('resellable', 'damaged', 'defective');

-- M03 : CRM, Opportunités, Consentements & Fusion
CREATE TABLE "contact" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(180) NOT NULL,
    "contact_type" "ContactType" NOT NULL DEFAULT 'individual',
    "lifecycle_status" "ContactLifecycleStatus" NOT NULL DEFAULT 'prospect',
    "assigned_to_id" UUID,
    "custom_fields" JSONB NOT NULL DEFAULT '{}',
    "merged_into_contact_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "contact_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_contact_status_assignee" ON "contact"("lifecycle_status", "assigned_to_id");
CREATE INDEX "idx_contact_full_name" ON "contact"("full_name");

CREATE TABLE "contact_identity" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "identity_type" "ContactIdentityType" NOT NULL,
    "raw_value" VARCHAR(180) NOT NULL,
    "normalized_value" VARCHAR(180) NOT NULL,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_identity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "contact_identity_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_contact_identity_lookup" ON "contact_identity"("identity_type", "normalized_value");
CREATE INDEX "idx_contact_identity_contact" ON "contact_identity"("contact_id");

CREATE TABLE "acquisition_source" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "channel" VARCHAR(48) NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    CONSTRAINT "acquisition_source_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "acquisition_source_code_key" ON "acquisition_source"("code");

CREATE TABLE "contact_source_event" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "acquisition_source_id" UUID NOT NULL,
    "origin_type" VARCHAR(64) NOT NULL,
    "external_ref" VARCHAR(160),
    "recorded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_source_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "contact_source_event_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contact_source_event_acquisition_source_id_fkey" FOREIGN KEY ("acquisition_source_id") REFERENCES "acquisition_source"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "idx_contact_source_event_contact" ON "contact_source_event"("contact_id");

CREATE TABLE "opportunity" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "stage_code" VARCHAR(64) NOT NULL,
    "assigned_to_id" UUID,
    "estimated_value_minor" INTEGER NOT NULL DEFAULT 0,
    "currency_code" CHAR(3) NOT NULL DEFAULT 'XXX',
    "status" "OpportunityStatus" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "opportunity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "opportunity_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_opportunity_contact_status" ON "opportunity"("contact_id", "status");
CREATE INDEX "idx_opportunity_stage_assignee" ON "opportunity"("stage_code", "assigned_to_id");

CREATE TABLE "opportunity_stage_history" (
    "id" UUID NOT NULL,
    "opportunity_id" UUID NOT NULL,
    "from_stage_code" VARCHAR(64),
    "to_stage_code" VARCHAR(64) NOT NULL,
    "actor_id" UUID,
    "reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "opportunity_stage_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "opportunity_stage_history_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_opportunity_stage_history_opp" ON "opportunity_stage_history"("opportunity_id", "created_at");

CREATE TABLE "contact_assignment_history" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "opportunity_id" UUID,
    "previous_assignee_id" UUID,
    "new_assignee_id" UUID,
    "actor_id" UUID,
    "reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_assignment_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "contact_assignment_history_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_contact_assignment_history_contact" ON "contact_assignment_history"("contact_id", "created_at");

CREATE TABLE "contact_note" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "is_internal" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_note_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "contact_note_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_contact_note_contact" ON "contact_note"("contact_id", "created_at");

CREATE TABLE "follow_up" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "opportunity_id" UUID,
    "assigned_to_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "FollowUpStatus" NOT NULL DEFAULT 'pending',
    "channel" VARCHAR(32) NOT NULL DEFAULT 'whatsapp',
    "notes" VARCHAR(500),
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "follow_up_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "follow_up_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "follow_up_opportunity_id_fkey" FOREIGN KEY ("opportunity_id") REFERENCES "opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "idx_follow_up_assignee_due" ON "follow_up"("assigned_to_id", "status", "due_at");

CREATE TABLE "contact_tag" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "tag" VARCHAR(64) NOT NULL,
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_tag_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "contact_tag_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_contact_tag" ON "contact_tag"("contact_id", "tag");

CREATE TABLE "contact_merge" (
    "id" UUID NOT NULL,
    "source_contact_id" UUID NOT NULL,
    "target_contact_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "merged_identities_count" INTEGER NOT NULL DEFAULT 0,
    "opt_out_preserved" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contact_merge_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_contact_merge_target" ON "contact_merge"("target_contact_id");

CREATE TABLE "communication_consent" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "channel" "CommunicationChannel" NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "status" "ConsentStatus" NOT NULL DEFAULT 'unknown',
    "source" VARCHAR(120) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "communication_consent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "communication_consent_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_communication_consent" ON "communication_consent"("contact_id", "channel", "purpose");

CREATE TABLE "consent_event" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "channel" "CommunicationChannel" NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "previous_status" "ConsentStatus",
    "new_status" "ConsentStatus" NOT NULL,
    "source" VARCHAR(120) NOT NULL,
    "actor_id" UUID,
    "reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "consent_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "consent_event_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_consent_event_contact" ON "consent_event"("contact_id", "created_at");

-- M06 : Commandes, Snapshots, Transitions & Retours Post-Livraison
CREATE TABLE "sales_order" (
    "id" UUID NOT NULL,
    "order_number" VARCHAR(64),
    "contact_id" UUID NOT NULL,
    "conversation_id" UUID,
    "assigned_to_id" UUID,
    "status" "OrderStatus" NOT NULL DEFAULT 'draft',
    "return_status" "OrderReturnStatus" NOT NULL DEFAULT 'none',
    "summary_revision" INTEGER NOT NULL DEFAULT 1,
    "currency_code" CHAR(3) NOT NULL,
    "currency_exponent" INTEGER NOT NULL DEFAULT 0,
    "subtotal_minor" INTEGER NOT NULL DEFAULT 0,
    "discount_minor" INTEGER NOT NULL DEFAULT 0,
    "delivery_fee_minor" INTEGER NOT NULL DEFAULT 0,
    "total_minor" INTEGER NOT NULL DEFAULT 0,
    "delivery_zone_id" UUID,
    "delivery_address" VARCHAR(300),
    "delivery_notes" VARCHAR(500),
    "is_backorder_override" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_at" TIMESTAMPTZ(6),
    "confirmed_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "sales_order_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sales_order_totals_non_negative" CHECK ("subtotal_minor" >= 0 AND "discount_minor" >= 0 AND "delivery_fee_minor" >= 0 AND "total_minor" >= 0),
    CONSTRAINT "sales_order_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "sales_order_order_number_key" ON "sales_order"("order_number");
CREATE INDEX "idx_sales_order_status_created" ON "sales_order"("status", "created_at");
CREATE INDEX "idx_sales_order_contact" ON "sales_order"("contact_id");
CREATE INDEX "idx_sales_order_assignee" ON "sales_order"("assigned_to_id");

CREATE TABLE "order_line" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "sku_snapshot" VARCHAR(80) NOT NULL,
    "product_name_snapshot" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "price_type_snapshot" "ProductPriceType" NOT NULL DEFAULT 'sale',
    "discount_minor" INTEGER NOT NULL DEFAULT 0,
    "line_total_minor" INTEGER NOT NULL,
    "unit_cost_minor_snapshot" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "order_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_line_qty_positive" CHECK ("quantity" > 0),
    CONSTRAINT "order_line_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_order_line_order" ON "order_line"("order_id");

CREATE TABLE "order_transition" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "from_status" "OrderStatus",
    "to_status" "OrderStatus" NOT NULL,
    "actor_type" "AuditActorType" NOT NULL DEFAULT 'user',
    "actor_id" UUID,
    "reason" VARCHAR(500),
    "summary_revision" INTEGER NOT NULL DEFAULT 1,
    "correlation_id" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_transition_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_transition_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_order_transition_order" ON "order_transition"("order_id", "created_at");

CREATE TABLE "order_return" (
    "id" UUID NOT NULL,
    "return_number" VARCHAR(64) NOT NULL,
    "order_id" UUID NOT NULL,
    "status" "ReturnWorkflowStatus" NOT NULL DEFAULT 'requested',
    "reason" VARCHAR(500) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "order_return_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_return_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "order_return_return_number_key" ON "order_return"("return_number");
CREATE INDEX "idx_order_return_order_status" ON "order_return"("order_id", "status");

CREATE TABLE "order_return_line" (
    "id" UUID NOT NULL,
    "order_return_id" UUID NOT NULL,
    "order_line_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "quantity_returned" DECIMAL(14,3) NOT NULL,
    "item_condition" "ReturnItemCondition" NOT NULL DEFAULT 'resellable',
    "restock_approved" BOOLEAN NOT NULL DEFAULT false,
    "stock_movement_id" UUID,
    CONSTRAINT "order_return_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_return_line_qty_positive" CHECK ("quantity_returned" > 0),
    CONSTRAINT "order_return_line_order_return_id_fkey" FOREIGN KEY ("order_return_id") REFERENCES "order_return"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "order_return_line_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_line"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "idx_order_return_line_return" ON "order_return_line"("order_return_id");
