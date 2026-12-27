export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  destructive = false,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tchoply-confirm-title"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        zIndex: 50
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '28rem',
          backgroundColor: 'var(--tchoply-surface-card)',
          borderRadius: 'var(--tchoply-radius-lg)',
          padding: '1.25rem',
          border: '1px solid var(--tchoply-border-subtle)'
        }}
      >
        <h2 id="tchoply-confirm-title" style={{ margin: 0, fontSize: '1.1rem' }}>
          {title}
        </h2>
        <p style={{ margin: '0.5rem 0 1.25rem', fontSize: '0.9rem', color: 'var(--tchoply-ink-secondary)' }}>
          {description}
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: 'var(--tchoply-radius-sm)',
              border: '1px solid var(--tchoply-border-strong)',
              backgroundColor: 'var(--tchoply-surface-card)',
              cursor: 'pointer'
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: 'var(--tchoply-radius-sm)',
              border: 'none',
              backgroundColor: destructive
                ? 'var(--tchoply-status-danger-fg)'
                : 'var(--tchoply-brand-accent)',
              color: 'var(--tchoply-ink-inverse)',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
