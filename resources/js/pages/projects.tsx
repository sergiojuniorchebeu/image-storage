import {
    CircuitBackdrop,
    GridBackdrop,
    PatternBackdrop,
    RingsBackdrop,
} from '@/components/backdrop';
import {
    BookIcon,
    CheckIcon,
    ChevronRightIcon,
    GridIcon,
    ListIcon,
    LogOutIcon,
    PlusIcon,
    SearchIcon,
} from '@/components/icons';
import { Logo } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import {
    Dropdown,
    DropdownItem,
    DropdownSeparator,
} from '@/components/ui/dropdown';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Segmented } from '@/components/ui/segmented';
import { StatusDot } from '@/components/ui/status-dot';
import { TextField, inputClasses } from '@/components/ui/text-field';
import { formatBytes, formatRelative, percentOf } from '@/lib/format';
import { SERVICE_ORDER, SERVICES, TILE } from '@/lib/services';
import { cn } from '@/lib/utils';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

type Project = {
    id: number;
    uuid: string;
    name: string;
    slug: string;
    plan: string;
    storage_quota_bytes: number;
    created_at: string;
    updated_at: string;
    enabled_services: string[];
    files_count: number;
    storage_used_bytes: number;
    auth_users_count: number;
    databases_count: number;
};

type View = 'grid' | 'list';
type Sort = 'recent' | 'name';

const VIEW_KEY = 'cloudbase-projects-view';

function slugPreview(name: string): string {
    return (
        name
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'mon-projet'
    );
}

function open(project: Project) {
    router.patch(`/dashboard/projects/${project.uuid}/select`, { open: true });
}

/** Railway-style row of service icons: tinted when on, ghosted when off. */
function ServiceIcons({
    enabled,
    size = 'md',
}: {
    enabled: string[];
    size?: 'sm' | 'md';
}) {
    return (
        <div className="flex items-center gap-1.5">
            {SERVICE_ORDER.map((key) => {
                const service = SERVICES[key];
                const on = enabled.includes(key);

                return (
                    <span
                        key={key}
                        title={`${service.name} · ${on ? 'activé' : 'désactivé'}`}
                        className={cn(
                            'flex items-center justify-center rounded-md transition-colors',
                            size === 'sm' ? 'h-6 w-6' : 'h-7 w-7',
                            on
                                ? TILE
                                : 'border-line-strong text-fg-subtle/60 border border-dashed',
                        )}
                    >
                        <service.icon size={size === 'sm' ? 12 : 13} />
                    </span>
                );
            })}
        </div>
    );
}

function ProjectAvatar({
    name,
    className,
}: {
    name: string;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'flex shrink-0 items-center justify-center rounded-xl font-semibold',
                TILE,
                className,
            )}
        >
            {name.charAt(0).toUpperCase()}
        </span>
    );
}

const COVERS = ['dots', 'grid', 'hatch'] as const;

/** A stable pattern per project, so each card is recognisable at a glance. */
function coverOf(project: Project): (typeof COVERS)[number] {
    let hash = 0;
    for (const char of project.uuid)
        hash = (hash * 31 + char.charCodeAt(0)) | 0;

    return COVERS[Math.abs(hash) % COVERS.length];
}

function ProjectCard({
    project,
    last,
    databaseLimit,
}: {
    project: Project;
    last: boolean;
    databaseLimit: number;
}) {
    const storage = percentOf(
        project.storage_used_bytes,
        project.storage_quota_bytes,
    );
    const active = project.enabled_services.length > 0;

    return (
        <button
            type="button"
            onClick={() => open(project)}
            className="group hover-lift border-line bg-surface hover:border-line-strong flex flex-col overflow-hidden rounded-2xl border text-left"
        >
            <div className="border-line bg-surface-2/40 relative h-20 overflow-hidden border-b">
                <PatternBackdrop pattern={coverOf(project)} fade="right" />
                {active && (
                    <CircuitBackdrop fade="right" className="opacity-70" />
                )}
                <span className="text-fg/[0.06] absolute -right-2 -bottom-8 font-mono text-[6.5rem] leading-none font-bold select-none">
                    {project.name.charAt(0).toUpperCase()}
                </span>
            </div>
            <div className="-mt-7 flex items-start gap-3 px-5 pb-4">
                <ProjectAvatar
                    name={project.name}
                    className="ring-surface relative h-12 w-12 text-lg ring-4"
                />
                <div className="min-w-0 flex-1 pt-8">
                    <div className="flex items-center gap-2">
                        <h2 className="text-fg truncate text-[15px] font-semibold">
                            {project.name}
                        </h2>
                        {last && <Badge className="shrink-0">Récent</Badge>}
                    </div>
                    <p className="text-fg-subtle mt-0.5 truncate font-mono text-xs">
                        cloudbase/{project.slug}
                    </p>
                </div>
                <span className="text-fg-subtle flex shrink-0 items-center gap-1.5 pt-8 text-[11px]">
                    <StatusDot active={active} />
                    {active ? 'Actif' : 'Inactif'}
                </span>
            </div>

            <div className="flex items-center justify-between px-5 pb-4">
                <ServiceIcons enabled={project.enabled_services} />
                <span className="text-fg-subtle text-[11px]">
                    {project.enabled_services.length} / {SERVICE_ORDER.length}{' '}
                    services
                </span>
            </div>

            <dl className="border-line grid grid-cols-3 border-y">
                <div className="px-5 py-3">
                    <dt className="text-fg-subtle text-[11px]">Stockage</dt>
                    <dd className="text-fg mt-1 text-[13px] font-medium tabular-nums">
                        {formatBytes(project.storage_used_bytes)}
                    </dd>
                    <ProgressBar value={storage} className="mt-1.5 h-1" />
                </div>
                <div className="border-line border-l px-4 py-3">
                    <dt className="text-fg-subtle text-[11px]">Utilisateurs</dt>
                    <dd className="text-fg mt-1 text-[13px] font-medium tabular-nums">
                        {project.auth_users_count}
                    </dd>
                </div>
                <div className="border-line border-l px-4 py-3">
                    <dt className="text-fg-subtle text-[11px]">Bases</dt>
                    <dd className="text-fg mt-1 text-[13px] font-medium tabular-nums">
                        {project.databases_count} / {databaseLimit}
                    </dd>
                </div>
            </dl>

            <div className="text-fg-subtle flex items-center justify-between px-5 py-3 text-xs">
                <span>Modifié {formatRelative(project.updated_at)}</span>
                <span className="text-fg-muted group-hover:text-fg flex items-center gap-1 font-medium transition-colors">
                    Ouvrir
                    <ChevronRightIcon
                        size={13}
                        className="transition-transform group-hover:translate-x-0.5"
                    />
                </span>
            </div>
        </button>
    );
}

function ProjectTable({
    projects,
    lastId,
    databaseLimit,
}: {
    projects: Project[];
    lastId: number | null;
    databaseLimit: number;
}) {
    return (
        <div className="border-line bg-surface overflow-hidden rounded-2xl border">
            <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-[13px]">
                    <thead>
                        <tr className="border-line bg-surface-2/60 text-fg-subtle border-b text-xs">
                            <th className="px-5 py-2.5 font-medium">Projet</th>
                            <th className="px-4 py-2.5 font-medium">
                                Services
                            </th>
                            <th className="px-4 py-2.5 font-medium">
                                Stockage
                            </th>
                            <th className="px-4 py-2.5 font-medium">
                                Utilisateurs
                            </th>
                            <th className="px-4 py-2.5 font-medium">Bases</th>
                            <th className="px-4 py-2.5 font-medium">Modifié</th>
                            <th className="w-10" />
                        </tr>
                    </thead>
                    <tbody>
                        {projects.map((project) => (
                            <tr
                                key={project.uuid}
                                onClick={() => open(project)}
                                className="group border-line hover:bg-surface-2/60 cursor-pointer border-b transition-colors last:border-0"
                            >
                                <td className="px-5 py-3">
                                    <div className="flex items-center gap-3">
                                        <ProjectAvatar
                                            name={project.name}
                                            className="h-8 w-8 text-sm"
                                        />
                                        <div className="min-w-0">
                                            <p className="text-fg flex items-center gap-2 truncate font-medium">
                                                {project.name}
                                                {lastId === project.id && (
                                                    <Badge>Récent</Badge>
                                                )}
                                            </p>
                                            <p className="text-fg-subtle truncate font-mono text-[11px]">
                                                cloudbase/{project.slug}
                                            </p>
                                        </div>
                                    </div>
                                </td>
                                <td className="px-4 py-3">
                                    <ServiceIcons
                                        enabled={project.enabled_services}
                                        size="sm"
                                    />
                                </td>
                                <td className="w-40 px-4 py-3">
                                    <p className="text-fg-muted tabular-nums">
                                        {formatBytes(
                                            project.storage_used_bytes,
                                        )}
                                    </p>
                                    <ProgressBar
                                        value={percentOf(
                                            project.storage_used_bytes,
                                            project.storage_quota_bytes,
                                        )}
                                        className="mt-1.5 h-1"
                                    />
                                </td>
                                <td className="text-fg-muted px-4 py-3 tabular-nums">
                                    {project.auth_users_count}
                                </td>
                                <td className="text-fg-muted px-4 py-3 tabular-nums">
                                    {project.databases_count} / {databaseLimit}
                                </td>
                                <td className="text-fg-muted px-4 py-3">
                                    {formatRelative(project.updated_at)}
                                </td>
                                <td className="pr-4">
                                    <ChevronRightIcon
                                        size={14}
                                        className="text-fg-subtle transition-transform group-hover:translate-x-0.5"
                                    />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function CreateProjectForm({ id }: { id: string }) {
    const [name, setName] = useState('');
    const [processing, setProcessing] = useState(false);

    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (processing) return;
        router.post(
            '/dashboard/projects',
            { name },
            {
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
            },
        );
    };

    return (
        <form id={id} onSubmit={submit} className="flex flex-col gap-3">
            <TextField
                label="Nom du projet"
                name="name"
                autoFocus
                required
                maxLength={80}
                placeholder="Mon application mobile"
                value={name}
                onChange={(e) => setName(e.target.value)}
                hint={`Identifiant : cloudbase/${slugPreview(name)}`}
            />
        </form>
    );
}

const INCLUDED = [
    'Storage, Database et Authentication',
    'Une clé projet dédiée',
    'Données isolées des autres projets',
];

function Onboarding({ firstName }: { firstName: string }) {
    return (
        <div className="border-line bg-surface relative overflow-hidden rounded-3xl border">
            <PatternBackdrop pattern="grid" fade="top" />
            <CircuitBackdrop className="hidden lg:block" />
            <div className="relative grid gap-10 p-8 sm:p-12 lg:grid-cols-[1.1fr_1fr] lg:items-center">
                <div>
                    <p className="text-fg-muted text-[13px]">
                        Bienvenue {firstName}
                    </p>
                    <h1 className="text-fg mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                        Créez votre premier projet
                    </h1>
                    <p className="text-fg-muted mt-3 max-w-md text-[15px] leading-relaxed">
                        Un projet est le backend d’une application : ses
                        services, ses clés et ses données vivent ensemble.
                    </p>
                    <ul className="mt-6 flex flex-col gap-2.5">
                        {INCLUDED.map((item) => (
                            <li
                                key={item}
                                className="text-fg-muted flex items-center gap-2.5 text-sm"
                            >
                                <span
                                    className={cn(
                                        'flex h-5 w-5 items-center justify-center rounded-full',
                                        TILE,
                                    )}
                                >
                                    <CheckIcon size={11} strokeWidth={2.5} />
                                </span>
                                {item}
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="border-line bg-surface shadow-elevated rounded-2xl border p-6">
                    <CreateProjectForm id="onboarding-project" />
                    <Button
                        type="submit"
                        form="onboarding-project"
                        className="mt-5 w-full"
                    >
                        Créer le projet
                    </Button>
                    <p className="text-fg-subtle mt-3 text-center text-xs">
                        Gratuit · services désactivés par défaut
                    </p>
                </div>
            </div>
        </div>
    );
}

function UserMenu() {
    const { auth } = usePage().props;
    const user = auth.user!;

    return (
        <Dropdown
            className="w-56"
            trigger={({ toggle }) => (
                <button
                    type="button"
                    onClick={toggle}
                    className="bg-tint text-tint-ink flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold"
                    aria-label="Compte"
                >
                    {user.name.charAt(0).toUpperCase()}
                </button>
            )}
        >
            {() => (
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
                        icon={<BookIcon />}
                        onClick={() => router.visit('/docs')}
                    >
                        Documentation
                    </DropdownItem>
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

export default function Projects({
    projects,
    lastProjectId,
    projectLimit,
    limits,
}: {
    projects: Project[];
    lastProjectId: number | null;
    projectLimit: number;
    limits: { databases: number };
}) {
    const { auth } = usePage().props;
    const firstName = auth.user?.name.split(' ')[0] ?? '';
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<Sort>('recent');
    const [view, setView] = useState<View>('grid');
    const [creating, setCreating] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);
    const limitReached = projects.length >= projectLimit;

    useEffect(() => {
        try {
            const saved = localStorage.getItem(VIEW_KEY);
            if (saved === 'grid' || saved === 'list') setView(saved);
        } catch {
            // Keep the default view.
        }

        const onKey = (e: KeyboardEvent) => {
            if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
                e.preventDefault();
                searchRef.current?.focus();
            }
        };
        document.addEventListener('keydown', onKey);

        return () => document.removeEventListener('keydown', onKey);
    }, []);

    const changeView = (next: View) => {
        setView(next);
        try {
            localStorage.setItem(VIEW_KEY, next);
        } catch {
            // Not persisted.
        }
    };

    const totals = useMemo(
        () => ({
            services: projects.reduce(
                (sum, p) => sum + p.enabled_services.length,
                0,
            ),
            users: projects.reduce((sum, p) => sum + p.auth_users_count, 0),
            bytes: projects.reduce((sum, p) => sum + p.storage_used_bytes, 0),
        }),
        [projects],
    );

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        const list = projects.filter((p) =>
            `${p.name} ${p.slug}`.toLowerCase().includes(q),
        );

        return [...list].sort((a, b) =>
            sort === 'name'
                ? a.name.localeCompare(b.name, 'fr')
                : new Date(b.updated_at).getTime() -
                  new Date(a.updated_at).getTime(),
        );
    }, [projects, query, sort]);

    return (
        <div className="bg-bg relative min-h-screen">
            <Head title="Projets" />

            <header className="border-line bg-surface/85 sticky top-0 z-30 border-b backdrop-blur-xl">
                <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link href="/" className="shrink-0">
                            <Logo />
                        </Link>
                        <span className="text-line-strong text-xl font-light">
                            /
                        </span>
                        <span className="flex min-w-0 items-center gap-2 text-[13px]">
                            <span className="text-fg truncate font-medium">
                                Espace de {firstName}
                            </span>
                            <Badge tone="brand">Gratuit</Badge>
                        </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Link
                            href="/docs"
                            className="text-fg-muted hover:bg-surface-2 hover:text-fg hidden h-8 items-center rounded-md px-2.5 text-[13px] font-medium sm:flex"
                        >
                            Docs
                        </Link>
                        <ThemeToggle />
                        <UserMenu />
                    </div>
                </div>
            </header>

            <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-14 h-[520px] overflow-hidden"
            >
                <PatternBackdrop pattern="dots" fade="top" />
            </div>

            <main className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6">
                {projects.length === 0 ? (
                    <Onboarding firstName={firstName} />
                ) : (
                    <>
                        <section className="border-line bg-surface relative overflow-hidden rounded-3xl border">
                            <GridBackdrop />
                            <RingsBackdrop className="hidden sm:block" />
                            <div className="relative flex flex-col gap-8 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
                                <div>
                                    <p className="text-fg-muted text-[13px]">
                                        Bonjour {firstName}
                                    </p>
                                    <h1 className="text-fg mt-1 text-3xl font-semibold tracking-tight">
                                        Projets
                                    </h1>
                                    <p className="text-fg-muted mt-2 max-w-md text-[13px] leading-relaxed">
                                        Chaque projet isole ses services, sa clé
                                        et ses données.
                                    </p>
                                </div>
                                <dl className="border-line bg-surface/80 grid grid-cols-2 overflow-hidden rounded-2xl border backdrop-blur sm:grid-cols-4">
                                    {[
                                        [
                                            'Projets',
                                            `${projects.length} / ${projectLimit}`,
                                        ],
                                        ['Services actifs', totals.services],
                                        ['Utilisateurs', totals.users],
                                        ['Stockage', formatBytes(totals.bytes)],
                                    ].map(([label, value], index) => (
                                        <div
                                            key={label}
                                            className={cn(
                                                'border-line px-5 py-3.5',
                                                index > 0 && 'sm:border-l',
                                                index % 2 === 1 && 'border-l',
                                                index > 1 &&
                                                    'border-t sm:border-t-0',
                                            )}
                                        >
                                            <dt className="text-fg-subtle text-[11px]">
                                                {label}
                                            </dt>
                                            <dd className="text-fg mt-1 text-lg font-semibold tabular-nums">
                                                {value}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        </section>

                        {/* Toolbar */}
                        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                            <div className="relative flex-1">
                                <SearchIcon
                                    size={15}
                                    className="text-fg-subtle pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                                />
                                <input
                                    ref={searchRef}
                                    type="search"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder="Rechercher un projet…"
                                    className={cn(
                                        inputClasses,
                                        'bg-surface h-9 pr-10 pl-9',
                                    )}
                                />
                                <kbd className="border-line-strong text-fg-subtle pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border px-1.5 font-mono text-[10px]">
                                    /
                                </kbd>
                            </div>
                            <div className="flex items-center gap-2">
                                <Segmented
                                    value={sort}
                                    onChange={setSort}
                                    options={[
                                        { value: 'recent', label: 'Récents' },
                                        { value: 'name', label: 'Nom' },
                                    ]}
                                    className="h-9"
                                />
                                <Segmented
                                    value={view}
                                    onChange={changeView}
                                    options={[
                                        {
                                            value: 'grid',
                                            label: <GridIcon size={14} />,
                                            title: 'Grille',
                                        },
                                        {
                                            value: 'list',
                                            label: <ListIcon size={14} />,
                                            title: 'Liste',
                                        },
                                    ]}
                                    className="h-9"
                                />
                                <Button
                                    onClick={() => setCreating(true)}
                                    disabled={limitReached}
                                    title={
                                        limitReached
                                            ? 'Limite de projets atteinte sur l’offre gratuite'
                                            : undefined
                                    }
                                >
                                    <PlusIcon size={15} /> Nouveau projet
                                </Button>
                            </div>
                        </div>

                        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_280px]">
                            <div className="min-w-0">
                                {visible.length === 0 ? (
                                    <div className="border-line-strong rounded-2xl border border-dashed px-6 py-16 text-center">
                                        <p className="text-fg text-sm font-medium">
                                            Aucun projet trouvé
                                        </p>
                                        <p className="text-fg-subtle mt-1 text-[13px]">
                                            Aucun projet ne correspond à «{' '}
                                            {query} ».
                                        </p>
                                    </div>
                                ) : view === 'grid' ? (
                                    <div className="grid gap-4 md:grid-cols-2">
                                        {visible.map((project) => (
                                            <ProjectCard
                                                key={project.uuid}
                                                project={project}
                                                last={
                                                    project.id === lastProjectId
                                                }
                                                databaseLimit={limits.databases}
                                            />
                                        ))}
                                    </div>
                                ) : (
                                    <ProjectTable
                                        projects={visible}
                                        lastId={lastProjectId}
                                        databaseLimit={limits.databases}
                                    />
                                )}
                            </div>

                            {/* Side panel, Vercel-style */}
                            <aside className="flex flex-col gap-4">
                                <div className="border-line bg-surface rounded-2xl border p-5">
                                    <div className="flex items-center justify-between">
                                        <p className="text-fg text-sm font-semibold">
                                            Offre gratuite
                                        </p>
                                        <Badge tone="brand">Gratuit</Badge>
                                    </div>
                                    <div className="mt-4">
                                        <div className="flex items-baseline justify-between text-[13px]">
                                            <span className="text-fg-muted">
                                                Projets
                                            </span>
                                            <span className="text-fg tabular-nums">
                                                {projects.length} /{' '}
                                                {projectLimit}
                                            </span>
                                        </div>
                                        <ProgressBar
                                            value={percentOf(
                                                projects.length,
                                                projectLimit,
                                            )}
                                            className="mt-2 h-1"
                                        />
                                    </div>
                                    <ul className="border-line text-fg-muted mt-5 flex flex-col gap-2 border-t pt-4 text-[13px]">
                                        {[
                                            '5 Mo de stockage par projet',
                                            `${limits.databases} base${limits.databases > 1 ? 's' : ''} de données par projet`,
                                            'Authentication : e-mail, code, Google, GitHub, passkeys',
                                            'Clé projet pk_live',
                                        ].map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-center gap-2"
                                            >
                                                <CheckIcon
                                                    size={13}
                                                    className="text-tint-ink"
                                                />
                                                {item}
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="border-line bg-surface rounded-2xl border p-2">
                                    <p className="text-fg-subtle px-3 pt-2 pb-1 text-xs font-medium">
                                        Ressources
                                    </p>
                                    {[
                                        [
                                            'Démarrage rapide',
                                            '/docs#quickstart',
                                        ],
                                        ['Clé projet', '/docs#cles'],
                                        ['SDK Flutter et PHP', '/docs#sdk'],
                                        ['Référence de l’API', '/docs#storage'],
                                    ].map(([label, href]) => (
                                        <Link
                                            key={href}
                                            href={href}
                                            className="group text-fg-muted hover:bg-surface-2 hover:text-fg flex items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors"
                                        >
                                            {label}
                                            <ChevronRightIcon
                                                size={13}
                                                className="text-fg-subtle transition-transform group-hover:translate-x-0.5"
                                            />
                                        </Link>
                                    ))}
                                </div>
                            </aside>
                        </div>
                    </>
                )}
            </main>

            <Dialog
                open={creating}
                onClose={() => setCreating(false)}
                title="Nouveau projet"
                description="Il démarre vide, avec tous les services désactivés."
                footer={
                    <>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCreating(false)}
                        >
                            Annuler
                        </Button>
                        <Button size="sm" type="submit" form="create-project">
                            Créer le projet
                        </Button>
                    </>
                }
            >
                <CreateProjectForm id="create-project" />
            </Dialog>
        </div>
    );
}
