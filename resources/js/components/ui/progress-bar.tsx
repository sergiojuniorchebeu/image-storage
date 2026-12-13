import { cn } from '@/lib/utils';

const fills = {
    brand: 'bg-brand',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
};

export function usageTone(percent: number): keyof typeof fills {
    if (percent >= 90) return 'danger';
    if (percent >= 70) return 'warning';
    return 'brand';
}

export function ProgressBar({
    value,
    tone,
    className,
}: {
    value: number;
    tone?: keyof typeof fills;
    className?: string;
}) {
    const clamped = Math.min(100, Math.max(0, value));

    return (
        <div
            className={cn('h-1.5 w-full overflow-hidden rounded-full bg-surface-3', className)}
            role="progressbar"
            aria-valuenow={Math.round(clamped)}
            aria-valuemin={0}
            aria-valuemax={100}
        >
            <div
                className={cn(
                    'h-full rounded-full transition-[width] duration-500',
                    fills[tone ?? usageTone(clamped)],
                )}
                style={{ width: `${Math.max(clamped, clamped > 0 ? 2 : 0)}%` }}
            />
        </div>
    );
}
