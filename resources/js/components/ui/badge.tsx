import { cn } from '@/lib/utils';
import type { HTMLAttributes } from 'react';

const tones = {
    neutral: 'border-line-strong bg-surface-2 text-fg-muted',
    brand: 'border-accent/25 bg-accent-soft text-accent',
    success: 'border-success/25 bg-success-soft text-success',
    warning: 'border-warning/25 bg-warning-soft text-warning',
    danger: 'border-danger/25 bg-danger-soft text-danger',
    info: 'border-info/25 bg-info-soft text-info',
};

const dots = {
    neutral: 'bg-fg-subtle',
    brand: 'bg-accent',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    info: 'bg-info',
};

export type BadgeTone = keyof typeof tones;

export function Badge({
    className,
    tone = 'neutral',
    dot = false,
    children,
    ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone; dot?: boolean }) {
    return (
        <span
            className={cn(
                'inline-flex h-5 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium whitespace-nowrap',
                tones[tone],
                className,
            )}
            {...props}
        >
            {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dots[tone])} />}
            {children}
        </span>
    );
}
