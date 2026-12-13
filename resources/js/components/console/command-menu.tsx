import {
    BookIcon,
    CornerDownLeftIcon,
    HomeIcon,
    KeyIcon,
    LogOutIcon,
    MoonIcon,
    SearchIcon,
    UsersIcon,
    type IconComponent,
} from '@/components/icons';
import { TILE, SERVICE_ORDER, SERVICES } from '@/lib/services';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { router, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Command = {
    id: string;
    group: string;
    label: string;
    hint?: string;
    icon: IconComponent;
    service?: boolean;
    run: () => void;
};

/** ⌘K palette: jump anywhere in the console from the keyboard. */
export function CommandMenu({
    open,
    onClose,
}: {
    open: boolean;
    onClose: () => void;
}) {
    const { auth } = usePage().props;
    const { theme, toggle } = useTheme();
    const [query, setQuery] = useState('');
    const [index, setIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);

    const commands = useMemo<Command[]>(() => {
        const go = (href: string) => () => router.visit(href);
        const isAdmin = auth.user?.role === 'admin';

        const navigation: Command[] = isAdmin
            ? [
                  {
                      id: 'admin',
                      group: 'Navigation',
                      label: 'Utilisateurs',
                      icon: UsersIcon,
                      run: go('/admin'),
                  },
              ]
            : [
                  {
                      id: 'home',
                      group: 'Navigation',
                      label: 'Vue d’ensemble',
                      icon: HomeIcon,
                      run: go('/dashboard'),
                  },
                  ...SERVICE_ORDER.filter((key) => SERVICES[key].href).map(
                      (key) => ({
                          id: key,
                          group: 'Services',
                          label: SERVICES[key].name,
                          hint: SERVICES[key].tagline,
                          icon: SERVICES[key].icon,
                          service: true,
                          run: go(SERVICES[key].href!),
                      }),
                  ),
                  {
                      id: 'keys',
                      group: 'Navigation',
                      label: 'Clé projet',
                      icon: KeyIcon,
                      run: go('/dashboard/api-keys'),
                  },
              ];

        return [
            ...navigation,
            {
                id: 'docs',
                group: 'Ressources',
                label: 'Documentation',
                icon: BookIcon,
                run: go('/docs'),
            },
            {
                id: 'theme',
                group: 'Préférences',
                label:
                    theme === 'light'
                        ? 'Passer en thème sombre'
                        : 'Passer en thème clair',
                icon: MoonIcon,
                run: toggle,
            },
            {
                id: 'logout',
                group: 'Compte',
                label: 'Se déconnecter',
                icon: LogOutIcon,
                run: () => router.post('/logout'),
            },
        ];
    }, [auth.user?.role, theme, toggle]);

    const results = commands.filter((command) =>
        `${command.label} ${command.hint ?? ''} ${command.group}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
    );

    useEffect(() => {
        if (!open) return;
        setQuery('');
        setIndex(0);
        requestAnimationFrame(() => inputRef.current?.focus());
    }, [open]);

    useEffect(() => setIndex(0), [query]);

    if (!open || typeof document === 'undefined') return null;

    const execute = (command: Command | undefined) => {
        if (!command) return;
        onClose();
        command.run();
    };

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIndex((i) => Math.min(i + 1, results.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIndex((i) => Math.max(i - 1, 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            execute(results[index]);
        } else if (e.key === 'Escape') {
            onClose();
        }
    };

    let lastGroup = '';

    return createPortal(
        <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[14vh]">
            <div
                className="animate-fade-in bg-overlay absolute inset-0 backdrop-blur-[2px]"
                onClick={onClose}
            />
            <div
                role="dialog"
                aria-label="Palette de commandes"
                className="animate-fade-in-up border-line-strong bg-surface shadow-elevated relative w-full max-w-lg overflow-hidden rounded-2xl border"
                onKeyDown={onKeyDown}
            >
                <div className="border-line flex items-center gap-3 border-b px-4">
                    <SearchIcon className="text-fg-subtle" />
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Rechercher une page ou une action…"
                        className="text-fg placeholder:text-fg-subtle h-12 flex-1 bg-transparent text-sm outline-none"
                    />
                    <kbd className="border-line-strong text-fg-subtle rounded border px-1.5 py-0.5 font-mono text-[10px]">
                        ESC
                    </kbd>
                </div>
                <ul className="max-h-80 overflow-y-auto p-2">
                    {results.length === 0 && (
                        <li className="text-fg-subtle px-3 py-8 text-center text-sm">
                            Aucun résultat
                        </li>
                    )}
                    {results.map((command, i) => {
                        const header =
                            command.group !== lastGroup ? command.group : null;
                        lastGroup = command.group;
                        const Icon = command.icon;

                        return (
                            <li key={command.id}>
                                {header && (
                                    <p className="text-fg-subtle px-3 pt-2 pb-1 text-[11px] font-medium">
                                        {header}
                                    </p>
                                )}
                                <button
                                    type="button"
                                    onMouseMove={() => setIndex(i)}
                                    onClick={() => execute(command)}
                                    className={cn(
                                        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                                        i === index
                                            ? 'bg-surface-2 text-fg'
                                            : 'text-fg-muted',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'flex h-6 w-6 items-center justify-center rounded-md',
                                            command.service
                                                ? TILE
                                                : 'bg-surface-3 text-fg-muted',
                                        )}
                                    >
                                        <Icon size={13} />
                                    </span>
                                    <span className="flex-1">
                                        {command.label}
                                    </span>
                                    {command.hint && (
                                        <span className="text-fg-subtle text-xs">
                                            {command.hint}
                                        </span>
                                    )}
                                    {i === index && (
                                        <CornerDownLeftIcon
                                            size={13}
                                            className="text-fg-subtle"
                                        />
                                    )}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </div>,
        document.body,
    );
}
