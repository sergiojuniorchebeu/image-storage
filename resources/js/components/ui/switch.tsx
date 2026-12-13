import { cn } from '@/lib/utils';

export function Switch({
    checked,
    onChange,
    disabled,
    label,
}: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
    label?: string;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={cn(
                'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:cursor-not-allowed disabled:opacity-40',
                checked ? 'border-brand bg-brand' : 'border-line-strong bg-surface-3',
            )}
        >
            <span
                className={cn(
                    'inline-block h-3.5 w-3.5 rounded-full shadow transition-transform duration-200',
                    checked ? 'translate-x-[18px] bg-brand-fg' : 'translate-x-[2px] bg-white',
                )}
            />
        </button>
    );
}
