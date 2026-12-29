/**
 * Jeu de permissions granulaires et matrice cible initiale des 8 rôles standards
 * Tchoply (PRD v1.4 §4.3, DEC-001 & DEC-002).
 * Tous les rôles et permissions restent modifiables par configuration d'instance.
 */
export interface PermissionDefinition {
  code: string;
  module: string;
  action: string;
  scope: 'all' | 'assigned_only' | 'own';
  description: string;
}

export interface RolePresetDefinition {
  code: string;
  label: string;
  description: string;
  permissions: string[];
}

export const PERMISSION_CATALOG: ReadonlyArray<PermissionDefinition> = [
  // Administration, rôles, paramètres & audit (M01, M02, M15)
  { code: 'admin:view:all', module: 'admin', action: 'view', scope: 'all', description: 'Consulter les utilisateurs, rôles et paramètres' },
  { code: 'admin:manage:all', module: 'admin', action: 'manage', scope: 'all', description: 'Gérer utilisateurs, rôles, permissions et configuration d’instance' },
  { code: 'audit:view:all', module: 'audit', action: 'view', scope: 'all', description: 'Consulter le journal d’audit complet' },
  { code: 'audit:view:finance', module: 'audit', action: 'view', scope: 'assigned_only', description: 'Consulter le journal d’audit financier' },

  // CRM & Contacts (M03)
  { code: 'crm:view:all', module: 'crm', action: 'view', scope: 'all', description: 'Consulter tous les contacts et opportunités' },
  { code: 'crm:view:assigned_only', module: 'crm', action: 'view', scope: 'assigned_only', description: 'Consulter uniquement les contacts/opportunités affectés' },
  { code: 'crm:create:all', module: 'crm', action: 'create', scope: 'all', description: 'Créer des contacts et opportunités' },
  { code: 'crm:update:all', module: 'crm', action: 'update', scope: 'all', description: 'Modifier tous les contacts' },
  { code: 'crm:update:assigned_only', module: 'crm', action: 'update', scope: 'assigned_only', description: 'Modifier ses contacts affectés' },
  { code: 'crm:assign:all', module: 'crm', action: 'assign', scope: 'all', description: 'Affecter et fusionner des contacts' },

  // Catalogue & Tarifs (M04)
  { code: 'catalog:view:all', module: 'catalog', action: 'view', scope: 'all', description: 'Consulter le catalogue produits et prix de vente' },
  { code: 'catalog:create:all', module: 'catalog', action: 'create', scope: 'all', description: 'Créer catégories, produits et variantes' },
  { code: 'catalog:update:all', module: 'catalog', action: 'update', scope: 'all', description: 'Modifier et archiver produits et variantes' },
  { code: 'catalog:manage_prices:all', module: 'catalog', action: 'manage', scope: 'all', description: 'Définir prix de vente et promotions' },
  { code: 'catalog:view_cost:all', module: 'catalog', action: 'view', scope: 'all', description: 'Consulter les prix de coût confidentiels' },
  { code: 'catalog:manage_cost:all', module: 'catalog', action: 'manage', scope: 'all', description: 'Modifier les prix de coût' },

  // Stocks & Inventaires (M05)
  { code: 'stocks:view:all', module: 'stocks', action: 'view', scope: 'all', description: 'Consulter soldes, disponibilités, mouvements et alertes' },
  { code: 'stocks:entry:all', module: 'stocks', action: 'create', scope: 'all', description: 'Enregistrer entrées, sorties et pertes de stock' },
  { code: 'stocks:adjust:all', module: 'stocks', action: 'update', scope: 'all', description: 'Saisir inventaires et ajustements' },
  { code: 'stocks:approve:all', module: 'stocks', action: 'approve', scope: 'all', description: 'Approuver les inventaires et mouvements compensatoires' },
  { code: 'stocks:override_backorder:all', module: 'stocks', action: 'approve', scope: 'all', description: 'Accorder une dérogation hors-stock tracée' },
  { code: 'stocks:manage:all', module: 'stocks', action: 'manage', scope: 'all', description: 'Gérer emplacements et politique de stock' },

  // Commandes (M06)
  { code: 'orders:view:all', module: 'orders', action: 'view', scope: 'all', description: 'Consulter toutes les commandes' },
  { code: 'orders:view:assigned_only', module: 'orders', action: 'view', scope: 'assigned_only', description: 'Consulter uniquement ses commandes ou missions' },
  { code: 'orders:create:all', module: 'orders', action: 'create', scope: 'all', description: 'Créer et éditer des brouillons de commande' },
  { code: 'orders:confirm:all', module: 'orders', action: 'validate', scope: 'all', description: 'Confirmer une commande et réserver le stock' },
  { code: 'orders:prepare:assigned_only', module: 'orders', action: 'update', scope: 'assigned_only', description: 'Faire avancer la préparation stock (preparing / ready)' },
  { code: 'orders:cancel:all', module: 'orders', action: 'cancel', scope: 'all', description: 'Annuler une commande ou valider un retour' },

  // Conversations & WhatsApp (M07, M08)
  { code: 'conversations:view:all', module: 'conversations', action: 'view', scope: 'all', description: 'Consulter toutes les conversations' },
  { code: 'conversations:view:assigned_only', module: 'conversations', action: 'view', scope: 'assigned_only', description: 'Consulter ses conversations affectées' },
  { code: 'conversations:reply:assigned_only', module: 'conversations', action: 'update', scope: 'assigned_only', description: 'Répondre et prendre la main (pause IA)' },
  { code: 'conversations:assign:all', module: 'conversations', action: 'assign', scope: 'all', description: 'Affecter et superviser les conversations' },

  // IA & Automatisations (M09, M10)
  { code: 'ai:manage:all', module: 'ai', action: 'manage', scope: 'all', description: 'Configurer fournisseurs, capacités et plafonds IA' },
  { code: 'ai:view_costs:all', module: 'ai', action: 'view', scope: 'all', description: 'Consulter les coûts et consommations IA' },
  { code: 'automations:manage:all', module: 'automations', action: 'manage', scope: 'all', description: 'Configurer règles et approuver campagnes' },

  // Livraisons & PWA (M11)
  { code: 'deliveries:view:all', module: 'deliveries', action: 'view', scope: 'all', description: 'Consulter toutes les missions de livraison' },
  { code: 'deliveries:manage:all', module: 'deliveries', action: 'manage', scope: 'all', description: 'Créer, affecter et arbitrer les missions' },
  { code: 'deliveries:execute:own', module: 'deliveries', action: 'update', scope: 'own', description: 'Exécuter ses missions affectées sur PWA' },

  // Finances & Caisse (M12)
  { code: 'finances:view:all', module: 'finances', action: 'view', scope: 'all', description: 'Consulter encaissements, remises et soldes' },
  { code: 'finances:declare:own', module: 'finances', action: 'create', scope: 'own', description: 'Déclarer un encaissement et soumettre sa remise' },
  { code: 'finances:validate:all', module: 'finances', action: 'validate', scope: 'all', description: 'Vérifier paiements, valider remises et gérer écarts' },

  // Reporting, Imports, Médias & Extensions Phase 2 (M13, M14, M16, M17)
  { code: 'reports:view:all', module: 'reports', action: 'view', scope: 'all', description: 'Consulter tableaux de bord et rapports' },
  { code: 'reports:export:all', module: 'reports', action: 'export', scope: 'all', description: 'Exporter rapports et archives de portabilité' },
  { code: 'imports:execute:all', module: 'imports', action: 'create', scope: 'all', description: 'Exécuter les imports CSV/Excel génériques' },
  { code: 'media:view:all', module: 'media', action: 'view', scope: 'all', description: 'Consulter les médias privés autorisés' },
  { code: 'media:upload:all', module: 'media', action: 'create', scope: 'all', description: 'Téléverser des médias privés' },
  { code: 'procurement:view:all', module: 'procurement', action: 'view', scope: 'all', description: 'Consulter fournisseurs et bons de commande achats (Phase 2)' },
  { code: 'procurement:manage:all', module: 'procurement', action: 'manage', scope: 'all', description: 'Créer, valider et réceptionner les achats fournisseurs (Phase 2)' },
  { code: 'stocks:transfer:all', module: 'stocks', action: 'transfer', scope: 'all', description: 'Créer, expédier et réceptionner les transferts inter-entrepôts (Phase 2)' },
  { code: 'currencies:manage:all', module: 'currencies', action: 'manage', scope: 'all', description: 'Configurer les devises secondaires et taux de change (Phase 2)' },
  { code: 'control_plane:manage:all', module: 'control_plane', action: 'manage', scope: 'all', description: 'Administrer le parc d’instances clientes et les releases (Control Plane)' },
  { code: 'payments:gateways:manage', module: 'finances', action: 'manage', scope: 'all', description: 'Configurer passerelles et générer des liens de paiement en ligne' },
  { code: 'analytics:predictive:view', module: 'reports', action: 'view', scope: 'all', description: 'Consulter ROI publicitaire, prévisions stock et scoring prospects' },
  { code: 'deliveries:optimize:all', module: 'deliveries', action: 'manage', scope: 'all', description: 'Optimiser et découper algorithmiquement les tournées de livraison' },
  { code: 'accounting:view:all', module: 'accounting', action: 'view', scope: 'all', description: 'Consulter plan comptable, journaux, balance et grand livre' },
  { code: 'accounting:manage:all', module: 'accounting', action: 'manage', scope: 'all', description: 'Comptabiliser écritures en partie double, contre-passations et exports FEC/ERP' },
  { code: 'extensions:manage:all', module: 'extensions', action: 'manage', scope: 'all', description: 'Installer extensions et gérer les webhooks sortants signés' }
];

const ALL_PERMISSION_CODES = PERMISSION_CATALOG.map((p) => p.code);

export const STANDARD_ROLE_PRESETS: ReadonlyArray<RolePresetDefinition> = [
  {
    code: 'director',
    label: 'Dirigeant',
    description: 'Supervision globale des ventes, stocks, livraisons, finances et rapports.',
    permissions: [
      'admin:view:all',
      'audit:view:all',
      'crm:view:all',
      'catalog:view:all',
      'catalog:view_cost:all',
      'stocks:view:all',
      'stocks:approve:all',
      'orders:view:all',
      'orders:confirm:all',
      'orders:cancel:all',
      'conversations:view:all',
      'ai:view_costs:all',
      'deliveries:view:all',
      'finances:view:all',
      'finances:validate:all',
      'accounting:view:all',
      'accounting:manage:all',
      'payments:gateways:manage',
      'reports:view:all',
      'reports:export:all',
      'media:view:all',
      'procurement:view:all',
      'procurement:manage:all',
      'stocks:transfer:all',
      'currencies:manage:all',
      'analytics:predictive:view',
      'accounting:view:all'
    ]
  },
  {
    code: 'admin',
    label: 'Administrateur',
    description: 'Administration complète de l’instance, des accès et des modules.',
    permissions: ALL_PERMISSION_CODES
  },
  {
    code: 'sales_manager',
    label: 'Responsable commercial',
    description: 'Supervision des prospects, conversations, commandes et relances.',
    permissions: [
      'crm:view:all',
      'crm:create:all',
      'crm:update:all',
      'crm:assign:all',
      'catalog:view:all',
      'stocks:view:all',
      'orders:view:all',
      'orders:create:all',
      'orders:confirm:all',
      'orders:cancel:all',
      'conversations:view:all',
      'conversations:reply:assigned_only',
      'conversations:assign:all',
      'automations:manage:all',
      'deliveries:view:all',
      'reports:view:all',
      'media:view:all',
      'media:upload:all'
    ]
  },
  {
    code: 'sales_rep',
    label: 'Commercial',
    description: 'Gestion des prospects, conversations affectées et commandes commerciales.',
    permissions: [
      'crm:view:assigned_only',
      'crm:create:all',
      'crm:update:assigned_only',
      'catalog:view:all',
      'stocks:view:all',
      'orders:view:assigned_only',
      'orders:create:all',
      'orders:confirm:all',
      'conversations:view:assigned_only',
      'conversations:reply:assigned_only',
      'media:view:all',
      'media:upload:all'
    ]
  },
  {
    code: 'stock_manager',
    label: 'Gestionnaire de stock',
    description: 'Gestion catalogue (hors prix/coûts), mouvements de stock, inventaires et préparation.',
    permissions: [
      'catalog:view:all',
      'catalog:create:all',
      'catalog:update:all',
      'stocks:view:all',
      'stocks:entry:all',
      'stocks:adjust:all',
      'stocks:approve:all',
      'stocks:manage:all',
      'stocks:transfer:all',
      'procurement:view:all',
      'orders:view:all',
      'orders:prepare:assigned_only',
      'deliveries:view:all',
      'imports:execute:all',
      'media:view:all',
      'media:upload:all'
    ]
  },
  {
    code: 'logistics_manager',
    label: 'Responsable logistique',
    description: 'Organisation, affectation et suivi des missions de livraison.',
    permissions: [
      'crm:view:assigned_only',
      'catalog:view:all',
      'stocks:view:all',
      'orders:view:all',
      'deliveries:view:all',
      'deliveries:manage:all',
      'deliveries:optimize:all',
      'finances:view:all',
      'media:view:all',
      'media:upload:all'
    ]
  },
  {
    code: 'courier',
    label: 'Livreur / Agent terrain',
    description: 'Exécution des missions assignées, preuves terrain et déclarations d’encaissement.',
    permissions: [
      'deliveries:execute:own',
      'finances:declare:own',
      'media:upload:all'
    ]
  },
  {
    code: 'accountant',
    label: 'Comptable / Financier',
    description: 'Vérification des paiements, validation des remises, écarts, coûts et exports financiers.',
    permissions: [
      'audit:view:finance',
      'crm:view:all',
      'catalog:view:all',
      'catalog:view_cost:all',
      'catalog:manage_cost:all',
      'stocks:view:all',
      'orders:view:all',
      'ai:view_costs:all',
      'deliveries:view:all',
      'finances:view:all',
      'finances:validate:all',
      'accounting:view:all',
      'accounting:manage:all',
      'payments:gateways:manage',
      'reports:view:all',
      'reports:export:all',
      'media:view:all',
      'procurement:view:all',
      'procurement:manage:all',
      'stocks:transfer:all',
      'currencies:manage:all',
      'analytics:predictive:view',
      'accounting:view:all'
    ]
  }
];
