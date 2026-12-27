-- Tchoply — Migration J1 (EP-02 Auth/Sessions/RBAC/Settings, EP-03 Catalogue/Tarifs, EP-04 Stocks/Inventaires)
-- Stratégie expand/contract : ajout non destructif de 27 tables métier et contraintes d'intégrité.

CREATE TYPE "UserStatus" AS ENUM ('active', 'disabled');
CREATE TYPE "RecordStatus" AS ENUM ('active', 'archived');
CREATE TYPE "PermissionScope" AS ENUM ('all', 'assigned_only', 'own');
CREATE TYPE "ModuleTier" AS ENUM ('v1_core', 'v1_extended', 'phase_2');
CREATE TYPE "ModuleActivationOrigin" AS ENUM ('default_core', 'license', 'admin_toggle');
CREATE TYPE "NumberingPeriodFormat" AS ENUM ('none', 'YYYY', 'YYYYMM');
CREATE TYPE "PaymentMethodType" AS ENUM ('cash', 'mobile_transfer', 'bank_transfer', 'card', 'other');
CREATE TYPE "PipelineOutcomeCategory" AS ENUM ('open', 'won', 'lost');
CREATE TYPE "ProofType" AS ENUM ('photo', 'delivery_code', 'signature', 'comment');
CREATE TYPE "ProductPriceType" AS ENUM ('sale', 'promo', 'cost');
CREATE TYPE "ProductMediaUsage" AS ENUM ('gallery', 'thumbnail', 'datasheet');
CREATE TYPE "StockLocationType" AS ENUM ('warehouse', 'store', 'vehicle', 'other');
CREATE TYPE "StockMovementType" AS ENUM ('initial_entry', 'entry', 'exit', 'delivery_out', 'reservation', 'release', 'return_restock', 'loss', 'adjustment');
CREATE TYPE "ReservationStatus" AS ENUM ('active', 'consumed', 'released');
CREATE TYPE "InventoryCountStatus" AS ENUM ('draft', 'submitted', 'approved', 'rejected');

-- M01 : Identité, sessions PostgreSQL (ADR-0011) & RBAC
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "email" VARCHAR(180) NOT NULL,
    "full_name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(40),
    "password_hash" VARCHAR(255) NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'active',
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");
CREATE INDEX "idx_user_status" ON "user"("status");

CREATE TABLE "user_session" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "csrf_token_hash" CHAR(64) NOT NULL,
    "device_context" VARCHAR(255),
    "ip_address" VARCHAR(64),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revocation_reason" VARCHAR(255),
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_session_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "user_session_token_hash_key" ON "user_session"("token_hash");
CREATE INDEX "idx_user_session_user_revoked" ON "user_session"("user_id", "revoked_at");
CREATE INDEX "idx_user_session_expires_at" ON "user_session"("expires_at");

CREATE TABLE "role" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "description" VARCHAR(300),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "role_code_key" ON "role"("code");

CREATE TABLE "permission" (
    "id" UUID NOT NULL,
    "code" VARCHAR(120) NOT NULL,
    "module" VARCHAR(64) NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "scope" "PermissionScope" NOT NULL DEFAULT 'all',
    "description" VARCHAR(255),
    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "permission_code_key" ON "permission"("code");
CREATE INDEX "idx_permission_module_action" ON "permission"("module", "action");

CREATE TABLE "user_role" (
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_role_pkey" PRIMARY KEY ("user_id", "role_id"),
    CONSTRAINT "user_role_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "user_role_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "role_permission" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("role_id", "permission_id"),
    CONSTRAINT "role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "role_permission_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- M02 : Configuration d'instance & référentiels
CREATE TABLE "company_profile" (
    "id" UUID NOT NULL,
    "singleton_key" VARCHAR(32) NOT NULL DEFAULT 'default',
    "display_name" VARCHAR(160) NOT NULL,
    "legal_name" VARCHAR(200),
    "brand_accent_color" VARCHAR(16) NOT NULL DEFAULT '#1d4ed8',
    "logo_media_id" UUID,
    "address" VARCHAR(300),
    "country_code" CHAR(2) NOT NULL DEFAULT 'XX',
    "phone_dial_code" VARCHAR(8) NOT NULL DEFAULT '+000',
    "currency_code" CHAR(3) NOT NULL DEFAULT 'XXX',
    "currency_exponent" INTEGER NOT NULL DEFAULT 0,
    "currency_symbol" VARCHAR(12) NOT NULL DEFAULT '¤',
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "locale" VARCHAR(16) NOT NULL DEFAULT 'fr',
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "company_profile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "company_profile_singleton_key_key" ON "company_profile"("singleton_key");

CREATE TABLE "instance_setting" (
    "id" UUID NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "instance_setting_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "instance_setting_key_key" ON "instance_setting"("key");

CREATE TABLE "module_activation" (
    "id" UUID NOT NULL,
    "module_code" VARCHAR(32) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "tier" "ModuleTier" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT false,
    "origin" "ModuleActivationOrigin" NOT NULL DEFAULT 'default_core',
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "module_activation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "module_activation_module_code_key" ON "module_activation"("module_code");

CREATE TABLE "numbering_rule" (
    "id" UUID NOT NULL,
    "document_type" VARCHAR(64) NOT NULL,
    "prefix" VARCHAR(24) NOT NULL,
    "period_format" "NumberingPeriodFormat" NOT NULL DEFAULT 'YYYY',
    "current_period" VARCHAR(16),
    "next_number" INTEGER NOT NULL DEFAULT 1,
    "pad_length" INTEGER NOT NULL DEFAULT 6,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "numbering_rule_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "numbering_rule_document_type_key" ON "numbering_rule"("document_type");

CREATE TABLE "delivery_zone" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "parent_id" UUID,
    "default_fee_minor" INTEGER NOT NULL DEFAULT 0,
    "currency_code" CHAR(3) NOT NULL DEFAULT 'XXX',
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "delivery_zone_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "delivery_zone_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "delivery_zone"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "delivery_zone_code_key" ON "delivery_zone"("code");
CREATE INDEX "idx_delivery_zone_status" ON "delivery_zone"("status");

CREATE TABLE "payment_method" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "method_type" "PaymentMethodType" NOT NULL,
    "requires_verification" BOOLEAN NOT NULL DEFAULT true,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "payment_method_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_method_code_key" ON "payment_method"("code");

CREATE TABLE "pipeline_stage" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "outcome_category" "PipelineOutcomeCategory" NOT NULL DEFAULT 'open',
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    CONSTRAINT "pipeline_stage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "pipeline_stage_code_key" ON "pipeline_stage"("code");

CREATE TABLE "delivery_status_definition" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_terminal" BOOLEAN NOT NULL DEFAULT false,
    "allowed_next_codes" JSONB NOT NULL,
    CONSTRAINT "delivery_status_definition_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "delivery_status_definition_code_key" ON "delivery_status_definition"("code");

CREATE TABLE "proof_requirement" (
    "id" UUID NOT NULL,
    "proof_type" "ProofType" NOT NULL,
    "required_on_status" VARCHAR(32) NOT NULL DEFAULT 'delivered',
    "scope" VARCHAR(64) NOT NULL DEFAULT 'all',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "proof_requirement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "uq_proof_requirement" ON "proof_requirement"("proof_type", "required_on_status", "scope");

-- M04 : Catalogue & Tarifs
CREATE TABLE "product_category" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(140) NOT NULL,
    "parent_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "product_category_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_category_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "product_category"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "product_category_code_key" ON "product_category"("code");
CREATE INDEX "idx_product_category_status" ON "product_category"("status");

CREATE TABLE "product" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(80) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "category_id" UUID,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "product_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "product_category"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "product_reference_key" ON "product"("reference");
CREATE INDEX "idx_product_status_name" ON "product"("status", "name");
CREATE INDEX "idx_product_category" ON "product"("category_id");

CREATE TABLE "product_variant" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sku" VARCHAR(80) NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "unit_code" VARCHAR(24) NOT NULL DEFAULT 'unit',
    "is_indivisible" BOOLEAN NOT NULL DEFAULT true,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "low_stock_threshold" DECIMAL(14,3),
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "product_variant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_variant_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "product_variant_sku_key" ON "product_variant"("sku");
CREATE INDEX "idx_product_variant_product_status" ON "product_variant"("product_id", "status");

CREATE TABLE "product_price" (
    "id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "price_type" "ProductPriceType" NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "currency_exponent" INTEGER NOT NULL DEFAULT 0,
    "valid_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "valid_to" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_price_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_price_amount_non_negative" CHECK ("amount_minor" >= 0),
    CONSTRAINT "product_price_valid_range" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from"),
    CONSTRAINT "product_price_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_product_price_lookup" ON "product_price"("variant_id", "price_type", "valid_from", "valid_to");

CREATE TABLE "product_media" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "media_asset_id" UUID NOT NULL,
    "usage" "ProductMediaUsage" NOT NULL DEFAULT 'gallery',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_media_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "idx_product_media_product" ON "product_media"("product_id", "sort_order");

-- M05 : Stocks append-only, réservations & inventaires (ADR-0009)
CREATE TABLE "stock_location" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "label" VARCHAR(140) NOT NULL,
    "location_type" "StockLocationType" NOT NULL DEFAULT 'warehouse',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "delivery_zone_id" UUID,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "stock_location_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_location_delivery_zone_id_fkey" FOREIGN KEY ("delivery_zone_id") REFERENCES "delivery_zone"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "stock_location_code_key" ON "stock_location"("code");

CREATE TABLE "stock_balance" (
    "id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "physical_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "stock_balance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_balance_reserved_non_negative" CHECK ("reserved_qty" >= 0),
    CONSTRAINT "stock_balance_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_balance_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_stock_balance_variant_location" ON "stock_balance"("variant_id", "location_id");
CREATE INDEX "idx_stock_balance_location" ON "stock_balance"("location_id");

CREATE TABLE "stock_movement" (
    "id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "movement_type" "StockMovementType" NOT NULL,
    "delta_physical" DECIMAL(14,3) NOT NULL,
    "delta_reserved" DECIMAL(14,3) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "source_type" VARCHAR(64),
    "source_id" VARCHAR(128),
    "idempotency_key" VARCHAR(160),
    "actor_id" UUID,
    "correlation_id" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_movement_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_movement_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "stock_movement_idempotency_key_key" ON "stock_movement"("idempotency_key");
CREATE INDEX "idx_stock_movement_variant_location" ON "stock_movement"("variant_id", "location_id", "created_at");
CREATE INDEX "idx_stock_movement_source" ON "stock_movement"("source_type", "source_id");

CREATE TABLE "stock_reservation" (
    "id" UUID NOT NULL,
    "order_id" VARCHAR(128) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'active',
    "is_backorder_override" BOOLEAN NOT NULL DEFAULT false,
    "override_reason" VARCHAR(500),
    "override_approved_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "stock_reservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_stock_reservation_order_status" ON "stock_reservation"("order_id", "status");

CREATE TABLE "reservation_line" (
    "id" UUID NOT NULL,
    "reservation_id" UUID NOT NULL,
    "order_line_id" VARCHAR(128) NOT NULL,
    "variant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'active',
    CONSTRAINT "reservation_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "reservation_line_qty_positive" CHECK ("quantity" > 0),
    CONSTRAINT "reservation_line_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "stock_reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "reservation_line_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "reservation_line_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_reservation_line_allocation" ON "reservation_line"("reservation_id", "order_line_id", "variant_id", "location_id");

CREATE TABLE "inventory_count" (
    "id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "reference" VARCHAR(64) NOT NULL,
    "status" "InventoryCountStatus" NOT NULL DEFAULT 'draft',
    "notes" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "submitted_at" TIMESTAMPTZ(6),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "rejection_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "inventory_count_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "inventory_count_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "inventory_count_reference_key" ON "inventory_count"("reference");
CREATE INDEX "idx_inventory_count_location_status" ON "inventory_count"("location_id", "status");

CREATE TABLE "inventory_count_line" (
    "id" UUID NOT NULL,
    "inventory_count_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "system_qty" DECIMAL(14,3) NOT NULL,
    "counted_qty" DECIMAL(14,3) NOT NULL,
    "discrepancy_qty" DECIMAL(14,3) NOT NULL,
    "reason" VARCHAR(300),
    CONSTRAINT "inventory_count_line_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "inventory_count_line_inventory_count_id_fkey" FOREIGN KEY ("inventory_count_id") REFERENCES "inventory_count"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "inventory_count_line_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_inventory_count_line_variant" ON "inventory_count_line"("inventory_count_id", "variant_id");
