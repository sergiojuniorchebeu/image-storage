import { useSyncExternalStore } from 'react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export type Toast = {
    id: number;
    type: ToastType;
    title: string;
    description?: string;
    duration: number;
    createdAt: number;
};

type Options = { description?: string; duration?: number };

const MAX_TOASTS = 4;
const DEDUPE_WINDOW_MS = 1500;
const DURATIONS: Record<ToastType, number> = {
    success: 4500,
    info: 4500,
    warning: 6000,
    error: 7000,
};

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach((listener) => listener());
}

function push(type: ToastType, title: string, options: Options = {}): number {
    // Same message fired twice in a row (double submit, flash + event…): show it once.
    const duplicate = toasts.find(
        (t) =>
            t.type === type &&
            t.title === title &&
            t.description === options.description &&
            Date.now() - t.createdAt < DEDUPE_WINDOW_MS,
    );
    if (duplicate) return duplicate.id;

    const toast: Toast = {
        id: nextId++,
        type,
        title,
        description: options.description,
        duration: options.duration ?? DURATIONS[type],
        createdAt: Date.now(),
    };
    toasts = [toast, ...toasts].slice(0, MAX_TOASTS);
    emit();

    return toast.id;
}

export function dismissToast(id: number) {
    toasts = toasts.filter((t) => t.id !== id);
    emit();
}

/** Imperative API, usable anywhere: toast.success('Fichier envoyé'). */
export const toast = {
    success: (title: string, options?: Options) =>
        push('success', title, options),
    error: (title: string, options?: Options) => push('error', title, options),
    info: (title: string, options?: Options) => push('info', title, options),
    warning: (title: string, options?: Options) =>
        push('warning', title, options),
    dismiss: dismissToast,
};

export function useToasts(): Toast[] {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);

            return () => listeners.delete(listener);
        },
        () => toasts,
        () => toasts,
    );
}
