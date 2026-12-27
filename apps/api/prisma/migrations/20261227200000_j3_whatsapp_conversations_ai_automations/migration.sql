-- Tchoply — Migration J3 (EP-07 WhatsApp Cloud API, EP-08 Conversations/SSE, EP-09 Gouvernance IA, EP-10 Automatisations)
-- Stratégie expand/contract : ajout de 16 tables métier sans rupture.

CREATE TYPE "WebhookInboxStatus" AS ENUM ('received', 'processed', 'ignored', 'failed');
CREATE TYPE "ConversationCycleStatus" AS ENUM ('new', 'open', 'waiting', 'resolved', 'closed');
CREATE TYPE "ConversationControlMode" AS ENUM ('ai_active', 'human_active', 'ai_paused');
CREATE TYPE "ConversationPriority" AS ENUM ('low', 'normal', 'high', 'urgent');
CREATE TYPE "MessageDirection" AS ENUM ('inbound', 'outbound');
CREATE TYPE "MessageOrigin" AS ENUM ('customer', 'human', 'ai', 'automation', 'system');
CREATE TYPE "MessageType" AS ENUM ('text', 'audio', 'image', 'document', 'template', 'interactive');
CREATE TYPE "MessageDeliveryStatus" AS ENUM ('queued', 'sent', 'delivered', 'read', 'failed', 'received');
CREATE TYPE "TranscriptionStatus" AS ENUM ('none', 'pending', 'completed', 'fallback', 'failed');
CREATE TYPE "MessageMediaRole" AS ENUM ('attachment', 'voice_note', 'product_image', 'proof');
CREATE TYPE "TemplateCategory" AS ENUM ('service', 'utility', 'marketing', 'authentication');
CREATE TYPE "TemplateApprovalStatus" AS ENUM ('pending', 'approved', 'rejected', 'paused');
CREATE TYPE "AiCapabilityCategory" AS ENUM ('text', 'voice', 'media', 'tools');
CREATE TYPE "AiInteractionStatus" AS ENUM ('requested', 'running', 'completed', 'fallback', 'failed', 'cancelled_by_takeover');
CREATE TYPE "AiToolCallStatus" AS ENUM ('succeeded', 'rejected', 'failed');
CREATE TYPE "AutomationActionType" AS ENUM ('send_whatsapp_template', 'send_whatsapp_text', 'schedule_followup', 'escalate_human', 'internal_alert');
CREATE TYPE "AutomationDefinitionStatus" AS ENUM ('active', 'paused');
CREATE TYPE "AutomationExecutionStatus" AS ENUM ('pending', 'running', 'succeeded', 'skipped', 'retryable', 'failed', 'cancelled');

-- M08 & M07 : Intégrations canal, Webhooks, Conversations, Messages & Templates
CREATE TABLE "channel_integration" (
    "id" UUID NOT NULL,
    "channel" "CommunicationChannel" NOT NULL DEFAULT 'whatsapp',
    "account_external_id" VARCHAR(128) NOT NULL,
    "phone_number_id" VARCHAR(128) NOT NULL,
    "display_phone" VARCHAR(40) NOT NULL,
    "api_version" VARCHAR(24) NOT NULL DEFAULT 'v21.0',
    "secret_ref" VARCHAR(128) NOT NULL,
    "status" "RecordStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "channel_integration_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "channel_integration_phone_number_id_key" ON "channel_integration"("phone_number_id");

CREATE TABLE "webhook_inbox" (
    "id" UUID NOT NULL,
    "integration_id" UUID NOT NULL,
    "provider" VARCHAR(64) NOT NULL DEFAULT 'meta_whatsapp',
    "external_event_id" VARCHAR(180) NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "WebhookInboxStatus" NOT NULL DEFAULT 'received',
    "error_message" TEXT,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),
    CONSTRAINT "webhook_inbox_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "webhook_inbox_integration_id_fkey" FOREIGN KEY ("integration_id") REFERENCES "channel_integration"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_webhook_inbox_integration_event" ON "webhook_inbox"("integration_id", "external_event_id");
CREATE INDEX "idx_webhook_inbox_status" ON "webhook_inbox"("status", "received_at");

CREATE TABLE "conversation" (
    "id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "integration_id" UUID NOT NULL,
    "cycle_status" "ConversationCycleStatus" NOT NULL DEFAULT 'new',
    "control_mode" "ConversationControlMode" NOT NULL DEFAULT 'ai_active',
    "control_version" INTEGER NOT NULL DEFAULT 1,
    "priority" "ConversationPriority" NOT NULL DEFAULT 'normal',
    "assigned_to_id" UUID,
    "last_inbound_at" TIMESTAMPTZ(6),
    "last_message_at" TIMESTAMPTZ(6),
    "unread_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "conversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "conversation_integration_id_fkey" FOREIGN KEY ("integration_id") REFERENCES "channel_integration"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "idx_conversation_contact_integration" ON "conversation"("contact_id", "integration_id");
CREATE INDEX "idx_conversation_queue" ON "conversation"("cycle_status", "control_mode", "assigned_to_id");
CREATE INDEX "idx_conversation_last_message" ON "conversation"("last_message_at");

CREATE TABLE "conversation_assignment_history" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "previous_assignee_id" UUID,
    "new_assignee_id" UUID,
    "actor_id" UUID,
    "reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conversation_assignment_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "conversation_assignment_history_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_conv_assign_history_conv" ON "conversation_assignment_history"("conversation_id", "created_at");

CREATE TABLE "conversation_event" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "event_type" VARCHAR(64) NOT NULL,
    "previous_cycle_status" "ConversationCycleStatus",
    "new_cycle_status" "ConversationCycleStatus",
    "previous_control_mode" "ConversationControlMode",
    "new_control_mode" "ConversationControlMode",
    "control_version" INTEGER NOT NULL,
    "actor_type" "AuditActorType" NOT NULL DEFAULT 'user',
    "actor_id" UUID,
    "reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conversation_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "conversation_event_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_conv_event_conv" ON "conversation_event"("conversation_id", "created_at");

CREATE TABLE "message" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "direction" "MessageDirection" NOT NULL,
    "origin" "MessageOrigin" NOT NULL,
    "author_user_id" UUID,
    "message_type" "MessageType" NOT NULL DEFAULT 'text',
    "body_text" TEXT,
    "template_name" VARCHAR(128),
    "external_message_id" VARCHAR(180),
    "current_status" "MessageDeliveryStatus" NOT NULL DEFAULT 'queued',
    "error_code" VARCHAR(80),
    "error_message" VARCHAR(500),
    "transcription_text" TEXT,
    "transcription_status" "TranscriptionStatus" NOT NULL DEFAULT 'none',
    "idempotency_key" VARCHAR(160),
    "provider_timestamp" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "message_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "message_external_message_id_key" ON "message"("external_message_id");
CREATE UNIQUE INDEX "message_idempotency_key_key" ON "message"("idempotency_key");
CREATE INDEX "idx_message_conversation_created" ON "message"("conversation_id", "created_at");

CREATE TABLE "message_media" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "media_asset_id" UUID NOT NULL,
    "role" "MessageMediaRole" NOT NULL DEFAULT 'attachment',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "message_media_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "message_media_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "message"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_message_media_msg" ON "message_media"("message_id");

CREATE TABLE "message_status_event" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "provider_status" "MessageDeliveryStatus" NOT NULL,
    "external_event_id" VARCHAR(180),
    "error_detail" VARCHAR(500),
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_status_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "message_status_event_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "message"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_message_status_event_msg" ON "message_status_event"("message_id", "occurred_at");

CREATE TABLE "conversation_note" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "conversation_note_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "conversation_note_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_conversation_note_conv" ON "conversation_note"("conversation_id", "created_at");

CREATE TABLE "message_template" (
    "id" UUID NOT NULL,
    "integration_id" UUID NOT NULL,
    "external_template_id" VARCHAR(128),
    "name" VARCHAR(128) NOT NULL,
    "language_code" VARCHAR(16) NOT NULL DEFAULT 'fr',
    "category" "TemplateCategory" NOT NULL,
    "status" "TemplateApprovalStatus" NOT NULL DEFAULT 'pending',
    "body_preview" TEXT NOT NULL,
    "variables_schema" JSONB NOT NULL DEFAULT '[]',
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "message_template_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "message_template_integration_id_fkey" FOREIGN KEY ("integration_id") REFERENCES "channel_integration"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_message_template_name_lang" ON "message_template"("integration_id", "name", "language_code");

-- M09 : Gouvernance IA
CREATE TABLE "ai_configuration" (
    "id" UUID NOT NULL,
    "category" "AiCapabilityCategory" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "primary_provider" VARCHAR(64) NOT NULL DEFAULT 'stub',
    "primary_model" VARCHAR(120) NOT NULL DEFAULT 'default',
    "fallback_provider" VARCHAR(64),
    "fallback_model" VARCHAR(120),
    "secret_ref" VARCHAR(128),
    "monthly_budget_minor" INTEGER NOT NULL DEFAULT 0,
    "alert_threshold_pct" INTEGER NOT NULL DEFAULT 80,
    "current_spend_minor" INTEGER NOT NULL DEFAULT 0,
    "spend_period" CHAR(7) NOT NULL DEFAULT '2026-12',
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ai_configuration_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_configuration_category_key" ON "ai_configuration"("category");

CREATE TABLE "ai_prompt_profile" (
    "id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "business_instructions" TEXT NOT NULL,
    "tone" VARCHAR(160) NOT NULL DEFAULT 'professionnel et concis',
    "faq_context" TEXT NOT NULL DEFAULT '',
    "escalation_rules" TEXT NOT NULL DEFAULT '',
    "allowed_tools" JSONB NOT NULL DEFAULT '[]',
    "author_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_prompt_profile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ai_prompt_profile_version_key" ON "ai_prompt_profile"("version");

CREATE TABLE "ai_interaction" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "source_message_id" UUID,
    "category" "AiCapabilityCategory" NOT NULL,
    "prompt_profile_id" UUID,
    "control_version_at_start" INTEGER NOT NULL,
    "provider" VARCHAR(64) NOT NULL,
    "model" VARCHAR(120) NOT NULL,
    "status" "AiInteractionStatus" NOT NULL DEFAULT 'requested',
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "estimated_cost_minor" INTEGER NOT NULL DEFAULT 0,
    "error_code" VARCHAR(80),
    "correlation_id" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    CONSTRAINT "ai_interaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ai_interaction_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ai_interaction_prompt_profile_id_fkey" FOREIGN KEY ("prompt_profile_id") REFERENCES "ai_prompt_profile"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "idx_ai_interaction_conv" ON "ai_interaction"("conversation_id", "created_at");
CREATE INDEX "idx_ai_interaction_cat_status" ON "ai_interaction"("category", "status", "created_at");

CREATE TABLE "ai_tool_call" (
    "id" UUID NOT NULL,
    "interaction_id" UUID NOT NULL,
    "tool_name" VARCHAR(80) NOT NULL,
    "sanitized_args" JSONB NOT NULL,
    "status" "AiToolCallStatus" NOT NULL,
    "result_summary" JSONB,
    "error_code" VARCHAR(80),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ai_tool_call_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ai_tool_call_interaction_id_fkey" FOREIGN KEY ("interaction_id") REFERENCES "ai_interaction"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "idx_ai_tool_call_interaction" ON "ai_tool_call"("interaction_id");

-- M10 : Automatisations commerciales essentielles
CREATE TABLE "automation_definition" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "trigger_event" VARCHAR(120) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "conditions" JSONB NOT NULL DEFAULT '{}',
    "action_type" "AutomationActionType" NOT NULL,
    "action_config" JSONB NOT NULL DEFAULT '{}',
    "status" "AutomationDefinitionStatus" NOT NULL DEFAULT 'active',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "automation_definition_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "automation_definition_code_key" ON "automation_definition"("code");
CREATE INDEX "idx_automation_def_trigger_status" ON "automation_definition"("trigger_event", "status");

CREATE TABLE "automation_execution" (
    "id" UUID NOT NULL,
    "definition_id" UUID NOT NULL,
    "definition_version" INTEGER NOT NULL,
    "source_event_id" VARCHAR(160) NOT NULL,
    "action_key" VARCHAR(120) NOT NULL,
    "contact_id" UUID,
    "conversation_id" UUID,
    "status" "AutomationExecutionStatus" NOT NULL DEFAULT 'pending',
    "skip_or_error_reason" VARCHAR(500),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "scheduled_for" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "executed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "automation_execution_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "automation_execution_definition_id_fkey" FOREIGN KEY ("definition_id") REFERENCES "automation_definition"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "uq_automation_execution_idempotent" ON "automation_execution"("definition_id", "definition_version", "source_event_id", "action_key");
CREATE INDEX "idx_automation_exec_status_sched" ON "automation_execution"("status", "scheduled_for");
CREATE INDEX "idx_automation_exec_contact_status" ON "automation_execution"("contact_id", "status");
