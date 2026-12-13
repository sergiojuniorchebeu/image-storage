import { cn } from '@/lib/utils';
import { Link, type InertiaLinkProps } from '@inertiajs/react';
import type { ButtonHTMLAttributes } from 'react';

const variants = {
    primary:
        'bg-brand text-brand-fg hover:bg-brand-hover',
    secondary:
        'border border-line-strong bg-surface-2 text-fg hover:border-fg-subtle/40 hover:bg-surface-3',
    outline: 'border border-line-strong bg-transparent text-fg hover:bg-surface-2',
    ghost: 'bg-transparent text-fg-muted hover:bg-surface-2 hover:text-fg',
    danger: 'bg-tint text-tint-ink hover:bg-tint/75',
    'danger-soft':
        'border border-danger/25 bg-danger-soft text-danger hover:bg-danger/20',
};

const sizes = {
    xs: 'h-7 gap-1.5 rounded-md px-2.5 text-xs',
    sm: 'h-8 gap-1.5 rounded-md px-3 text-[13px]',
    md: 'h-9 gap-2 rounded-lg px-4 text-sm',
    lg: 'h-11 gap-2 rounded-lg px-5 text-[15px]',
    icon: 'h-8 w-8 rounded-md',
};

export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

const base =
    'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

export function buttonClasses(
    variant: ButtonVariant = 'primary',
    size: ButtonSize = 'md',
    className?: string,
) {
    return cn(base, variants[variant], sizes[size], className);
}

export function Button({
    className,
    variant = 'primary',
    size = 'md',
    type = 'button',
    ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'size'> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
}) {
    return (
        <button
            type={type}
            className={buttonClasses(variant, size, className)}
            {...props}
        />
    );
}

export function ButtonLink({
    className,
    variant = 'primary',
    size = 'md',
    ...props
}: Omit<InertiaLinkProps, 'size'> & { variant?: ButtonVariant; size?: ButtonSize }) {
    return <Link className={buttonClasses(variant, size, className)} {...props} />;
}
