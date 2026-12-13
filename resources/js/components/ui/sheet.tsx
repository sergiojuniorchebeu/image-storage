import { XIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Right-hand slide-over panel for details that shouldn't crowd the page. */
export function Sheet({
    open,
    onClose,
    title,
    children,
    footer,
    className,
}: {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
    className?: string;
}) {
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current();
        document.addEventListener('keydown', onKey);

        return () => document.removeEventListener('keydown', onKey);
    }, [open]);

    if (!open || typeof document === 'undefined') return null;

    return createPortal(
        <div className="fixed inset-0 z-50">
            <div className="animate-fade-in absolute inset-0 bg-overlay" onClick={onClose} />
            <aside
                role="dialog"
                aria-modal="true"
                className={cn(
                    'animate-slide-in-right absolute inset-y-2 right-2 flex w-[calc(100%-1rem)] max-w-md flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-elevated',
                    className,
                )}
            >
                <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
                    <h2 className="truncate text-[15px] font-semibold text-fg">{title}</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-md p-1 text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
                        aria-label="Fermer"
                    >
                        <XIcon />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto p-5">{children}</div>
                {footer && <div className="flex gap-2 border-t border-line p-4">{footer}</div>}
            </aside>
        </div>,
        document.body,
    );
}
