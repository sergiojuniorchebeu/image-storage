import { CheckIcon, CopyIcon } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useState } from 'react';

export function useCopy(timeout = 1500) {
    const [copied, setCopied] = useState(false);

    const copy = async (value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), timeout);
        } catch {
            // Clipboard API unavailable — nothing we can do silently.
        }
    };

    return { copied, copy };
}

export function CopyButton({
    value,
    label,
    className,
}: {
    value: string;
    label?: string;
    className?: string;
}) {
    const { copied, copy } = useCopy();

    return (
        <button
            type="button"
            onClick={() => void copy(value)}
            title="Copier"
            className={cn(
                'inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-surface-2 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-3 hover:text-fg',
                label ? 'px-2.5' : 'w-7',
                className,
            )}
        >
            {copied ? (
                <CheckIcon size={14} className="text-success" />
            ) : (
                <CopyIcon size={14} />
            )}
            {label && (copied ? 'Copié' : label)}
        </button>
    );
}

/** A read-only, monospace value with a copy action — API URLs, keys, ids. */
export function CopyField({
    value,
    display,
    className,
}: {
    value: string;
    display?: string;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex h-9 min-w-0 items-center gap-2 rounded-lg border border-line-strong bg-surface-2 pr-1 pl-3',
                className,
            )}
        >
            <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg">
                {display ?? value}
            </code>
            <CopyButton value={value} />
        </div>
    );
}
