import { TILE } from '@/lib/services';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function PageHeader({
    title,
    description,
    icon,
    badge,
    actions,
    className,
}: {
    title: string;
    description?: ReactNode;
    icon?: ReactNode;
    badge?: ReactNode;
    actions?: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between',
                className,
            )}
        >
            <div className="flex min-w-0 items-start gap-3.5">
                {icon && (
                    <span
                        className={cn(
                            'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                            TILE,
                        )}
                    >
                        {icon}
                    </span>
                )}
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-fg text-xl font-semibold tracking-tight">
                            {title}
                        </h1>
                        {badge}
                    </div>
                    {description && (
                        <p className="text-fg-muted mt-1 text-sm">
                            {description}
                        </p>
                    )}
                </div>
            </div>
            {actions && (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {actions}
                </div>
            )}
        </div>
    );
}
