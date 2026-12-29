'use client';

import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer select-none',
  {
    variants: {
      variant: {
        default: 'bg-brand text-ink-inverse hover:bg-brand-strong shadow-card',
        secondary: 'bg-surface-muted text-ink-primary hover:bg-line-subtle border border-line-subtle',
        outline:
          'border border-line-strong bg-surface text-ink-primary hover:bg-surface-subtle hover:border-ink-muted/40 shadow-card',
        ghost: 'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary',
        destructive:
          'bg-status-danger-fg text-ink-inverse hover:opacity-90 shadow-card',
        'destructive-outline':
          'border border-status-danger-border bg-status-danger-bg text-status-danger-fg hover:bg-red-100/80',
        link: 'text-brand underline-offset-4 hover:underline p-0 h-auto'
      },
      size: {
        sm: 'h-8 px-3 text-xs rounded-sm',
        default: 'h-9 px-4 py-2',
        lg: 'h-11 px-5 text-sm rounded-md',
        touch: 'min-h-[44px] px-4 py-2.5 text-sm rounded-md',
        icon: 'h-9 w-9 p-0',
        'icon-sm': 'h-8 w-8 p-0'
      }
    },
    defaultVariants: {
      variant: 'default',
      size: 'default'
    }
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size, className }));
    if (asChild) {
      return (
        <Slot className={classes} ref={ref} {...props}>
          {children}
        </Slot>
      );
    }
    return (
      <button
        className={classes}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
