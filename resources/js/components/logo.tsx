import { cn } from '@/lib/utils';

export function LogoMark({ className }: { className?: string }) {
    return (
        <span
            className={cn(
                'bg-brand relative flex h-7 w-7 items-center justify-center rounded-lg',
                className,
            )}
        >
            <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
            >
                <path
                    d="M6 4h6.5a7.5 7.5 0 0 1 0 15H6V4Z"
                    stroke="var(--brand-fg)"
                    strokeWidth="2.6"
                    strokeLinejoin="round"
                />
                <circle cx="12" cy="11.5" r="2" fill="var(--brand-fg)" />
            </svg>
        </span>
    );
}

export function Logo({ className }: { className?: string }) {
    return (
        <span className={cn('flex items-center gap-2.5', className)}>
            <LogoMark />
            <span className="text-fg text-[15px] font-semibold tracking-tight">
                Cloudbase
            </span>
        </span>
    );
}
