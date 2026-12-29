-- Tchoply — Migration Phase 2 (ADR-0012 : Achats/Fournisseurs, Transferts Multi-Entrepôts, Multi-Devises, Omnicanal)
-- Migration 100 % additive (Expand) : zéro rupture sur les instances v1.0.0 existantes.

ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'purchase_receipt';
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'transfer_out';
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'transfer_in';

ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'facebook_messenger';
ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'instagram_dm';

CREATE TYPE "PurchaseOrderStatus" AS ENUM ('draft', 'ordered', 'partially_received', 'received', 'cancelled');
CREATE TYPE "StockTransferStatus" AS ENUM ('draft', 'in_transit', 'received', 'cancelled');

CREATE TABLE "supplier" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "contact_name" VARCHAR(160),
    "phone" VARCHAR(40),
    "email" VARCHAR(180),
    "address" VARCHAR(300),
    "currency_code" CHAR(3) NOT NULL DEFAULT 'XXX',
    "payment_terms_days" INTEGER NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "supplier_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "supplier_code_key" ON "supplier"("code");
CREATE INDEX "idx_supplier_status_name" ON "supplier"("status", "name");

CREATE TABLE "purchase_order" (
    "id" UUID NOT NULL,
    "po_number" VARCHAR(64) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "destination_location_id" UUID NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'draft',
    "currency_code" CHAR(3) NOT NULL,
    "currency_exponent" INTEGER NOT NULL DEFAULT 0,
    "exchange_rate_to_base" DECIMAL(18,6) NOT NULL DEFAULT 1,
    "subtotal_minor" INTEGER NOT NULL DEFAULT 0,
    "total_minor" INTEGER NOT NULL DEFAULT 0,
    "expected_delivery_at" TIMESTAMPTZ(6),
    "ordered_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "notes" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "purchase_order_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "purchase_order_po_number_key" ON "purchase_order"("po_number");
CREATE INDEX "idx_purchase_order_status" ON "purchase_order"("status", "created_at");
CREATE INDEX "idx_purchase_order_supplier" ON "purchase_order"("supplier_id");

CREATE TABLE "purchase_order_line" (
    "id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "sku_snapshot" VARCHAR(80) NOT NULL,
    "product_name_snapshot" VARCHAR(200) NOT NULL,
    "ordered_qty" DECIMAL(14,3) NOT NULL,
    "received_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unit_cost_minor" INTEGER NOT NULL,
    "line_total_minor" INTEGER NOT NULL,
    CONSTRAINT "purchase_order_line_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_po_line_po" ON "purchase_order_line"("purchase_order_id");

CREATE TABLE "stock_transfer" (
    "id" UUID NOT NULL,
    "transfer_number" VARCHAR(64) NOT NULL,
    "source_location_id" UUID NOT NULL,
    "destination_location_id" UUID NOT NULL,
    "status" "StockTransferStatus" NOT NULL DEFAULT 'draft',
    "reason" VARCHAR(300) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "dispatched_by_id" UUID,
    "dispatched_at" TIMESTAMPTZ(6),
    "received_by_id" UUID,
    "received_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "stock_transfer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stock_transfer_transfer_number_key" ON "stock_transfer"("transfer_number");
CREATE INDEX "idx_stock_transfer_status" ON "stock_transfer"("status", "created_at");

CREATE TABLE "stock_transfer_line" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    CONSTRAINT "stock_transfer_line_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_stock_transfer_line_transfer" ON "stock_transfer_line"("transfer_id");

CREATE TABLE "instance_currency" (
    "id" UUID NOT NULL,
    "currency_code" CHAR(3) NOT NULL,
    "symbol" VARCHAR(12) NOT NULL,
    "exponent" INTEGER NOT NULL DEFAULT 2,
    "is_base" BOOLEAN NOT NULL DEFAULT false,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "instance_currency_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "instance_currency_currency_code_key" ON "instance_currency"("currency_code");

CREATE TABLE "currency_rate" (
    "id" UUID NOT NULL,
    "base_currency_code" CHAR(3) NOT NULL,
    "quote_currency_code" CHAR(3) NOT NULL,
    "rate_decimal" DECIMAL(18,6) NOT NULL,
    "effective_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" VARCHAR(64) NOT NULL DEFAULT 'manual',
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "currency_rate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_currency_rate_pair_date" ON "currency_rate"("base_currency_code", "quote_currency_code", "effective_at");

ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "purchase_order_line" ADD CONSTRAINT "purchase_order_line_purchase_order_id_fkey"
    FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "stock_transfer_line" ADD CONSTRAINT "stock_transfer_line_transfer_id_fkey"
    FOREIGN KEY ("transfer_id") REFERENCES "stock_transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
