import { AlertIcon, CheckIcon, InfoIcon, XIcon } from '@/components/icons';
import {
    dismissToast,
    toast,
    useToasts,
    type Toast,
    type ToastType,
} from '@/lib/toast';
import { cn } from '@/lib/utils';
import type { Page } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

const STYLES: Record<
    ToastType,
    { icon: typeof CheckIcon; tile: string; bar: string }
> = {
    success: {
        icon: CheckIcon,
        tile: 'bg-success-soft text-success',
        bar: 'bg-success',
    },
    error: {
        icon: AlertIcon,
        tile: 'bg-danger-soft text-danger',
        bar: 'bg-danger',
    },
    warning: {
        icon: AlertIcon,
        tile: 'bg-warning-soft text-warning',
        bar: 'bg-warning',
    },
    info: {
        icon: InfoIcon,
        tile: 'bg-brand-soft text-brand-ink',
        bar: 'bg-brand',
    },
};

/** Reads the server flash of a page and turns it into notifications. */
function notifyFromPage(page: Page) {
    const flash = (
        page.props as {
            flash?: { success?: string | null; error?: string | null };
        }
    ).flash;
    if (flash?.success) toast.success(flash.success);
    if (flash?.error) toast.error(flash.error);
}

function ToastItem({ item }: { item: Toast }) {
    const style = STYLES[item.type];
    const Icon = style.icon;
    const [paused, setPaused] = useState(false);
    const [leaving, setLeaving] = useState(false);
    const remaining = useRef(item.duration);
    const startedAt = useRef(Date.now());

    const close = () => {
        setLeaving(true);
        setTimeout(() => dismissToast(item.id), 180);
    };

    useEffect(() => {
        if (paused) return;
        startedAt.current = Date.now();
        const timer = setTimeout(close, remaining.current);

        return () => {
            clearTimeout(timer);
            remaining.current -= Date.now() - startedAt.current;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paused]);

    return (
        <li
            role={item.type === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            className={cn(
                'border-line-strong bg-surface shadow-elevated pointer-events-auto relative w-full overflow-hidden rounded-xl border transition-all duration-200',
                leaving ? 'translate-x-4 opacity-0' : 'animate-slide-in-right',
            )}
        >
            <div className="flex items-start gap-3 p-3.5 pr-10">
                <span
                    className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                        style.tile,
                    )}
                >
                    <Icon size={14} strokeWidth={2.25} />
                </span>
                <div className="min-w-0 pt-1">
                    <p className="text-fg text-[13px] leading-snug font-medium">
                        {item.title}
                    </p>
                    {item.description && (
                        <p className="text-fg-muted mt-0.5 text-xs leading-relaxed">
                            {item.description}
                        </p>
                    )}
                </div>
            </div>
            <button
                type="button"
                onClick={close}
                className="text-fg-subtle hover:bg-surface-2 hover:text-fg absolute top-3 right-3 rounded-md p-1 transition-colors"
                aria-label="Fermer la notification"
            >
                <XIcon size={13} />
            </button>
            <span
                aria-hidden="true"
                className={cn(
                    'absolute bottom-0 left-0 h-0.5 origin-left opacity-60',
                    style.bar,
                )}
                style={{
                    width: '100%',
                    animation: `toast-progress ${item.duration}ms linear forwards`,
                    animationPlayState: paused ? 'paused' : 'running',
                }}
            />
        </li>
    );
}

/**
 * Global notification stack, mounted once at the app root so toasts survive
 * page changes. Server flash messages are read on each successful response
 * only (not on history navigation), validation errors and network failures
 * are reported too.
 */
export function Toaster({ initialPage }: { initialPage?: Page }) {
    const toasts = useToasts();

    useEffect(() => {
        if (initialPage) notifyFromPage(initialPage);

        const offSuccess = router.on('success', (event) =>
            notifyFromPage(event.detail.page),
        );

        const offError = router.on('error', (event) => {
            const component = event.detail.page?.component ?? '';
            // Auth forms already show errors under each field.
            if (component.startsWith('auth/')) return;

            const messages = Object.values(event.detail.errors).filter(Boolean);
            if (messages.length === 0) return;

            toast.error(
                messages.length > 1
                    ? 'Certains champs sont invalides'
                    : 'Champ invalide',
                {
                    description: String(messages[0]),
                },
            );
        });

        const offNetwork = router.on('networkError', () => {
            toast.error('Connexion impossible', {
                description:
                    'Vérifiez votre connexion internet puis réessayez.',
            });
        });

        return () => {
            offSuccess();
            offError();
            offNetwork();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <ol
            aria-live="polite"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-[80] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:w-[380px] sm:items-end"
        >
            {toasts.map((item) => (
                <ToastItem key={item.id} item={item} />
            ))}
        </ol>
    );
}
