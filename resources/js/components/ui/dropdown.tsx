import { cn } from '@/lib/utils';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export function Dropdown({
    trigger,
    children,
    align = 'end',
    side = 'bottom',
    className,
}: {
    trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
    children: (close: () => void) => ReactNode;
    align?: 'start' | 'end';
    side?: 'top' | 'bottom';
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;

        const onClick = (e: MouseEvent) => {
            if (!ref.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);

        document.addEventListener('mousedown', onClick);
        document.addEventListener('keydown', onKey);

        return () => {
            document.removeEventListener('mousedown', onClick);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (
        <div ref={ref} className="relative">
            {trigger({ open, toggle: () => setOpen((v) => !v) })}
            {open && (
                <div
                    className={cn(
                        'animate-fade-in-up absolute z-40 min-w-52 rounded-lg border border-line-strong bg-surface p-1 shadow-elevated',
                        align === 'end' ? 'right-0' : 'left-0',
                        side === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5',
                        className,
                    )}
                >
                    {children(() => setOpen(false))}
                </div>
            )}
        </div>
    );
}

export function DropdownItem({
    onClick,
    icon,
    children,
    danger,
}: {
    onClick: () => void;
    icon?: ReactNode;
    children: ReactNode;
    danger?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors',
                danger
                    ? 'text-danger hover:bg-danger-soft'
                    : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
            )}
        >
            {icon}
            {children}
        </button>
    );
}

export function DropdownSeparator() {
    return <div className="my-1 h-px bg-line" />;
}
