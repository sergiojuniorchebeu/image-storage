import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export function Segmented<T extends string>({
    value,
    onChange,
    options,
    className,
}: {
    value: T;
    onChange: (value: T) => void;
    options: Array<{ value: T; label: ReactNode; title?: string }>;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'inline-flex h-8 items-center rounded-lg border border-line-strong bg-surface-2 p-0.5',
                className,
            )}
        >
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    title={option.title}
                    onClick={() => onChange(option.value)}
                    className={cn(
                        'inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors',
                        value === option.value
                            ? 'bg-surface-3 text-fg shadow-sm'
                            : 'text-fg-subtle hover:text-fg',
                    )}
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
}
