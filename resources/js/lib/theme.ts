import { useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'cloudbase-theme';

export function useTheme() {
    const [theme, setTheme] = useState<Theme>('light');

    useEffect(() => {
        setTheme(
            document.documentElement.dataset.theme === 'dark'
                ? 'dark'
                : 'light',
        );
    }, []);

    const toggle = () => {
        const next: Theme = theme === 'light' ? 'dark' : 'light';
        document.documentElement.dataset.theme = next;
        setTheme(next);

        try {
            localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // Storage blocked — the choice simply won't persist.
        }
    };

    return { theme, toggle };
}
