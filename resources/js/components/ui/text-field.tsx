import { cn } from '@/lib/utils';
import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
    label?: string;
    error?: string;
    hint?: string;
    trailing?: ReactNode;
};

export const inputClasses =
    'h-10 w-full rounded-lg border border-line-strong bg-surface-2 px-3 text-sm text-fg placeholder:text-fg-subtle outline-none transition-[border-color,box-shadow] duration-150 focus:border-fg-subtle focus:ring-3 focus:ring-fg/5';

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
    function TextField(
        { label, error, hint, trailing, className, id, ...props },
        ref,
    ) {
        const inputId = id ?? props.name;

        return (
            <div className="flex flex-col gap-1.5">
                {(label || trailing) && (
                    <div className="flex items-center justify-between">
                        {label && (
                            <label htmlFor={inputId} className="text-[13px] font-medium text-fg-muted">
                                {label}
                            </label>
                        )}
                        {trailing}
                    </div>
                )}
                <input
                    ref={ref}
                    id={inputId}
                    aria-invalid={!!error}
                    className={cn(
                        inputClasses,
                        error && 'border-danger/60 focus:border-danger focus:ring-danger/20',
                        className,
                    )}
                    {...props}
                />
                {hint && !error && <p className="text-xs text-fg-subtle">{hint}</p>}
                {error && <p className="text-xs text-danger">{error}</p>}
            </div>
        );
    },
);
