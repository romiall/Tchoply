-- Jalon J4 (EP-11, EP-12, EP-13) : Livraisons & Sync PWA, Finances & Caisse, Imports Staging & Portabilité

CREATE TYPE "DeliveryMissionStatus" AS ENUM ('planned', 'assigned', 'in_transit', 'arrived', 'delivered', 'failed', 'rescheduled', 'cancelled');
CREATE TYPE "DeliveryProofType" AS ENUM ('photo', 'recipient_code', 'signature', 'note');
CREATE TYPE "DeliverySyncSource" AS ENUM ('online', 'offline_pwa');
CREATE TYPE "DeliveryConflictStatus" AS ENUM ('open', 'resolved');
CREATE TYPE "PaymentStatus" AS ENUM ('declared', 'verified', 'rejected', 'compensated');
CREATE TYPE "RefundStatus" AS ENUM ('requested', 'validated', 'rejected');
CREATE TYPE "CashRemittanceStatus" AS ENUM ('draft', 'submitted', 'under_review', 'validated', 'validated_with_discrepancy', 'rejected');
CREATE TYPE "CashDiscrepancyStatus" AS ENUM ('open', 'resolved');
CREATE TYPE "ImportTargetType" AS ENUM ('contacts', 'catalog', 'initial_stock');
CREATE TYPE "ImportBatchStatus" AS ENUM ('created', 'previewed', 'validated', 'processing', 'completed', 'completed_with_rejections', 'failed', 'cancelled');
CREATE TYPE "ImportRowStatus" AS ENUM ('staged', 'valid', 'invalid', 'imported', 'skipped', 'rejected');
CREATE TYPE "ExportJobStatus" AS ENUM ('queued', 'processing', 'completed', 'failed');

CREATE TABLE "delivery_mission" (
  "id" UUID NOT NULL,
  "mission_number" VARCHAR(64) NOT NULL,
  "order_id" UUID NOT NULL,
  "status" "DeliveryMissionStatus" NOT NULL DEFAULT 'planned',
  "courier_user_id" UUID,
  "delivery_zone_id" UUID,
  "delivery_address" VARCHAR(300),
  "required_proof_types" JSONB NOT NULL DEFAULT '["photo"]'::jsonb,
  "scheduled_at" TIMESTAMPTZ(6),
  "delivered_at" TIMESTAMPTZ(6),
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_mission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "delivery_mission_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "delivery_mission_mission_number_key" ON "delivery_mission"("mission_number");
CREATE INDEX "idx_delivery_mission_status_courier" ON "delivery_mission"("status", "courier_user_id");
CREATE INDEX "idx_delivery_mission_order" ON "delivery_mission"("order_id");

CREATE TABLE "delivery_mission_line" (
  "id" UUID NOT NULL,
  "mission_id" UUID NOT NULL,
  "order_line_id" UUID NOT NULL,
  "variant_id" UUID NOT NULL,
  "planned_qty" DECIMAL(14,3) NOT NULL,
  "delivered_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
  "refused_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
  CONSTRAINT "delivery_mission_line_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "delivery_mission_line_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "delivery_mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_delivery_mission_line_mission" ON "delivery_mission_line"("mission_id");

CREATE TABLE "mission_assignment_history" (
  "id" UUID NOT NULL,
  "mission_id" UUID NOT NULL,
  "previous_courier_id" UUID,
  "new_courier_id" UUID,
  "actor_id" UUID NOT NULL,
  "reason" VARCHAR(300),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mission_assignment_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mission_assignment_history_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "delivery_mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_mission_assign_history_mission" ON "mission_assignment_history"("mission_id", "created_at");

CREATE TABLE "mission_transition" (
  "id" UUID NOT NULL,
  "mission_id" UUID NOT NULL,
  "from_status" "DeliveryMissionStatus",
  "to_status" "DeliveryMissionStatus" NOT NULL,
  "actor_id" UUID NOT NULL,
  "source" "DeliverySyncSource" NOT NULL DEFAULT 'online',
  "client_operation_uuid" VARCHAR(128),
  "reason" VARCHAR(500),
  "correlation_id" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mission_transition_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "mission_transition_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "delivery_mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "mission_transition_client_operation_uuid_key" ON "mission_transition"("client_operation_uuid");
CREATE INDEX "idx_mission_transition_mission" ON "mission_transition"("mission_id", "created_at");

CREATE TABLE "delivery_proof" (
  "id" UUID NOT NULL,
  "mission_id" UUID NOT NULL,
  "proof_type" "DeliveryProofType" NOT NULL,
  "media_asset_id" UUID,
  "code_value" VARCHAR(120),
  "notes" VARCHAR(500),
  "captured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "uploaded_by_id" UUID NOT NULL,
  "client_operation_uuid" VARCHAR(128),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_proof_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "delivery_proof_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "delivery_mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_delivery_proof_mission" ON "delivery_proof"("mission_id");

CREATE TABLE "delivery_incident" (
  "id" UUID NOT NULL,
  "mission_id" UUID NOT NULL,
  "reason_code" VARCHAR(64) NOT NULL,
  "description" VARCHAR(500) NOT NULL,
  "actor_id" UUID NOT NULL,
  "resolution_notes" VARCHAR(500),
  "resolved_by_id" UUID,
  "resolved_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_incident_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "delivery_incident_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "delivery_mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_delivery_incident_mission" ON "delivery_incident"("mission_id");

CREATE TABLE "delivery_sync_conflict" (
  "id" UUID NOT NULL,
  "mission_id" UUID NOT NULL,
  "courier_user_id" UUID NOT NULL,
  "client_operation_uuid" VARCHAR(128) NOT NULL,
  "expected_version" INTEGER NOT NULL,
  "server_version" INTEGER NOT NULL,
  "attempted_payload" JSONB NOT NULL,
  "conflict_reason" VARCHAR(300) NOT NULL,
  "status" "DeliveryConflictStatus" NOT NULL DEFAULT 'open',
  "resolved_by_id" UUID,
  "resolution_notes" VARCHAR(500),
  "resolved_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_sync_conflict_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "delivery_sync_conflict_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "delivery_mission"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "delivery_sync_conflict_client_operation_uuid_key" ON "delivery_sync_conflict"("client_operation_uuid");
CREATE INDEX "idx_delivery_sync_conflict_status" ON "delivery_sync_conflict"("status", "created_at");

CREATE TABLE "payment" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "mission_id" UUID,
  "payment_method_code" VARCHAR(48) NOT NULL,
  "amount_minor" INTEGER NOT NULL CHECK ("amount_minor" > 0),
  "currency_code" CHAR(3) NOT NULL,
  "currency_exponent" INTEGER NOT NULL DEFAULT 0,
  "reference" VARCHAR(128),
  "status" "PaymentStatus" NOT NULL DEFAULT 'declared',
  "declared_by_id" UUID NOT NULL,
  "verified_by_id" UUID,
  "verified_at" TIMESTAMPTZ(6),
  "client_operation_uuid" VARCHAR(128),
  "notes" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "payment_mission_id_fkey" FOREIGN KEY ("mission_id") REFERENCES "delivery_mission"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "payment_client_operation_uuid_key" ON "payment"("client_operation_uuid");
CREATE INDEX "idx_payment_order_status" ON "payment"("order_id", "status");
CREATE INDEX "idx_payment_declarant_status" ON "payment"("declared_by_id", "status");

CREATE TABLE "payment_transition" (
  "id" UUID NOT NULL,
  "payment_id" UUID NOT NULL,
  "from_status" "PaymentStatus",
  "to_status" "PaymentStatus" NOT NULL,
  "actor_id" UUID NOT NULL,
  "reason" VARCHAR(500),
  "correlation_id" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_transition_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_transition_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_payment_transition_payment" ON "payment_transition"("payment_id", "created_at");

CREATE TABLE "refund" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "payment_id" UUID,
  "amount_minor" INTEGER NOT NULL CHECK ("amount_minor" > 0),
  "currency_code" CHAR(3) NOT NULL,
  "payment_method_code" VARCHAR(48) NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "status" "RefundStatus" NOT NULL DEFAULT 'requested',
  "created_by_id" UUID NOT NULL,
  "validated_by_id" UUID,
  "validated_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "refund_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "refund_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "sales_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "refund_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "idx_refund_order_status" ON "refund"("order_id", "status");

CREATE TABLE "cash_remittance" (
  "id" UUID NOT NULL,
  "remittance_number" VARCHAR(64) NOT NULL,
  "courier_user_id" UUID NOT NULL,
  "currency_code" CHAR(3) NOT NULL,
  "expected_amount_minor" INTEGER NOT NULL,
  "declared_amount_minor" INTEGER NOT NULL,
  "verified_amount_minor" INTEGER,
  "status" "CashRemittanceStatus" NOT NULL DEFAULT 'draft',
  "submitted_at" TIMESTAMPTZ(6),
  "validated_by_id" UUID,
  "validated_at" TIMESTAMPTZ(6),
  "notes" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_remittance_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "cash_remittance_remittance_number_key" ON "cash_remittance"("remittance_number");
CREATE INDEX "idx_cash_remittance_courier_status" ON "cash_remittance"("courier_user_id", "status");

CREATE TABLE "remittance_line" (
  "id" UUID NOT NULL,
  "remittance_id" UUID NOT NULL,
  "payment_id" UUID NOT NULL,
  "allocated_amount_minor" INTEGER NOT NULL CHECK ("allocated_amount_minor" > 0),
  CONSTRAINT "remittance_line_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "remittance_line_remittance_id_fkey" FOREIGN KEY ("remittance_id") REFERENCES "cash_remittance"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "remittance_line_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_remittance_line_remit_payment" ON "remittance_line"("remittance_id", "payment_id");
CREATE INDEX "idx_remittance_line_payment" ON "remittance_line"("payment_id");

CREATE TABLE "cash_discrepancy" (
  "id" UUID NOT NULL,
  "remittance_id" UUID NOT NULL,
  "expected_amount_minor" INTEGER NOT NULL,
  "observed_amount_minor" INTEGER NOT NULL,
  "discrepancy_amount_minor" INTEGER NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "status" "CashDiscrepancyStatus" NOT NULL DEFAULT 'open',
  "opened_by_id" UUID NOT NULL,
  "resolved_by_id" UUID,
  "resolution_notes" VARCHAR(500),
  "resolution_proof_media_id" UUID,
  "resolved_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_discrepancy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cash_discrepancy_remittance_id_fkey" FOREIGN KEY ("remittance_id") REFERENCES "cash_remittance"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "idx_cash_discrepancy_status" ON "cash_discrepancy"("status", "created_at");

CREATE TABLE "import_batch" (
  "id" UUID NOT NULL,
  "target_type" "ImportTargetType" NOT NULL,
  "file_name" VARCHAR(255) NOT NULL,
  "file_hash" CHAR(64) NOT NULL,
  "column_mapping" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status" "ImportBatchStatus" NOT NULL DEFAULT 'created',
  "total_rows" INTEGER NOT NULL DEFAULT 0,
  "valid_rows" INTEGER NOT NULL DEFAULT 0,
  "invalid_rows" INTEGER NOT NULL DEFAULT 0,
  "imported_rows" INTEGER NOT NULL DEFAULT 0,
  "skipped_rows" INTEGER NOT NULL DEFAULT 0,
  "rejected_rows" INTEGER NOT NULL DEFAULT 0,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "import_batch_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_import_batch_type_status" ON "import_batch"("target_type", "status");

CREATE TABLE "import_row" (
  "id" UUID NOT NULL,
  "batch_id" UUID NOT NULL,
  "row_number" INTEGER NOT NULL,
  "raw_data" JSONB NOT NULL,
  "normalized_data" JSONB,
  "status" "ImportRowStatus" NOT NULL DEFAULT 'staged',
  "error_message" VARCHAR(500),
  "created_entity_id" UUID,
  CONSTRAINT "import_row_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "import_row_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batch"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_import_row_batch_num" ON "import_row"("batch_id", "row_number");
CREATE INDEX "idx_import_row_batch_status" ON "import_row"("batch_id", "status");

CREATE TABLE "export_job" (
  "id" UUID NOT NULL,
  "export_type" VARCHAR(64) NOT NULL,
  "format" VARCHAR(16) NOT NULL DEFAULT 'json',
  "filters" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status" "ExportJobStatus" NOT NULL DEFAULT 'queued',
  "media_asset_id" UUID,
  "record_counts" JSONB,
  "error_message" VARCHAR(500),
  "requested_by_id" UUID NOT NULL,
  "expires_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(6),
  CONSTRAINT "export_job_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "idx_export_job_requester" ON "export_job"("requested_by_id", "created_at");
