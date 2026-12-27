export interface ReasonFieldProps {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}

export function ReasonField({
  id,
  label = 'Motif obligatoire',
  value,
  onChange,
  placeholder = 'Précisez la raison métier de cette opération…',
  required = true
}: ReasonFieldProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
      <label
        htmlFor={id}
        style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--tchoply-ink-primary)' }}
      >
        {label}
        {required ? ' *' : ''}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        minLength={required ? 3 : undefined}
        rows={2}
        style={{
          width: '100%',
          padding: '0.5rem 0.65rem',
          borderRadius: 'var(--tchoply-radius-sm)',
          border: '1px solid var(--tchoply-border-strong)',
          fontFamily: 'inherit',
          fontSize: '0.875rem'
        }}
      />
    </div>
  );
}
