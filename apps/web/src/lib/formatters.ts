import { formatMoneyValue, type StatusTone } from '@tchoply/ui';

export interface StatusMeta {
  label: string;
  tone: StatusTone;
}

/**
 * Normalise le nom visible de l'instance pour éviter tout affichage de libellé
 * technique interne de recette (ex: « Gate Instance ») dans les écrans client.
 */
export function sanitizeBrandName(rawName: string | null | undefined): string {
  const value = (rawName ?? '').trim();
  if (!value) return 'Tchoply';
  if (/\bgate\b/i.test(value)) return 'Tchoply';
  return value;
}

/**
 * Normalise un nom d'utilisateur interne de test (ex: « Admin Gate V1 ») vers un
 * libellé métier propre tout en préservant les noms réels d'utilisateurs.
 */
export function sanitizeUserName(
  rawName: string | null | undefined,
  roleCodes: ReadonlyArray<string> = []
): string {
  const value = (rawName ?? '').trim();
  if (!value) return roleCodes[0] ? formatRoleLabel(roleCodes[0]) : 'Utilisateur';
  if (/\bgate\b/i.test(value)) {
    if (roleCodes.includes('admin') || /admin/i.test(value)) return 'Administrateur';
    if (roleCodes.includes('sales_rep') || /commercial/i.test(value)) return 'Commercial';
    if (roleCodes.includes('stock_manager') || /stock/i.test(value)) return 'Gestionnaire de stock';
    if (roleCodes.includes('logistics_manager') || /logistique/i.test(value)) return 'Responsable logistique';
    if (roleCodes.includes('courier') || /livreur/i.test(value)) return 'Livreur';
    if (roleCodes.includes('accountant') || /comptable/i.test(value)) return 'Comptable';
    return 'Utilisateur';
  }
  return value;
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrateur',
  director: 'Dirigeant',
  sales_manager: 'Responsable commercial',
  sales_rep: 'Commercial',
  stock_manager: 'Gestionnaire de stock',
  logistics_manager: 'Responsable logistique',
  courier: 'Livreur',
  accountant: 'Comptable'
};

export function formatRoleLabel(code: string): string {
  return ROLE_LABELS[code] ?? code;
}

export function formatRoleList(codes: ReadonlyArray<string>): string {
  if (codes.length === 0) return 'Utilisateur';
  return codes.map(formatRoleLabel).join(' · ');
}

export function formatCurrency(
  amountMinor: number,
  exponent: number,
  symbolOrCode: string
): string {
  return formatMoneyValue(amountMinor, exponent, symbolOrCode);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

export function getOrderStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'draft':
      return { label: 'Brouillon', tone: 'neutral' };
    case 'awaiting_confirmation':
      return { label: 'En attente de confirmation', tone: 'warning' };
    case 'confirmed':
      return { label: 'Confirmée', tone: 'info' };
    case 'preparing':
      return { label: 'En préparation', tone: 'info' };
    case 'ready':
      return { label: 'Prête à livrer', tone: 'info' };
    case 'in_delivery':
      return { label: 'En livraison', tone: 'info' };
    case 'delivery_issue':
      return { label: 'Incident livraison', tone: 'danger' };
    case 'delivered':
      return { label: 'Livrée', tone: 'success' };
    case 'cancelled':
      return { label: 'Annulée', tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function getReturnStatusMeta(status: string): StatusMeta | null {
  if (status === 'partial') return { label: 'Retour partiel', tone: 'warning' };
  if (status === 'full') return { label: 'Retour total', tone: 'danger' };
  return null;
}

export function getQuoteStatusMeta(status: string, isExpired = false): StatusMeta {
  if (isExpired && status !== 'converted' && status !== 'cancelled') {
    return { label: 'Expiré', tone: 'danger' };
  }
  switch (status) {
    case 'draft':
      return { label: 'Brouillon', tone: 'neutral' };
    case 'sent':
      return { label: 'Envoyé', tone: 'info' };
    case 'accepted':
      return { label: 'Accepté', tone: 'success' };
    case 'converted':
      return { label: 'Converti en commande', tone: 'success' };
    case 'cancelled':
      return { label: 'Annulé', tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function getContactLifecycleMeta(status: string): StatusMeta {
  switch (status) {
    case 'prospect':
      return { label: 'Prospect', tone: 'info' };
    case 'customer':
      return { label: 'Client', tone: 'success' };
    case 'archived':
      return { label: 'Archivé', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function getOpportunityStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'won':
      return { label: 'Gagnée', tone: 'success' };
    case 'lost':
      return { label: 'Perdue', tone: 'danger' };
    default:
      return { label: 'En cours', tone: 'info' };
  }
}

export function getConversationCycleMeta(status: string): StatusMeta {
  switch (status) {
    case 'new':
      return { label: 'Nouvelle', tone: 'info' };
    case 'open':
      return { label: 'Ouverte', tone: 'info' };
    case 'waiting':
      return { label: 'En attente', tone: 'warning' };
    case 'resolved':
      return { label: 'Résolue', tone: 'success' };
    case 'closed':
      return { label: 'Fermée', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function getConversationControlMeta(mode: string): StatusMeta {
  switch (mode) {
    case 'ai_active':
      return { label: 'IA active', tone: 'info' };
    case 'human_active':
      return { label: 'Prise en charge humaine', tone: 'success' };
    case 'ai_paused':
      return { label: 'IA en pause', tone: 'warning' };
    default:
      return { label: mode, tone: 'neutral' };
  }
}

export function formatPriorityLabel(priority: string): string {
  switch (priority) {
    case 'low':
      return 'Basse';
    case 'normal':
      return 'Normale';
    case 'high':
      return 'Haute';
    case 'urgent':
      return 'Urgente';
    default:
      return priority;
  }
}

export function formatMessageTypeLabel(type: string): string {
  switch (type) {
    case 'text':
      return 'Texte';
    case 'audio':
      return 'Note vocale';
    case 'image':
      return 'Image';
    case 'document':
      return 'Document';
    case 'template':
      return 'Modèle WhatsApp';
    case 'interactive':
      return 'Interactif';
    default:
      return type;
  }
}

export function formatMessageStatusLabel(status: string): string {
  switch (status) {
    case 'queued':
    case 'pending':
      return 'En file d’envoi';
    case 'accepted':
      return 'Accepté';
    case 'sent':
      return 'Envoyé';
    case 'delivered':
      return 'Remis';
    case 'read':
      return 'Lu';
    case 'received':
      return 'Reçu';
    case 'failed':
      return 'Échec d’envoi';
    default:
      return status;
  }
}

export function getStockMovementMeta(type: string): StatusMeta {
  switch (type) {
    case 'initial_entry':
      return { label: 'Stock initial', tone: 'info' };
    case 'entry':
      return { label: 'Entrée', tone: 'success' };
    case 'exit':
      return { label: 'Sortie', tone: 'warning' };
    case 'reservation':
      return { label: 'Réservation', tone: 'info' };
    case 'reservation_release':
      return { label: 'Libération', tone: 'neutral' };
    case 'delivery_consumption':
      return { label: 'Sortie livraison', tone: 'success' };
    case 'return_restock':
      return { label: 'Retour stock', tone: 'info' };
    case 'loss':
      return { label: 'Perte', tone: 'danger' };
    case 'adjustment':
    case 'inventory_adjustment':
      return { label: 'Ajustement', tone: 'warning' };
    default:
      return { label: type, tone: 'neutral' };
  }
}

export function getMissionStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'planned':
      return { label: 'Planifiée', tone: 'neutral' };
    case 'assigned':
      return { label: 'Affectée', tone: 'info' };
    case 'in_transit':
      return { label: 'En tournée', tone: 'info' };
    case 'arrived':
      return { label: 'Arrivé sur place', tone: 'info' };
    case 'delivered':
      return { label: 'Livrée', tone: 'success' };
    case 'failed':
      return { label: 'Échec livraison', tone: 'danger' };
    case 'rescheduled':
      return { label: 'Reportée', tone: 'warning' };
    case 'cancelled':
      return { label: 'Annulée', tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function formatProofTypeLabel(type: string): string {
  switch (type) {
    case 'photo':
      return 'Photo';
    case 'recipient_code':
      return 'Code destinataire';
    case 'signature':
      return 'Signature';
    case 'notes':
      return 'Commentaire';
    default:
      return type;
  }
}

export function getPaymentStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'declared':
      return { label: 'Déclaré (à vérifier)', tone: 'warning' };
    case 'verified':
      return { label: 'Vérifié', tone: 'success' };
    case 'rejected':
      return { label: 'Rejeté', tone: 'danger' };
    case 'compensated':
      return { label: 'Compensé', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function formatPaymentMethodLabel(code: string): string {
  switch (code) {
    case 'cash':
      return 'Espèces';
    case 'mobile_transfer':
      return 'Transfert mobile';
    case 'bank_transfer':
      return 'Virement bancaire';
    default:
      return code;
  }
}

export function getRemittanceStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'draft':
      return { label: 'Brouillon', tone: 'neutral' };
    case 'submitted':
      return { label: 'Soumise', tone: 'warning' };
    case 'under_review':
      return { label: 'En vérification', tone: 'info' };
    case 'validated':
      return { label: 'Validée', tone: 'success' };
    case 'validated_with_discrepancy':
      return { label: 'Validée avec écart', tone: 'danger' };
    case 'rejected':
      return { label: 'Rejetée', tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function getExpenseStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'draft':
      return { label: 'Brouillon', tone: 'warning' };
    case 'validated':
      return { label: 'Validée', tone: 'success' };
    case 'compensated':
      return { label: 'Annulée (compensée)', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function formatAutomationActionLabel(actionType: string): string {
  switch (actionType) {
    case 'send_whatsapp_template':
      return 'Envoi modèle WhatsApp';
    case 'send_whatsapp_text':
      return 'Message WhatsApp (24h)';
    case 'schedule_followup':
      return 'Relance différée';
    case 'escalate_human':
      return 'Transfert opérateur';
    case 'internal_alert':
      return 'Alerte interne';
    default:
      return actionType;
  }
}

export function getAutomationExecutionMeta(status: string): StatusMeta {
  switch (status) {
    case 'pending':
      return { label: 'En attente', tone: 'info' };
    case 'running':
      return { label: 'En cours', tone: 'info' };
    case 'succeeded':
      return { label: 'Exécutée', tone: 'success' };
    case 'skipped':
      return { label: 'Ignorée', tone: 'warning' };
    case 'retryable':
      return { label: 'Nouvelle tentative', tone: 'warning' };
    case 'failed':
      return { label: 'Échec', tone: 'danger' };
    case 'cancelled':
      return { label: 'Annulée', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function getCampaignStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'draft':
      return { label: 'Brouillon', tone: 'neutral' };
    case 'audience_ready':
      return { label: 'Audience prête', tone: 'info' };
    case 'pending_approval':
      return { label: 'À approuver', tone: 'warning' };
    case 'approved':
      return { label: 'Approuvée', tone: 'success' };
    case 'running':
      return { label: 'En cours d’envoi', tone: 'info' };
    case 'paused':
      return { label: 'En pause', tone: 'warning' };
    case 'completed':
      return { label: 'Terminée', tone: 'success' };
    case 'cancelled':
      return { label: 'Annulée', tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function formatImportTargetLabel(target: string): string {
  switch (target) {
    case 'contacts':
      return 'Contacts CRM';
    case 'catalog':
      return 'Catalogue produits';
    case 'initial_stock':
      return 'Stock initial';
    default:
      return target;
  }
}

export function getImportExportStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'created':
      return { label: 'Créé', tone: 'neutral' };
    case 'previewed':
      return { label: 'Prévisualisé', tone: 'warning' };
    case 'validated':
      return { label: 'Validé', tone: 'info' };
    case 'processing':
    case 'pending':
      return { label: 'En cours', tone: 'info' };
    case 'completed':
    case 'valid':
    case 'imported':
      return { label: status === 'valid' ? 'Valide' : status === 'imported' ? 'Intégrée' : 'Terminé', tone: 'success' };
    case 'completed_with_rejections':
      return { label: 'Terminé avec rejets', tone: 'warning' };
    case 'skipped':
      return { label: 'Ignorée', tone: 'neutral' };
    case 'invalid':
    case 'rejected':
    case 'failed':
      return { label: status === 'invalid' ? 'Invalide' : status === 'rejected' ? 'Rejetée' : 'Échec', tone: 'danger' };
    case 'cancelled':
      return { label: 'Annulé', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

export function formatExportTypeLabel(exportType: string): string {
  switch (exportType) {
    case 'portability':
      return 'Archive de portabilité';
    case 'analytical_orders':
      return 'Export commandes';
    case 'analytical_stocks':
      return 'Export stocks';
    case 'analytical_deliveries':
      return 'Export livraisons';
    case 'analytical_finances':
      return 'Export finances';
    default:
      return exportType;
  }
}

export function formatModuleTierLabel(tier: string): string {
  return tier === 'v1_extended' ? 'Module étendu' : 'Socle principal';
}

export function formatDocumentTypeLabel(docType: string): string {
  switch (docType) {
    case 'sales_order':
      return 'Commandes';
    case 'order_return':
      return 'Retours produits';
    case 'quote':
      return 'Devis';
    case 'inventory_count':
      return 'Inventaires';
    case 'delivery_mission':
      return 'Missions de livraison';
    case 'cash_remittance':
      return 'Remises de caisse';
    case 'purchase_order':
      return 'Bons de commande fournisseurs';
    case 'stock_transfer':
      return 'Transferts de stock';
    default:
      return docType;
  }
}

export function formatAiCategoryLabel(category: string): string {
  switch (category) {
    case 'text':
      return 'Texte conversationnel';
    case 'voice':
      return 'Transcription vocale';
    case 'media':
      return 'Analyse de médias';
    case 'tools':
      return 'Outils métier serveur';
    default:
      return category;
  }
}

export function getAiInteractionStatusMeta(status: string): StatusMeta {
  switch (status) {
    case 'completed':
      return { label: 'Terminée', tone: 'success' };
    case 'failed':
      return { label: 'Échec', tone: 'danger' };
    case 'fallback':
      return { label: 'Repli humain', tone: 'warning' };
    case 'cancelled_by_takeover':
      return { label: 'Annulée (reprise humaine)', tone: 'warning' };
    case 'running':
      return { label: 'En cours', tone: 'info' };
    default:
      return { label: 'Demandée', tone: 'info' };
  }
}

export function formatActorTypeLabel(actorType: string): string {
  switch (actorType) {
    case 'user':
      return 'Utilisateur';
    case 'ai':
      return 'Assistant IA';
    case 'system':
      return 'Système';
    case 'webhook':
      return 'Webhook externe';
    case 'automation':
      return 'Automatisation';
    default:
      return actorType;
  }
}

export function formatEntityTypeLabel(entityType: string): string {
  const map: Record<string, string> = {
    user: 'Utilisateur',
    role: 'Rôle',
    company_profile: 'Profil entreprise',
    module_activation: 'Module',
    numbering_rule: 'Numérotation',
    contact: 'Contact',
    opportunity: 'Opportunité',
    product: 'Produit',
    product_price: 'Tarif produit',
    stock_movement: 'Mouvement stock',
    inventory_count: 'Inventaire',
    sales_order: 'Commande',
    order_return: 'Retour commande',
    quote: 'Devis',
    conversation: 'Conversation',
    conversation_note: 'Note interne',
    delivery_mission: 'Mission livraison',
    sync_conflict: 'Conflit terrain',
    payment: 'Encaissement',
    cash_remittance: 'Remise de caisse',
    cash_discrepancy: 'Écart de caisse',
    expense: 'Dépense',
    automation: 'Automatisation',
    campaign: 'Campagne',
    import_batch: 'Import',
    export_job: 'Export',
    ai_configuration: 'Configuration IA',
    ai_prompt_profile: 'Consignes IA'
  };
  return map[entityType] ?? entityType;
}
