import { CommandMenu } from '@/components/console/command-menu';
import { ConnectDialog } from '@/components/console/connect-dialog';
import {
    BookIcon,
    ChevronRightIcon,
    ChevronsUpDownIcon,
    HomeIcon,
    GridIcon,
    KeyIcon,
    LockIcon,
    LogOutIcon,
    MenuIcon,
    MoonIcon,
    PanelLeftIcon,
    PlugIcon,
    SearchIcon,
    SeedIcon,
    SettingsIcon,
    SunIcon,
    UsersIcon,
    XIcon,
    type IconComponent,
} from '@/components/icons';
import { Logo, LogoMark } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import {
    Dropdown,
    DropdownItem,
    DropdownSeparator,
} from '@/components/ui/dropdown';
import { StatusDot } from '@/components/ui/status-dot';
import { TILE, SERVICE_ORDER, SERVICES } from '@/lib/services';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Link, router, usePage } from '@inertiajs/react';
import {
    useEffect,
    useState,
    type PropsWithChildren,
    type ReactNode,
} from 'react';

const COLLAPSE_KEY = 'cloudbase-sidebar-collapsed';

type NavItem = {
    href: string;
    label: string;
    icon: IconComponent;
    service?: boolean;
    status?: 'on' | 'off';
    soon?: boolean;
    exact?: boolean;
};

type NavGroup = { title?: string; items: NavItem[] };

function useNavigation(): NavGroup[] {
    const { auth, enabledServices } = usePage().props;

    if (auth.user?.role === 'admin') {
        return [
            {
                title: 'Administration',
                items: [
                    { href: '/admin', label: 'Utilisateurs', icon: UsersIcon },
                ],
            },
        ];
    }

    return [
        {
            items: [
                {
                    href: '/dashboard',
                    label: 'Vue d’ensemble',
                    icon: HomeIcon,
                    exact: true,
                },
            ],
        },
        {
            title: 'Services',
            items: SERVICE_ORDER.map((key) => {
                const service = SERVICES[key];

                return {
                    href: service.href ?? '#',
                    label: service.name,
                    icon: service.icon,
                    service: true,
                    soon: !service.available,
                    status: enabledServices.includes(key) ? 'on' : 'off',
                };
            }),
        },
        {
            title: 'Projet',
            items: [
                {
                    href: '/dashboard/api-keys',
                    label: 'Clé projet',
                    icon: KeyIcon,
                },
                {
                    href: '/dashboard/functions?tab=secrets',
                    label: 'Secrets',
                    icon: LockIcon,
                },
                {
                    href: '/dashboard/seeds',
                    label: 'Seeders',
                    icon: SeedIcon,
                },
                {
                    href: '/dashboard/project',
                    label: 'Paramètres',
                    icon: SettingsIcon,
                },
                {
                    href: '/projects',
                    label: 'Tous les projets',
                    icon: GridIcon,
                },
            ],
        },
    ];
}

function isActive(url: string, item: NavItem) {
    // Links with a query (Secrets → /dashboard/functions?tab=secrets) match
    // the full URL; the page they open stays active only without that query.
    if (item.href.includes('?')) return url.startsWith(item.href);
    if (url.includes('tab=secrets') && item.href === '/dashboard/functions')
        return false;

    const path = url.split('?')[0];

    return item.exact ? path === item.href : path.startsWith(item.href);
}

/** Label that floats to the right of an icon-only sidebar item. */
function Tooltip({ label, show }: { label: string; show: boolean }) {
    if (!show) return null;

    return (
        <span className="border-line-strong bg-surface text-fg shadow-soft pointer-events-none absolute top-1/2 left-full z-50 ml-3 -translate-y-1/2 rounded-md border px-2 py-1 text-xs font-medium whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100">
            {label}
        </span>
    );
}

function SidebarNav({
    collapsed,
    onNavigate,
}: {
    collapsed: boolean;
    onNavigate?: () => void;
}) {
    const { url } = usePage();
    const groups = useNavigation();

    return (
        <nav className="flex flex-col gap-6">
            {groups.map((group, index) => (
                <div key={group.title ?? index}>
                    {group.title &&
                        (collapsed ? (
                            <div className="bg-line-strong mx-auto mb-2 h-px w-5" />
                        ) : (
                            <p className="text-fg-subtle mb-1.5 px-2.5 text-[11px] font-medium">
                                {group.title}
                            </p>
                        ))}
                    <ul className="flex flex-col gap-0.5">
                        {group.items.map((item) => {
                            const active = isActive(url, item);
                            const Icon = item.icon;

                            const content = (
                                <>
                                    <span
                                        className={cn(
                                            'flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors',
                                            item.service
                                                ? TILE
                                                : active
                                                  ? 'text-fg'
                                                  : 'text-fg-subtle group-hover:text-fg-muted',
                                            item.service &&
                                                !active &&
                                                item.status === 'off' &&
                                                'opacity-60',
                                        )}
                                    >
                                        <Icon size={14} />
                                    </span>
                                    {!collapsed && (
                                        <>
                                            <span className="flex-1 truncate">
                                                {item.label}
                                            </span>
                                            {item.soon ? (
                                                <span className="text-fg-subtle text-[10px]">
                                                    Bientôt
                                                </span>
                                            ) : item.status ? (
                                                <StatusDot
                                                    active={
                                                        item.status === 'on'
                                                    }
                                                />
                                            ) : null}
                                        </>
                                    )}
                                    <Tooltip
                                        label={item.label}
                                        show={collapsed}
                                    />
                                </>
                            );

                            const classes = cn(
                                'group relative flex h-9 items-center gap-2.5 rounded-lg text-[13px] font-medium transition-all duration-150',
                                collapsed ? 'w-9 justify-center' : 'px-1.5',
                                active
                                    ? 'bg-surface text-fg shadow-soft ring-line ring-1'
                                    : 'text-fg-muted hover:bg-surface/60 hover:text-fg',
                                item.soon && 'pointer-events-none opacity-50',
                            );

                            return (
                                <li
                                    key={item.label}
                                    className={cn(
                                        collapsed && 'flex justify-center',
                                    )}
                                >
                                    {item.soon ? (
                                        <span className={classes}>
                                            {content}
                                        </span>
                                    ) : (
                                        <Link
                                            href={item.href}
                                            className={classes}
                                            onClick={onNavigate}
                                        >
                                            {content}
                                        </Link>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ))}
        </nav>
    );
}

function ProjectSwitcher({ collapsed }: { collapsed: boolean }) {
    const { project, projects } = usePage().props;

    if (!project) {
        return collapsed ? null : (
            <div className="border-line bg-surface text-fg-muted rounded-lg border px-3 py-2 text-[12px]">
                Console d’administration
            </div>
        );
    }

    const avatar = (
        <span className="bg-tint text-tint-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold">
            {project.name.charAt(0).toUpperCase()}
        </span>
    );

    if (collapsed) {
        return (
            <Link
                href="/dashboard"
                className="group relative mx-auto flex w-9 justify-center"
            >
                {avatar}
                <Tooltip label={project.name} show />
            </Link>
        );
    }

    return (
        <Dropdown
            align="start"
            className="w-64"
            trigger={({ toggle }) => (
                <button
                    type="button"
                    onClick={toggle}
                    className="border-line bg-surface shadow-soft hover:border-line-strong flex w-full items-center gap-2.5 rounded-lg border p-1.5 pr-2.5 text-left transition-colors"
                >
                    {avatar}
                    <span className="min-w-0 flex-1">
                        <span className="text-fg block truncate text-[13px] font-medium">
                            {project.name}
                        </span>
                        <span className="text-fg-subtle block truncate text-[11px]">
                            Plan{' '}
                            {project.plan === 'free' ? 'gratuit' : project.plan}
                        </span>
                    </span>
                    <ChevronsUpDownIcon
                        size={14}
                        className="text-fg-subtle shrink-0"
                    />
                </button>
            )}
        >
            {(close) => (
                <>
                    <p className="text-fg-subtle px-2.5 py-1.5 text-[11px] font-medium">
                        VOS PROJETS
                    </p>
                    {projects.map((item: typeof project) => (
                        <DropdownItem
                            key={item.uuid}
                            onClick={() => {
                                router.patch(
                                    `/dashboard/projects/${item.uuid}/select`,
                                );
                                close();
                            }}
                        >
                            <span className="min-w-0 flex-1 truncate">
                                {item.name}
                            </span>
                            {item.uuid === project.uuid && (
                                <span className="text-brand text-xs">
                                    Actif
                                </span>
                            )}
                        </DropdownItem>
                    ))}
                    <DropdownSeparator />
                    <DropdownItem
                        onClick={() => router.visit('/dashboard/project')}
                        icon={<SettingsIcon />}
                    >
                        Paramètres du projet
                    </DropdownItem>
                </>
            )}
        </Dropdown>
    );
}

function SearchButton({
    collapsed,
    onClick,
}: {
    collapsed: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={cn(
                'group text-fg-subtle hover:bg-surface/60 hover:text-fg-muted relative flex h-9 items-center gap-2.5 rounded-lg text-[13px] transition-colors',
                collapsed ? 'mx-auto w-9 justify-center' : 'w-full px-2.5',
            )}
        >
            <SearchIcon size={15} />
            {!collapsed && (
                <>
                    <span className="flex-1 text-left">Rechercher…</span>
                    <kbd className="border-line-strong bg-surface rounded border px-1.5 font-mono text-[10px]">
                        ⌘K
                    </kbd>
                </>
            )}
            <Tooltip label="Rechercher (⌘K)" show={collapsed} />
        </button>
    );
}

function UserMenu({ collapsed }: { collapsed: boolean }) {
    const { auth } = usePage().props;
    const { theme, toggle } = useTheme();
    const user = auth.user!;

    return (
        <Dropdown
            side="top"
            align="start"
            className="w-56"
            trigger={({ toggle: open }) => (
                <button
                    type="button"
                    onClick={open}
                    className={cn(
                        'hover:bg-surface/60 flex items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors',
                        collapsed ? 'mx-auto' : 'w-full',
                    )}
                >
                    <span className="bg-tint text-tint-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                        {user.name.charAt(0).toUpperCase()}
                    </span>
                    {!collapsed && (
                        <span className="min-w-0 flex-1">
                            <span className="text-fg block truncate text-[13px] font-medium">
                                {user.name}
                            </span>
                            <span className="text-fg-subtle block truncate text-[11px]">
                                {user.email}
                            </span>
                        </span>
                    )}
                </button>
            )}
        >
            {(close) => (
                <>
                    <div className="px-2.5 py-2">
                        <p className="text-fg truncate text-[13px] font-medium">
                            {user.name}
                        </p>
                        <p className="text-fg-subtle truncate text-xs">
                            {user.email}
                        </p>
                    </div>
                    <DropdownSeparator />
                    <DropdownItem
                        icon={theme === 'dark' ? <SunIcon /> : <MoonIcon />}
                        onClick={() => {
                            toggle();
                            close();
                        }}
                    >
                        {theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
                    </DropdownItem>
                    <DropdownItem
                        icon={<BookIcon />}
                        onClick={() => router.visit('/docs')}
                    >
                        Documentation
                    </DropdownItem>
                    <DropdownSeparator />
                    <DropdownItem
                        danger
                        icon={<LogOutIcon />}
                        onClick={() => router.post('/logout')}
                    >
                        Se déconnecter
                    </DropdownItem>
                </>
            )}
        </Dropdown>
    );
}

function SidebarContent({
    collapsed,
    onToggle,
    onSearch,
    onNavigate,
}: {
    collapsed: boolean;
    onToggle?: () => void;
    onSearch: () => void;
    onNavigate?: () => void;
}) {
    return (
        <div className="flex h-full flex-col gap-4 p-3">
            <div
                className={cn(
                    'flex h-9 items-center',
                    collapsed ? 'justify-center' : 'justify-between pl-1.5',
                )}
            >
                <Link href="/" onClick={onNavigate}>
                    {collapsed ? <LogoMark /> : <Logo />}
                </Link>
                {onToggle && !collapsed && (
                    <button
                        type="button"
                        onClick={onToggle}
                        className="text-fg-subtle hover:bg-surface hover:text-fg rounded-md p-1.5 transition-colors"
                        aria-label="Réduire la barre latérale"
                        title="Réduire"
                    >
                        <PanelLeftIcon size={15} />
                    </button>
                )}
            </div>

            <ProjectSwitcher collapsed={collapsed} />
            <SearchButton collapsed={collapsed} onClick={onSearch} />

            <div
                className={cn(
                    '-mx-1 flex-1 px-1',
                    collapsed ? 'overflow-visible' : 'overflow-y-auto',
                )}
            >
                <SidebarNav collapsed={collapsed} onNavigate={onNavigate} />
            </div>

            <div className="flex flex-col gap-1">
                {onToggle && collapsed && (
                    <button
                        type="button"
                        onClick={onToggle}
                        className="group text-fg-subtle hover:bg-surface/60 hover:text-fg relative mx-auto flex h-9 w-9 items-center justify-center rounded-lg"
                        aria-label="Agrandir la barre latérale"
                    >
                        <PanelLeftIcon size={15} />
                        <Tooltip label="Agrandir" show />
                    </button>
                )}
                <UserMenu collapsed={collapsed} />
            </div>
        </div>
    );
}

export function ConsoleLayout({
    children,
    breadcrumb,
    actions,
}: PropsWithChildren<{ breadcrumb?: string; actions?: ReactNode }>) {
    const { project } = usePage().props;
    const [mobileOpen, setMobileOpen] = useState(false);
    const [connectOpen, setConnectOpen] = useState(false);
    const [commandOpen, setCommandOpen] = useState(false);
    const [collapsed, setCollapsed] = useState(false);

    useEffect(() => router.on('navigate', () => setMobileOpen(false)), []);

    useEffect(() => {
        try {
            setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
        } catch {
            // Storage unavailable: keep the default expanded sidebar.
        }

        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setCommandOpen((v) => !v);
            }
        };
        document.addEventListener('keydown', onKey);

        return () => document.removeEventListener('keydown', onKey);
    }, []);

    const toggleCollapsed = () => {
        setCollapsed((value) => {
            try {
                localStorage.setItem(COLLAPSE_KEY, value ? '0' : '1');
            } catch {
                // Not persisted, still toggles for this visit.
            }

            return !value;
        });
    };

    return (
        <div className="bg-bg min-h-screen">
            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 ease-out lg:block',
                    collapsed ? 'w-[68px]' : 'w-64',
                )}
            >
                <SidebarContent
                    collapsed={collapsed}
                    onToggle={toggleCollapsed}
                    onSearch={() => setCommandOpen(true)}
                />
            </aside>

            {mobileOpen && (
                <div className="fixed inset-0 z-50 lg:hidden">
                    <div
                        className="animate-fade-in bg-overlay absolute inset-0 backdrop-blur-sm"
                        onClick={() => setMobileOpen(false)}
                    />
                    <aside className="animate-fade-in-up border-line bg-bg absolute inset-y-0 left-0 w-72 border-r">
                        <button
                            type="button"
                            onClick={() => setMobileOpen(false)}
                            className="text-fg-subtle hover:text-fg absolute top-4 right-3 rounded-md p-1"
                            aria-label="Fermer le menu"
                        >
                            <XIcon />
                        </button>
                        <SidebarContent
                            collapsed={false}
                            onSearch={() => {
                                setMobileOpen(false);
                                setCommandOpen(true);
                            }}
                            onNavigate={() => setMobileOpen(false)}
                        />
                    </aside>
                </div>
            )}

            {/* Inset content panel */}
            <div
                className={cn(
                    'transition-[padding] duration-200 ease-out lg:py-2 lg:pr-2',
                    collapsed ? 'lg:pl-[68px]' : 'lg:pl-64',
                )}
            >
                <div className="bg-surface lg:border-line lg:shadow-soft min-h-screen lg:min-h-[calc(100vh-1rem)] lg:rounded-2xl lg:border">
                    <header className="border-line bg-surface/85 sticky top-0 z-20 flex h-14 items-center gap-3 border-b px-4 backdrop-blur-xl sm:px-6 lg:top-2 lg:rounded-t-2xl">
                        <button
                            type="button"
                            onClick={() => setMobileOpen(true)}
                            className="text-fg-muted hover:bg-surface-2 -ml-1 rounded-md p-1.5 lg:hidden"
                            aria-label="Ouvrir le menu"
                        >
                            <MenuIcon size={18} />
                        </button>

                        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]">
                            <span className="text-fg-subtle hidden truncate sm:inline">
                                {project?.name ?? 'Administration'}
                            </span>
                            {breadcrumb && (
                                <>
                                    <ChevronRightIcon
                                        size={13}
                                        className="text-fg-subtle/60 hidden shrink-0 sm:block"
                                    />
                                    <span className="text-fg truncate font-medium">
                                        {breadcrumb}
                                    </span>
                                </>
                            )}
                        </div>

                        <div className="flex items-center gap-1">
                            {actions}
                            {project && (
                                <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => setConnectOpen(true)}
                                >
                                    <PlugIcon size={14} />
                                    <span className="hidden sm:inline">
                                        Connecter
                                    </span>
                                </Button>
                            )}
                            <Link
                                href="/docs"
                                className="text-fg-muted hover:bg-surface-2 hover:text-fg hidden h-8 items-center rounded-md px-2.5 text-[13px] font-medium transition-colors sm:flex"
                            >
                                Docs
                            </Link>
                            <ThemeToggle />
                        </div>
                    </header>

                    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8 lg:px-12">
                        {children}
                    </main>
                </div>
            </div>

            {project && (
                <ConnectDialog
                    open={connectOpen}
                    onClose={() => setConnectOpen(false)}
                    projectRef={project.uuid}
                />
            )}
            <CommandMenu
                open={commandOpen}
                onClose={() => setCommandOpen(false)}
            />
        </div>
    );
}
