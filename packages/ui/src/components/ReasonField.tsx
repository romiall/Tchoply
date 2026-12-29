'use client';

import { Label, Textarea } from '../primitives/input';

export interface ReasonFieldProps {
  id: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  helperText?: string;
}

export function ReasonField({
  id,
  label = 'Motif obligatoire',
  value,
  onChange,
  placeholder = 'Précisez la raison métier de cette opération…',
  required = true,
  helperText
}: ReasonFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="ml-0.5 text-status-danger-fg">*</span> : null}
      </Label>
      <Textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        minLength={required ? 3 : undefined}
        rows={2}
      />
      {helperText ? <p className="text-xs text-ink-muted">{helperText}</p> : null}
    </div>
  );
}
