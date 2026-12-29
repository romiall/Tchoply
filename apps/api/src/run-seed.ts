import { randomBytes, scryptSync } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { PERMISSION_CATALOG, STANDARD_ROLE_PRESETS } from './modules/auth/rbac-preset';

function hashPasswordSync(plain: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `scrypt$16384$8$1$${salt}$${derived}`;
}

/**
 * Seed socle idempotent exécutable en développement (via prisma/seed.ts)
 * comme en production dans l'image OCI (via node apps/api/dist/run-seed.js).
 * Ne réécrase jamais les personnalisations client existantes (rôles, profil, modules, numérotation).
 */
export async function runSeed(): Promise<void> {
  const prisma = new PrismaClient();

  try {
    // 1. Permissions granulaires du socle
    const permissionByCode = new Map<string, string>();
    for (const perm of PERMISSION_CATALOG) {
      const record = await prisma.permission.upsert({
        where: { code: perm.code },
        create: {
          code: perm.code,
          module: perm.module,
          action: perm.action,
          scope: perm.scope,
          description: perm.description
        },
        update: {
          module: perm.module,
          action: perm.action,
          scope: perm.scope,
          description: perm.description
        }
      });
      permissionByCode.set(perm.code, record.id);
    }

    // 2. 8 rôles standards modifiables (DEC-001 / DEC-002) — ne jamais écraser les libellés personnalisés
    const roleByCode = new Map<string, string>();
    for (const preset of STANDARD_ROLE_PRESETS) {
      const role = await prisma.role.upsert({
        where: { code: preset.code },
        create: {
          code: preset.code,
          label: preset.label,
          description: preset.description,
          isSystem: true,
          status: 'active'
        },
        update: {}
      });
      roleByCode.set(preset.code, role.id);

      for (const permCode of preset.permissions) {
        const permissionId = permissionByCode.get(permCode);
        if (!permissionId) continue;
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId } },
          create: { roleId: role.id, permissionId },
          update: {}
        });
      }
    }

    // 3. Profil entreprise générique (100 % neutre, configurable via Back-Office)
    await prisma.companyProfile.upsert({
      where: { singletonKey: 'default' },
      create: {
        singletonKey: 'default',
        displayName: 'Tchoply',
        brandAccentColor: '#1d4ed8',
        countryCode: 'XX',
        phoneDialCode: '+000',
        currencyCode: 'XXX',
        currencyExponent: 0,
        currencySymbol: '¤',
        timezone: 'UTC',
        locale: 'fr'
      },
      update: {}
    });

    // 4. Activation des modules (V1 Core actifs, V1 Extended & Phase 2 désactivés par défaut)
    const modules: Array<{
      code: string;
      label: string;
      tier: 'v1_core' | 'v1_extended' | 'phase_2';
      enabled: boolean;
      isMandatory: boolean;
    }> = [
      { code: 'M01', label: 'Identité et accès', tier: 'v1_core', enabled: true, isMandatory: true },
      { code: 'M02', label: 'Configuration d’instance', tier: 'v1_core', enabled: true, isMandatory: true },
      { code: 'M03', label: 'CRM et contacts', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M04', label: 'Catalogue produits', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M05', label: 'Stocks et inventaires', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M06', label: 'Commandes', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M07', label: 'Conversations', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M08', label: 'WhatsApp Cloud API', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M09', label: 'Assistant IA', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M10', label: 'Automatisations essentielles', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M11', label: 'Livraisons et PWA', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M12', label: 'Finances opérationnelles', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M13', label: 'Reporting essentiel', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M14', label: 'Imports et portabilité', tier: 'v1_core', enabled: true, isMandatory: false },
      { code: 'M15', label: 'Audit et opérations', tier: 'v1_core', enabled: true, isMandatory: true },
      { code: 'M06_QUOTES', label: 'Devis formels (Extended)', tier: 'v1_extended', enabled: false, isMandatory: false },
      { code: 'M10_CAMPAIGNS', label: 'Campagnes ciblées (Extended)', tier: 'v1_extended', enabled: false, isMandatory: false },
      { code: 'M12_EXPENSES', label: 'Dépenses et marges (Extended)', tier: 'v1_extended', enabled: false, isMandatory: false },
      { code: 'M13_EXPORTS_ADV', label: 'Exports Excel/PDF (Extended)', tier: 'v1_extended', enabled: false, isMandatory: false },
      { code: 'M16_PROCUREMENT', label: 'Achats et fournisseurs (Phase 2)', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M05_TRANSFERS', label: 'Multi-entrepôts et transferts (Phase 2)', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M17_MULTICURRENCY', label: 'Multi-devises et taux de change (Phase 2)', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M08_OMNICHANNEL', label: 'Messenger et Instagram DM (Phase 2)', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M20_CONTROL_PLANE', label: 'Console de parc d’instances (Éditeur)', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M12_PAYMENT_GATEWAYS', label: 'Passerelles & liens de paiement en ligne', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M13_PREDICTIVE_ANALYTICS', label: 'ROI publicitaire & prédictif stocks/leads', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M11_ROUTE_OPTIMIZATION', label: 'Optimisation algorithmique des tournées', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M18_ACCOUNTING', label: 'Comptabilité générale partie double & ERP', tier: 'phase_2', enabled: false, isMandatory: false },
      { code: 'M19_EXTENSIONS', label: 'Marketplace d’extensions & Webhooks sortants', tier: 'phase_2', enabled: false, isMandatory: false }
    ];

    for (const mod of modules) {
      await prisma.moduleActivation.upsert({
        where: { moduleCode: mod.code },
        create: {
          moduleCode: mod.code,
          label: mod.label,
          tier: mod.tier,
          enabled: mod.enabled,
          isMandatory: mod.isMandatory,
          origin: 'default_core'
        },
        update: {}
      });
    }

    // 5. Règles de numérotation atomiques génériques
    const numberingDefaults = [
      { documentType: 'sales_order', prefix: 'ORD', padLength: 6 },
      { documentType: 'order_return', prefix: 'RET', padLength: 6 },
      { documentType: 'quote', prefix: 'QUO', padLength: 6 },
      { documentType: 'inventory_count', prefix: 'INV', padLength: 5 },
      { documentType: 'delivery_mission', prefix: 'MIS', padLength: 6 },
      { documentType: 'cash_remittance', prefix: 'REM', padLength: 6 },
      { documentType: 'purchase_order', prefix: 'PO', padLength: 6 },
      { documentType: 'stock_transfer', prefix: 'TRF', padLength: 6 },
      { documentType: 'delivery_route', prefix: 'RTE', padLength: 6 },
      { documentType: 'journal_entry', prefix: 'ECR', padLength: 6 }
    ];
    for (const rule of numberingDefaults) {
      await prisma.numberingRule.upsert({
        where: { documentType: rule.documentType },
        create: {
          documentType: rule.documentType,
          prefix: rule.prefix,
          periodFormat: 'YYYY',
          nextNumber: 1,
          padLength: rule.padLength
        },
        update: {}
      });
    }

    // 6. Emplacement de stock par défaut (DEC-003)
    await prisma.stockLocation.upsert({
      where: { code: 'MAIN' },
      create: {
        code: 'MAIN',
        label: 'Stock principal',
        locationType: 'warehouse',
        isDefault: true,
        status: 'active'
      },
      update: {}
    });

    // 7. 8 statuts canoniques de livraison (Workflows v0.3 §5.2)
    const deliveryStatuses = [
      { code: 'planned', label: 'Planifiée', sortOrder: 1, isTerminal: false, allowedNextCodes: ['assigned', 'cancelled'] },
      { code: 'assigned', label: 'Affectée', sortOrder: 2, isTerminal: false, allowedNextCodes: ['in_transit', 'rescheduled', 'cancelled'] },
      { code: 'in_transit', label: 'En tournée', sortOrder: 3, isTerminal: false, allowedNextCodes: ['arrived', 'failed', 'rescheduled'] },
      { code: 'arrived', label: 'Arrivé sur place', sortOrder: 4, isTerminal: false, allowedNextCodes: ['delivered', 'failed', 'rescheduled'] },
      { code: 'delivered', label: 'Livrée', sortOrder: 5, isTerminal: true, allowedNextCodes: [] },
      { code: 'failed', label: 'Échec livraison', sortOrder: 6, isTerminal: false, allowedNextCodes: ['assigned', 'rescheduled', 'cancelled'] },
      { code: 'rescheduled', label: 'Reportée', sortOrder: 7, isTerminal: false, allowedNextCodes: ['assigned', 'cancelled'] },
      { code: 'cancelled', label: 'Annulée', sortOrder: 8, isTerminal: true, allowedNextCodes: [] }
    ];
    for (const st of deliveryStatuses) {
      await prisma.deliveryStatusDefinition.upsert({
        where: { code: st.code },
        create: st,
        update: {}
      });
    }

    // 8. Étapes de pipeline par défaut (PRD §5.2)
    const stages: Array<{ code: string; label: string; sortOrder: number; outcomeCategory: 'open' | 'won' | 'lost' }> = [
      { code: 'new', label: 'Nouveau', sortOrder: 1, outcomeCategory: 'open' },
      { code: 'to_qualify', label: 'À qualifier', sortOrder: 2, outcomeCategory: 'open' },
      { code: 'qualified', label: 'Qualifié', sortOrder: 3, outcomeCategory: 'open' },
      { code: 'negotiation', label: 'En négociation', sortOrder: 4, outcomeCategory: 'open' },
      { code: 'follow_up', label: 'À relancer', sortOrder: 5, outcomeCategory: 'open' },
      { code: 'won', label: 'Gagné', sortOrder: 6, outcomeCategory: 'won' },
      { code: 'lost', label: 'Perdu', sortOrder: 7, outcomeCategory: 'lost' }
    ];
    for (const stage of stages) {
      await prisma.pipelineStage.upsert({
        where: { code: stage.code },
        create: { ...stage, status: 'active' },
        update: {}
      });
    }

    // 9. Modes de paiement génériques initiaux
    const methods: Array<{
      code: string;
      label: string;
      methodType: 'cash' | 'mobile_transfer' | 'bank_transfer';
      sortOrder: number;
    }> = [
      { code: 'cash', label: 'Espèces', methodType: 'cash', sortOrder: 1 },
      { code: 'mobile_transfer', label: 'Transfert mobile', methodType: 'mobile_transfer', sortOrder: 2 },
      { code: 'bank_transfer', label: 'Virement bancaire', methodType: 'bank_transfer', sortOrder: 3 }
    ];
    for (const m of methods) {
      await prisma.paymentMethod.upsert({
        where: { code: m.code },
        create: { ...m, requiresVerification: true, status: 'active' },
        update: {}
      });
    }

    // 9b. Sources d'acquisition génériques initiales
    const sources = [
      { code: 'whatsapp_direct', label: 'WhatsApp direct', channel: 'whatsapp' },
      { code: 'social_inbound', label: 'Réseaux sociaux', channel: 'social' },
      { code: 'website', label: 'Site web', channel: 'web' },
      { code: 'referral', label: 'Recommandation', channel: 'referral' },
      { code: 'walk_in', label: 'Point de vente / Direct', channel: 'direct' }
    ];
    for (const s of sources) {
      await prisma.acquisitionSource.upsert({
        where: { code: s.code },
        create: { ...s, status: 'active' },
        update: {}
      });
    }

    // 10. Politiques par défaut sécurisées (FR-STK-012, PRD §5.7 / QA-IA-02)
    await prisma.instanceSetting.upsert({
      where: { key: 'stocks.allow_backorder_override' },
      create: { key: 'stocks.allow_backorder_override', value: false, version: 1 },
      update: {}
    });
    await prisma.instanceSetting.upsert({
      where: { key: 'ai.allow_customer_autonomous_confirmation' },
      create: { key: 'ai.allow_customer_autonomous_confirmation', value: false, version: 1 },
      update: {}
    });
    await prisma.instanceSetting.upsert({
      where: { key: 'deliveries.required_proof_types' },
      create: { key: 'deliveries.required_proof_types', value: ['photo'], version: 1 },
      update: {}
    });
    await prisma.instanceSetting.upsert({
      where: { key: 'finances.enforce_remittance_separation' },
      create: { key: 'finances.enforce_remittance_separation', value: true, version: 1 },
      update: {}
    });
    await prisma.instanceSetting.upsert({
      where: { key: 'deliveries.fallback_alert_channel' },
      create: {
        key: 'deliveries.fallback_alert_channel',
        value: { enabled: false, channel: 'internal_sse', templateName: null },
        version: 1
      },
      update: {}
    });

    // 10b. Capacités IA initiales par défaut (désactivées jusqu'à configuration explicite)
    const aiCategories: Array<{
      category: 'text' | 'voice' | 'media' | 'tools';
      primaryProvider: string;
      primaryModel: string;
    }> = [
      { category: 'text', primaryProvider: 'stub', primaryModel: 'default' },
      { category: 'voice', primaryProvider: 'unconfigured', primaryModel: 'none' },
      { category: 'media', primaryProvider: 'unconfigured', primaryModel: 'none' },
      { category: 'tools', primaryProvider: 'backend_registry', primaryModel: 'v1_core' }
    ];
    for (const cfg of aiCategories) {
      await prisma.aiConfiguration.upsert({
        where: { category: cfg.category },
        create: {
          category: cfg.category,
          enabled: false,
          primaryProvider: cfg.primaryProvider,
          primaryModel: cfg.primaryModel,
          monthlyBudgetMinor: 0,
          alertThresholdPct: 80,
          currentSpendMinor: 0,
          spendPeriod: '2026-12'
        },
        update: {}
      });
    }

    // 10c. Profil de consignes IA v1 générique
    await prisma.aiPromptProfile.upsert({
      where: { version: 1 },
      create: {
        version: 1,
        isActive: true,
        businessInstructions:
          'Vous assistez les prospects et clients avec courtoisie. Utilisez uniquement les outils serveur pour consulter catalogue, stocks et frais de livraison. Ne confirmez jamais un prix ni un stock sans appel outil.',
        tone: 'professionnel, clair et concis',
        faqContext: '',
        escalationRules:
          'Escaladez immédiatement vers un opérateur humain en cas de réclamation, demande de remise exceptionnelle ou incertitude.',
        allowedTools: [
          'search_products',
          'check_stock',
          'calculate_delivery_fee',
          'prepare_order_draft',
          'propose_contact_qualification',
          'suggest_follow_up',
          'escalate_to_human'
        ]
      },
      update: {}
    });

    // 10d. Règles d'automatisation de référence (en pause jusqu'à validation des templates Meta)
    const defaultAutomations: Array<{
      code: string;
      name: string;
      triggerEvent: string;
      actionType: 'send_whatsapp_template' | 'schedule_followup' | 'internal_alert';
      actionConfig: Prisma.InputJsonValue;
    }> = [
      {
        code: 'ORDER_CONFIRMED_NOTIFY',
        name: 'Notification client sur confirmation de commande',
        triggerEvent: 'order.confirmed',
        actionType: 'send_whatsapp_template',
        actionConfig: { templateName: 'order_confirmed', templateLanguage: 'fr' }
      },
      {
        code: 'PROSPECT_FOLLOWUP_24H',
        name: 'Relance individuelle prospect sans réponse',
        triggerEvent: 'conversation.waiting_followup',
        actionType: 'schedule_followup',
        actionConfig: { delayMinutes: 1440, templateName: 'prospect_followup', templateLanguage: 'fr' }
      }
    ];
    for (const rule of defaultAutomations) {
      await prisma.automationDefinition.upsert({
        where: { code: rule.code },
        create: {
          code: rule.code,
          name: rule.name,
          triggerEvent: rule.triggerEvent,
          version: 1,
          conditions: {},
          actionType: rule.actionType,
          actionConfig: rule.actionConfig,
          status: 'paused'
        },
        update: {}
      });
    }

    // 11. Compte administrateur initial optionnel depuis variables d'environnement
    const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
    const adminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (adminEmail && adminPassword && adminPassword.length >= 12) {
      const adminRoleId = roleByCode.get('admin');
      const user = await prisma.user.upsert({
        where: { email: adminEmail },
        create: {
          email: adminEmail,
          fullName: process.env.BOOTSTRAP_ADMIN_NAME ?? 'Administrateur',
          passwordHash: hashPasswordSync(adminPassword),
          status: 'active'
        },
        update: {}
      });
      if (adminRoleId) {
        await prisma.userRole.upsert({
          where: { userId_roleId: { userId: user.id, roleId: adminRoleId } },
          create: { userId: user.id, roleId: adminRoleId },
          update: {}
        });
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => {
      process.stdout.write('Seed Tchoply appliqué avec succès.\n');
    })
    .catch((err: unknown) => {
      console.error('Échec seed Tchoply :', err);
      process.exit(1);
    });
}
