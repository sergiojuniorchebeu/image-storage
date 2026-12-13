import { cn } from '@/lib/utils';

/** Small status light; the active state breathes gently. */
export function StatusDot({ active, className }: { active: boolean; className?: string }) {
    return (
        <span className={cn('relative flex h-1.5 w-1.5', className)}>
            {active && (
                <span className="animate-soft-ping absolute inset-0 rounded-full bg-success" />
            )}
            <span
                className={cn(
                    'relative h-1.5 w-1.5 rounded-full',
                    active ? 'bg-success' : 'bg-line-strong',
                )}
            />
        </span>
    );
}
