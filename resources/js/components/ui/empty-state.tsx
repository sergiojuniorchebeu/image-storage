import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function EmptyState({
    icon,
    title,
    description,
    action,
    className,
}: {
    icon: ReactNode;
    title: string;
    description?: ReactNode;
    action?: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong px-6 py-14 text-center',
                className,
            )}
        >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-fg-muted">
                {icon}
            </span>
            <h3 className="mt-4 text-sm font-semibold text-fg">{title}</h3>
            {description && (
                <p className="mt-1 max-w-sm text-[13px] text-fg-muted">{description}</p>
            )}
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}
