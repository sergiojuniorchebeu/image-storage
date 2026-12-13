import { cn } from '@/lib/utils';
import type { HTMLAttributes, ReactNode } from 'react';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            className={cn(
                'rounded-xl border border-line bg-surface',
                className,
            )}
            {...props}
        />
    );
}

export function CardHeader({
    title,
    description,
    actions,
    icon,
    className,
}: {
    title: ReactNode;
    description?: ReactNode;
    actions?: ReactNode;
    icon?: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex items-start justify-between gap-4 border-b border-line px-5 py-4',
                className,
            )}
        >
            <div className="flex min-w-0 items-start gap-3">
                {icon && (
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface-2 text-fg-muted">
                        {icon}
                    </span>
                )}
                <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-fg">{title}</h3>
                    {description && (
                        <p className="mt-0.5 text-[13px] text-fg-muted">{description}</p>
                    )}
                </div>
            </div>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
    );
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return <div className={cn('px-5 py-4', className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            className={cn(
                'flex items-center justify-between gap-3 rounded-b-xl border-t border-line bg-surface-2/50 px-5 py-3',
                className,
            )}
            {...props}
        />
    );
}
