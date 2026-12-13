import { cn } from '@/lib/utils';

export type ValueType =
    | 'string'
    | 'number'
    | 'boolean'
    | 'null'
    | 'map'
    | 'array';

export function valueType(value: unknown): ValueType {
    if (value === null || value === undefined) return 'null';
    if (Array.isArray(value)) return 'array';
    if (typeof value === 'object') return 'map';
    if (typeof value === 'number') return 'number';
    if (typeof value === 'boolean') return 'boolean';

    return 'string';
}

/** One-line JSON preview for nested values, never multi-line. */
export function inlineJson(value: unknown, max = 80): string {
    const text = JSON.stringify(value) ?? '';

    return text.length > max ? `${text.slice(0, max)}…` : text;
}

/**
 * Compact, typed rendering of a single cell/field value, the way Firestore
 * and Supabase show data: strings plain, numbers and booleans highlighted,
 * nested objects summarised on one line.
 */
export function Value({
    value,
    className,
}: {
    value: unknown;
    className?: string;
}) {
    const type = valueType(value);

    if (type === 'null') {
        return (
            <span
                className={cn(
                    'text-fg-subtle font-mono text-[11px] italic',
                    className,
                )}
            >
                NULL
            </span>
        );
    }

    if (type === 'boolean') {
        return (
            <span
                className={cn(
                    'inline-flex rounded px-1.5 font-mono text-[11px]',
                    value
                        ? 'bg-success-soft text-success'
                        : 'bg-surface-3 text-fg-muted',
                    className,
                )}
            >
                {String(value)}
            </span>
        );
    }

    if (type === 'number') {
        return (
            <span
                className={cn(
                    'text-code-number font-mono tabular-nums',
                    className,
                )}
            >
                {String(value)}
            </span>
        );
    }

    if (type === 'map' || type === 'array') {
        const size =
            type === 'array'
                ? (value as unknown[]).length
                : Object.keys(value as object).length;

        return (
            <span
                className={cn('flex min-w-0 items-center gap-1.5', className)}
                title={JSON.stringify(value)}
            >
                <span className="bg-surface-3 text-fg-muted shrink-0 rounded px-1 font-mono text-[10px]">
                    {type === 'array' ? `[${size}]` : `{${size}}`}
                </span>
                <span className="text-fg-muted truncate font-mono">
                    {inlineJson(value)}
                </span>
            </span>
        );
    }

    return (
        <span className={cn('truncate', className)} title={String(value)}>
            {String(value)}
        </span>
    );
}

export function TypeBadge({ type }: { type: string }) {
    return (
        <span className="border-line text-fg-subtle inline-flex h-[18px] items-center rounded border px-1.5 font-mono text-[10px] uppercase">
            {type}
        </span>
    );
}
