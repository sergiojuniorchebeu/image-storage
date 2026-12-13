import { MoonIcon, SunIcon } from '@/components/icons';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }: { className?: string }) {
    const { theme, toggle } = useTheme();

    return (
        <button
            type="button"
            onClick={toggle}
            aria-label={
                theme === 'dark'
                    ? 'Passer en thème clair'
                    : 'Passer en thème sombre'
            }
            title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
            className={cn(
                'text-fg-muted hover:bg-surface-2 hover:text-fg flex h-8 w-8 items-center justify-center rounded-md transition-colors',
                className,
            )}
        >
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
    );
}
