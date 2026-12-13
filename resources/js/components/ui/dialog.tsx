import { XIcon } from '@/components/icons';
import { Button, type ButtonVariant } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Dialog({
    open,
    onClose,
    title,
    description,
    children,
    footer,
    className,
}: {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    description?: ReactNode;
    children?: ReactNode;
    footer?: ReactNode;
    className?: string;
}) {
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return;

        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current();
        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [open]);

    if (!open || typeof document === 'undefined') return null;

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
            <div
                className="animate-fade-in absolute inset-0 bg-overlay backdrop-blur-sm"
                onClick={onClose}
            />
            <div
                role="dialog"
                aria-modal="true"
                className={cn(
                    'animate-fade-in-up relative w-full max-w-md rounded-xl border border-line-strong bg-surface shadow-elevated',
                    className,
                )}
            >
                <div className="flex items-start justify-between gap-4 px-5 pt-5">
                    <div>
                        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
                        {description && (
                            <p className="mt-1 text-sm text-fg-muted">{description}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="-mt-1 -mr-1 rounded-md p-1 text-fg-subtle hover:bg-surface-2 hover:text-fg"
                        aria-label="Fermer"
                    >
                        <XIcon />
                    </button>
                </div>
                {children && <div className="px-5 pt-4">{children}</div>}
                {footer && (
                    <div className="mt-5 flex justify-end gap-2 rounded-b-xl border-t border-line bg-surface-2/50 px-5 py-3">
                        {footer}
                    </div>
                )}
            </div>
        </div>,
        document.body,
    );
}

/** Replaces window.confirm() with an in-app dialog. */
export function ConfirmDialog({
    open,
    onClose,
    onConfirm,
    title,
    description,
    confirmLabel = 'Confirmer',
    variant = 'danger',
    processing = false,
    children,
}: {
    open: boolean;
    onClose: () => void;
    onConfirm: () => void;
    title: ReactNode;
    description?: ReactNode;
    confirmLabel?: string;
    variant?: ButtonVariant;
    processing?: boolean;
    children?: ReactNode;
}) {
    return (
        <Dialog
            open={open}
            onClose={onClose}
            title={title}
            description={description}
            footer={
                <>
                    <Button variant="ghost" size="sm" onClick={onClose}>
                        Annuler
                    </Button>
                    <Button variant={variant} size="sm" onClick={onConfirm} disabled={processing}>
                        {confirmLabel}
                    </Button>
                </>
            }
        >
            {children}
        </Dialog>
    );
}
