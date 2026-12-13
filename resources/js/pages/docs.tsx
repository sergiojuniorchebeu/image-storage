import {
    CircuitBackdrop,
    GridBackdrop,
    PatternBackdrop,
} from '@/components/backdrop';
import {
    ActivityIcon,
    AlertIcon,
    BookIcon,
    CheckIcon,
    ChevronRightIcon,
    CodeIcon,
    CopyIcon,
    DatabaseIcon,
    DownloadIcon,
    FileIcon,
    InfoIcon,
    KeyIcon,
    LockIcon,
    SeedIcon,
    PlugIcon,
    SearchIcon,
    ShieldIcon,
    StorageIcon,
    ZapIcon,
    type IconComponent,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { CodeBlock } from '@/components/ui/code-block';
import { useCopy } from '@/components/ui/copy-button';
import {
    Dropdown,
    DropdownItem,
    DropdownSeparator,
} from '@/components/ui/dropdown';
import { MarketingLayout } from '@/layouts/marketing-layout';
import { useApiBase } from '@/lib/api';
import { toMarkdown } from '@/lib/markdown';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { Head } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type NavItem = { id: string; label: string; icon: IconComponent };

const nav: Array<{ title: string; items: NavItem[] }> = [
    {
        title: 'Démarrer',
        items: [
            { id: 'introduction', label: 'Introduction', icon: BookIcon },
            { id: 'quickstart', label: 'Démarrage rapide', icon: ZapIcon },
            { id: 'cles', label: 'Clé projet', icon: KeyIcon },
            { id: 'acces', label: 'Accès depuis l’app', icon: PlugIcon },
            { id: 'regles', label: 'Règles de sécurité', icon: LockIcon },
            { id: 'seeders', label: 'Seeders', icon: SeedIcon },
            { id: 'sdk', label: 'SDK', icon: CodeIcon },
        ],
    },
    {
        title: 'Services',
        items: [
            { id: 'storage', label: 'Storage', icon: StorageIcon },
            { id: 'database', label: 'Database', icon: DatabaseIcon },
            { id: 'auth', label: 'Authentication', icon: ShieldIcon },
            { id: 'functions', label: 'Fonctions', icon: CodeIcon },
        ],
    },
    {
        title: 'Référence',
        items: [
            { id: 'limites', label: 'Limites', icon: ActivityIcon },
            { id: 'erreurs', label: 'Erreurs', icon: AlertIcon },
        ],
    },
];

const items = nav.flatMap((group) => group.items);
const ids = items.map((item) => item.id);

type Heading = { id: string; text: string; section: string };

function slugify(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

function textOf(node: ReactNode): string {
    if (typeof node === 'string' || typeof node === 'number')
        return String(node);
    if (Array.isArray(node)) return node.map(textOf).join('');

    return '';
}

const METHOD_STYLES: Record<string, string> = {
    GET: 'bg-info-soft text-info',
    POST: 'bg-success-soft text-success',
    PATCH: 'bg-warning-soft text-warning',
    PUT: 'bg-warning-soft text-warning',
    DELETE: 'bg-danger-soft text-danger',
};

function Endpoint({
    method,
    path,
    auth,
}: {
    method: string;
    path: string;
    auth: 'secret' | 'public';
}) {
    const { copied, copy } = useCopy();

    return (
        <div
            data-md="endpoint"
            data-md-method={method}
            data-md-path={path}
            data-md-auth={auth}
            className="group border-line bg-surface hover:border-line-strong flex items-center gap-3 rounded-xl border px-3 py-2 transition-colors"
        >
            <span
                className={cn(
                    'w-16 shrink-0 rounded-md py-0.5 text-center font-mono text-[11px] font-semibold',
                    METHOD_STYLES[method],
                )}
            >
                {method}
            </span>
            <code className="text-fg min-w-0 flex-1 truncate font-mono text-[13px]">
                {path.split(/(\{[^}]+\})/).map((part, i) =>
                    part.startsWith('{') ? (
                        <span key={i} className="text-brand-ink">
                            {part}
                        </span>
                    ) : (
                        part
                    ),
                )}
            </code>
            <Badge
                tone={auth === 'secret' ? 'neutral' : 'brand'}
                className="shrink-0"
            >
                {auth === 'secret' ? 'sk_live' : 'pk_live'}
            </Badge>
            <button
                type="button"
                onClick={() => void copy(path)}
                title="Copier le chemin"
                className="text-fg-subtle hover:bg-surface-2 hover:text-fg flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100"
            >
                {copied ? (
                    <CheckIcon size={12} className="text-success" />
                ) : (
                    <CopyIcon size={12} />
                )}
            </button>
        </div>
    );
}

function copyMarkdown(markdown: string, label: string) {
    void navigator.clipboard
        .writeText(markdown)
        .then(() =>
            toast.success(`${label} copiée en Markdown`, {
                description: `${markdown.length.toLocaleString('fr-FR')} caractères`,
            }),
        )
        .catch(() =>
            toast.error('Copie impossible', {
                description:
                    'Le navigateur a refusé l’accès au presse-papiers.',
            }),
        );
}

function Section({
    id,
    title,
    eyebrow,
    children,
}: {
    id: string;
    title: string;
    eyebrow?: string;
    children: ReactNode;
}) {
    const index = ids.indexOf(id);
    const previous = items[index - 1];
    const next = items[index + 1];
    const ref = useRef<HTMLElement>(null);

    return (
        <section
            ref={ref}
            id={id}
            className="border-line scroll-mt-28 border-b pt-14 pb-12 first:pt-0 last:border-0"
        >
            <div className="relative">
                <PatternBackdrop
                    pattern="dots"
                    fade="left"
                    className="-top-8 -bottom-4 -left-10 h-auto w-[70%] opacity-80"
                />
                {eyebrow && (
                    <p
                        data-md-skip
                        className="relative flex items-center gap-2 text-[12px] font-medium tracking-wide"
                    >
                        <span className="border-brand/30 bg-brand-soft text-brand-ink rounded-md border px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                            {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="text-brand-ink">{eyebrow}</span>
                    </p>
                )}
                <div className="relative mt-3 flex items-start justify-between gap-4">
                    <h2 className="group text-fg text-[1.7rem] leading-tight font-semibold tracking-tight">
                        {title}
                        <a
                            data-md-skip
                            href={`#${id}`}
                            className="text-fg-subtle ml-2 opacity-0 transition-opacity group-hover:opacity-100"
                            aria-label="Lien vers la section"
                        >
                            #
                        </a>
                    </h2>
                    <button
                        data-md-skip
                        type="button"
                        onClick={() =>
                            copyMarkdown(
                                toMarkdown(ref.current),
                                `Section « ${title} »`,
                            )
                        }
                        title="Copier cette section en Markdown"
                        className="border-line text-fg-muted hover:border-line-strong hover:text-fg mt-1 flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors"
                    >
                        <CopyIcon size={12} />{' '}
                        <span className="hidden sm:inline">Markdown</span>
                    </button>
                </div>
            </div>
            <div className="text-fg-muted [&_code]:text-fg [&_p>code]:bg-surface-2 [&_li>code]:bg-surface-2 mt-6 flex flex-col gap-5 text-[15px] leading-7 [&_code]:font-mono [&_code]:text-[13px] [&_li>code]:rounded-md [&_li>code]:px-1.5 [&_li>code]:py-0.5 [&_p>code]:rounded-md [&_p>code]:px-1.5 [&_p>code]:py-0.5">
                {children}
            </div>
            <nav data-md-skip className="mt-12 grid gap-3 sm:grid-cols-2">
                {previous ? (
                    <a
                        href={`#${previous.id}`}
                        className="group border-line hover:border-line-strong rounded-xl border p-4 transition-colors"
                    >
                        <span className="text-fg-subtle text-[11px]">
                            Précédent
                        </span>
                        <span className="text-fg mt-0.5 flex items-center gap-1.5 text-sm font-medium">
                            <ChevronRightIcon
                                size={13}
                                className="text-fg-subtle rotate-180 transition-transform group-hover:-translate-x-0.5"
                            />
                            {previous.label}
                        </span>
                    </a>
                ) : (
                    <span />
                )}
                {next && (
                    <a
                        href={`#${next.id}`}
                        className="group border-line hover:border-line-strong rounded-xl border p-4 text-right transition-colors"
                    >
                        <span className="text-fg-subtle text-[11px]">
                            Suivant
                        </span>
                        <span className="text-fg mt-0.5 flex items-center justify-end gap-1.5 text-sm font-medium">
                            {next.label}
                            <ChevronRightIcon
                                size={13}
                                className="text-fg-subtle transition-transform group-hover:translate-x-0.5"
                            />
                        </span>
                    </a>
                )}
            </nav>
        </section>
    );
}

function H3({ children }: { children: ReactNode }) {
    const id = slugify(textOf(children));

    return (
        <h3
            id={id}
            className="group text-fg mt-6 scroll-mt-28 text-lg font-semibold tracking-tight"
        >
            {children}
            <a
                data-md-skip
                href={`#${id}`}
                className="text-fg-subtle ml-2 opacity-0 transition-opacity group-hover:opacity-100"
                aria-label="Lien vers le titre"
            >
                #
            </a>
        </h3>
    );
}

function Callout({
    tone = 'info',
    children,
}: {
    tone?: 'info' | 'warning';
    children: ReactNode;
}) {
    return (
        <div
            data-md="callout"
            data-md-tone={tone}
            className={cn(
                'flex gap-3 rounded-r-xl border-l-2 py-3 pr-4 pl-4 text-[14px]',
                tone === 'warning'
                    ? 'border-warning bg-warning-soft'
                    : 'border-info bg-info-soft',
            )}
        >
            {tone === 'warning' ? (
                <AlertIcon
                    data-md-skip
                    className="text-warning mt-1 shrink-0"
                />
            ) : (
                <InfoIcon data-md-skip className="text-info mt-1 shrink-0" />
            )}
            <div className="text-fg-muted">{children}</div>
        </div>
    );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
    return (
        <div className="border-line overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-[13.5px]">
                <thead>
                    <tr className="border-line bg-surface-2/60 text-fg-subtle border-b text-xs">
                        {head.map((cell) => (
                            <th key={cell} className="px-4 py-2.5 font-medium">
                                {cell}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, index) => (
                        <tr
                            key={index}
                            className="border-line border-b last:border-0"
                        >
                            {row.map((cell, i) => (
                                <td
                                    key={i}
                                    className={cn(
                                        'px-4 py-2.5 align-top',
                                        i === 0
                                            ? 'text-fg whitespace-nowrap'
                                            : 'text-fg-muted',
                                    )}
                                >
                                    {cell}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function useActiveSection() {
    const [active, setActive] = useState(ids[0]);

    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries
                    .filter((e) => e.isIntersecting)
                    .sort(
                        (a, b) =>
                            a.boundingClientRect.top - b.boundingClientRect.top,
                    );
                if (visible[0]) setActive(visible[0].target.id);
            },
            { rootMargin: '-96px 0px -65% 0px' },
        );

        ids.forEach((id) => {
            const el = document.getElementById(id);
            if (el) observer.observe(el);
        });

        return () => observer.disconnect();
    }, []);

    return active;
}

/** Sub-headings of every section, read from the rendered page. */
function useHeadings(): Heading[] {
    const [headings, setHeadings] = useState<Heading[]>([]);

    useEffect(() => {
        setHeadings(
            ids.flatMap((section) =>
                Array.from(
                    document.querySelectorAll(`section#${section} h3[id]`),
                ).map((h) => ({
                    id: h.id,
                    text: (
                        h.firstChild?.textContent ??
                        h.textContent ??
                        ''
                    ).trim(),
                    section,
                })),
            ),
        );
    }, []);

    return headings;
}

function CopyPageMenu({
    article,
    activeId,
}: {
    article: () => HTMLElement | null;
    activeId: string;
}) {
    const activeLabel = items.find((item) => item.id === activeId)?.label ?? '';

    const pageMarkdown = () =>
        `# Documentation Cloudbase\n\n> Source : ${window.location.origin}/docs\n\n${toMarkdown(article())}`;

    const download = () => {
        const blob = new Blob([pageMarkdown()], {
            type: 'text/markdown;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const link = Object.assign(document.createElement('a'), {
            href: url,
            download: 'cloudbase-docs.md',
        });
        link.click();
        URL.revokeObjectURL(url);
        toast.success('cloudbase-docs.md téléchargé');
    };

    return (
        <div className="flex">
            <button
                type="button"
                onClick={() => copyMarkdown(pageMarkdown(), 'Documentation')}
                className="border-line-strong bg-surface text-fg hover:bg-surface-2 flex h-9 items-center gap-2 rounded-l-lg border px-3 text-[13px] font-medium transition-colors"
            >
                <CopyIcon size={14} /> Copier en Markdown
            </button>
            <Dropdown
                className="w-72"
                trigger={({ toggle }) => (
                    <button
                        type="button"
                        onClick={toggle}
                        aria-label="Plus d’options Markdown"
                        className="border-line-strong bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg flex h-9 items-center rounded-r-lg border border-l-0 px-2 transition-colors"
                    >
                        <ChevronRightIcon size={14} className="rotate-90" />
                    </button>
                )}
            >
                {(close) => (
                    <>
                        <DropdownItem
                            icon={<FileIcon size={14} />}
                            onClick={() => {
                                close();
                                copyMarkdown(pageMarkdown(), 'Documentation');
                            }}
                        >
                            <span className="flex flex-col">
                                <span className="text-fg">
                                    Copier toute la page
                                </span>
                                <span className="text-fg-subtle text-[11px]">
                                    Idéal pour un assistant IA ou un README
                                </span>
                            </span>
                        </DropdownItem>
                        <DropdownItem
                            icon={<CopyIcon size={14} />}
                            onClick={() => {
                                close();
                                copyMarkdown(
                                    toMarkdown(
                                        document.getElementById(activeId),
                                    ),
                                    `Section « ${activeLabel} »`,
                                );
                            }}
                        >
                            <span className="flex flex-col">
                                <span className="text-fg">
                                    Copier la section « {activeLabel} »
                                </span>
                                <span className="text-fg-subtle text-[11px]">
                                    Celle affichée à l’écran
                                </span>
                            </span>
                        </DropdownItem>
                        <DropdownSeparator />
                        <DropdownItem
                            icon={<DownloadIcon size={14} />}
                            onClick={() => {
                                close();
                                download();
                            }}
                        >
                            Télécharger cloudbase-docs.md
                        </DropdownItem>
                    </>
                )}
            </Dropdown>
        </div>
    );
}

export default function Docs() {
    const base = useApiBase();
    const active = useActiveSection();
    const headings = useHeadings();
    const articleRef = useRef<HTMLElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const [query, setQuery] = useState('');

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (
                e.key === '/' &&
                !['INPUT', 'TEXTAREA'].includes(
                    document.activeElement?.tagName ?? '',
                )
            ) {
                e.preventDefault();
                searchRef.current?.focus();
            }
        };
        document.addEventListener('keydown', onKey);

        return () => document.removeEventListener('keydown', onKey);
    }, []);

    const q = slugify(query);
    const filteredNav = useMemo(
        () =>
            nav
                .map((group) => ({
                    ...group,
                    items: group.items
                        .map((item) => ({
                            ...item,
                            matches: q
                                ? headings.filter(
                                      (h) =>
                                          h.section === item.id &&
                                          slugify(h.text).includes(q),
                                  )
                                : [],
                        }))
                        .filter(
                            (item) =>
                                !q ||
                                slugify(item.label).includes(q) ||
                                item.matches.length > 0,
                        ),
                }))
                .filter((group) => group.items.length > 0),
        [q, headings],
    );
    const toc = headings.filter((h) => h.section === active);

    return (
        <MarketingLayout>
            <Head title="Documentation" />

            <section className="border-line relative overflow-hidden border-b">
                <GridBackdrop spotlight />
                <CircuitBackdrop className="hidden md:block" />
                <div className="relative mx-auto flex max-w-[88rem] flex-col gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:flex-row lg:items-end lg:justify-between">
                    <div className="max-w-2xl">
                        <p className="text-fg-subtle flex items-center gap-1.5 text-[12px]">
                            Cloudbase <ChevronRightIcon size={11} />{' '}
                            Documentation
                        </p>
                        <h1 className="text-fg mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
                            Documentation
                        </h1>
                        <p className="text-fg-muted mt-4 max-w-xl text-[15px] leading-relaxed">
                            Deux lignes dans votre{' '}
                            <code className="text-fg font-mono text-[13px]">
                                .env
                            </code>
                            , et votre app utilise Storage, Database et
                            Authentication. Tout est ici, du premier appel aux
                            règles de sécurité.
                        </p>
                        <div className="mt-6 flex flex-wrap gap-2">
                            {[
                                {
                                    href: '#quickstart',
                                    label: 'Démarrage rapide',
                                    icon: ZapIcon,
                                },
                                {
                                    href: '#cles',
                                    label: 'Clé projet',
                                    icon: KeyIcon,
                                },
                                {
                                    href: '#regles',
                                    label: 'Règles',
                                    icon: LockIcon,
                                },
                                {
                                    href: '#auth',
                                    label: 'Authentication',
                                    icon: ShieldIcon,
                                },
                                { href: '#sdk', label: 'SDK', icon: CodeIcon },
                            ].map((link) => (
                                <a
                                    key={link.href}
                                    href={link.href}
                                    className="border-line bg-surface/80 text-fg-muted hover:border-line-strong hover:text-fg flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] backdrop-blur transition-colors"
                                >
                                    <link.icon
                                        size={13}
                                        className="text-brand-ink"
                                    />
                                    {link.label}
                                </a>
                            ))}
                        </div>
                    </div>
                    <div className="flex flex-col items-start gap-3 lg:items-end">
                        <div className="border-code-line bg-code flex items-center gap-2 rounded-xl border px-3.5 py-2.5 font-mono text-[12px] shadow-sm">
                            <span className="text-code-keyword">GET</span>
                            <span className="text-code-fg">
                                {base}/api/v1/project
                            </span>
                        </div>
                        <CopyPageMenu
                            article={() => articleRef.current}
                            activeId={active}
                        />
                    </div>
                </div>
            </section>

            <div className="mx-auto grid max-w-[88rem] gap-10 px-4 pt-10 pb-16 sm:px-6 lg:grid-cols-[250px_minmax(0,1fr)] xl:grid-cols-[250px_minmax(0,1fr)_220px]">
                {/* Sidebar */}
                <aside className="hidden lg:block">
                    <div className="sticky top-24 flex max-h-[calc(100vh-7rem)] flex-col gap-5 overflow-y-auto pr-2 pb-6">
                        <div className="relative">
                            <SearchIcon
                                size={14}
                                className="text-fg-subtle pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                            />
                            <input
                                ref={searchRef}
                                type="search"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Rechercher…"
                                className="border-line bg-surface text-fg placeholder:text-fg-subtle focus:border-line-strong h-9 w-full rounded-lg border pr-8 pl-8 text-[13px] outline-none"
                            />
                            <kbd className="border-line-strong text-fg-subtle pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border px-1.5 font-mono text-[10px]">
                                /
                            </kbd>
                        </div>
                        {filteredNav.length === 0 && (
                            <p className="text-fg-subtle px-2 text-[13px]">
                                Aucun résultat pour « {query} ».
                            </p>
                        )}
                        {filteredNav.map((group) => (
                            <div key={group.title}>
                                <p className="text-fg-subtle mb-1.5 px-2 text-[11px] font-semibold tracking-wide uppercase">
                                    {group.title}
                                </p>
                                <ul className="flex flex-col gap-0.5">
                                    {group.items.map((item) => (
                                        <li key={item.id}>
                                            <a
                                                href={`#${item.id}`}
                                                className={cn(
                                                    'flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] transition-colors',
                                                    active === item.id
                                                        ? 'bg-brand-soft text-brand-ink font-medium'
                                                        : 'text-fg-muted hover:bg-surface-2 hover:text-fg',
                                                )}
                                            >
                                                <item.icon
                                                    size={14}
                                                    className={
                                                        active === item.id
                                                            ? ''
                                                            : 'text-fg-subtle'
                                                    }
                                                />
                                                {item.label}
                                            </a>
                                            {item.matches.length > 0 && (
                                                <ul className="border-line mt-0.5 mb-1 ml-[1.1rem] border-l pl-3">
                                                    {item.matches.map((h) => (
                                                        <li key={h.id}>
                                                            <a
                                                                href={`#${h.id}`}
                                                                className="text-fg-muted hover:text-fg block truncate py-1 text-[12.5px]"
                                                            >
                                                                {h.text}
                                                            </a>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </aside>

                {/* Content */}
                <main className="min-w-0">
                    <select
                        aria-label="Aller à une section"
                        value={active}
                        onChange={(e) =>
                            document
                                .getElementById(e.target.value)
                                ?.scrollIntoView({ behavior: 'smooth' })
                        }
                        className="border-line bg-surface text-fg mb-10 h-10 w-full rounded-lg border px-3 text-sm lg:hidden"
                    >
                        {items.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.label}
                            </option>
                        ))}
                    </select>

                    <article ref={articleRef} className="max-w-3xl">
                        <Section
                            id="introduction"
                            eyebrow="Documentation"
                            title="Construire avec Cloudbase"
                        >
                            <p>
                                Cloudbase est un Backend-as-a-Service : chaque
                                compte possède un{' '}
                                <strong className="text-fg">projet</strong> qui
                                regroupe des services indépendants (Storage,
                                Database, Authentication) exposés via une API
                                REST sous <code>{base}/api/v1</code>.
                            </p>
                            <div className="grid gap-3 sm:grid-cols-3">
                                {[
                                    [
                                        'Storage',
                                        'Images et PDF avec URL publique.',
                                        '#storage',
                                    ],
                                    [
                                        'Database',
                                        'SQLite ou collections JSON.',
                                        '#database',
                                    ],
                                    [
                                        'Authentication',
                                        'Mot de passe, OTP, Google, GitHub, passkeys.',
                                        '#auth',
                                    ],
                                ].map(([title, text, href]) => (
                                    <a
                                        key={title}
                                        href={href}
                                        className="border-line bg-surface hover:border-line-strong rounded-xl border p-4 transition-colors"
                                    >
                                        <p className="text-fg text-sm font-semibold">
                                            {title}
                                        </p>
                                        <p className="text-fg-muted mt-1 text-[13px]">
                                            {text}
                                        </p>
                                    </a>
                                ))}
                            </div>
                        </Section>

                        <Section
                            id="quickstart"
                            eyebrow="Démarrer"
                            title="Démarrage rapide"
                        >
                            <ol className="marker:text-fg-subtle flex list-decimal flex-col gap-2 pl-5">
                                <li>
                                    Créez un compte : un projet gratuit est créé
                                    avec sa clé projet.
                                </li>
                                <li>
                                    Activez les services voulus (Storage,
                                    Database, Authentication) depuis la{' '}
                                    <strong className="text-fg">
                                        Vue d’ensemble
                                    </strong>
                                    . Rien d’autre à configurer.
                                </li>
                                <li>
                                    Page{' '}
                                    <strong className="text-fg">
                                        Clé projet
                                    </strong>{' '}
                                    → « Copier le .env » : deux lignes à coller
                                    dans votre app.
                                </li>
                                <li>Utilisez les services actifs :</li>
                            </ol>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: '.env',
                                        code: `CLOUDBASE_URL=${base}
CLOUDBASE_PROJECT_KEY=pk_live_…`,
                                    },
                                    {
                                        label: 'Flutter',
                                        code: `// flutter run --dart-define-from-file=.env
final cloudbase = CloudbaseClient.fromEnvironment();

await cloudbase.signIn(email: 'ada@example.com', password: '••••••••');
await cloudbase.collection('notes').add({'text': 'Bonjour'});
final file = await cloudbase.storage.upload(bytes: bytes, filename: 'photo.png');`,
                                    },
                                    {
                                        label: 'cURL',
                                        code: `curl ${base}/api/v1/project \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY"

# { "data": { "name": "Mon app", "services": { "storage": true, "database": true, "auth": true, "push": false } } }`,
                                    },
                                ]}
                            />
                        </Section>

                        <Section
                            id="cles"
                            eyebrow="Démarrer"
                            title="Clé projet"
                        >
                            <p>
                                Une seule clé suffit à une app : la{' '}
                                <strong className="text-fg">clé projet</strong>{' '}
                                (<code>pk_live_…</code>), envoyée dans l’en-tête{' '}
                                <code>X-Project-Key</code>. Comme la
                                configuration Firebase, elle peut être embarquée
                                dans une app mobile ou un site : ce sont les
                                règles de sécurité qui décident de ce que chacun
                                peut faire.
                            </p>
                            <Table
                                head={['Variable', 'Rôle']}
                                rows={[
                                    [
                                        <code key="u">CLOUDBASE_URL</code>,
                                        'Adresse de l’API',
                                    ],
                                    [
                                        <code key="k">
                                            CLOUDBASE_PROJECT_KEY
                                        </code>,
                                        'Identifie le projet ; donne accès aux services actifs',
                                    ],
                                ]}
                            />
                            <p>
                                Une fois l’utilisateur connecté, sa session part
                                dans <code>Authorization: Bearer …</code> (le
                                SDK le fait seul). Un service désactivé dans la
                                console répond <code>403</code>.
                            </p>
                            <Callout>
                                Facultatif : la{' '}
                                <strong className="text-fg">clé serveur</strong>{' '}
                                (<code>sk_live_…</code>) donne un accès complet
                                sans règles, pour un back-end à vous. Ne la
                                mettez jamais dans une app.
                            </Callout>
                            <H3>Clés serveur nommées</H3>
                            <p>
                                Dans Clé projet → Clés serveur nommées, créez
                                une clé par back-end ou script, avec seulement
                                les droits utiles : <code>storage.read</code>,{' '}
                                <code>storage.write</code>,{' '}
                                <code>database.read</code>,{' '}
                                <code>database.write</code>,{' '}
                                <code>functions.invoke</code>,{' '}
                                <code>admin</code>. Elle peut expirer (7 jours à
                                1 an), se révoque seule sans toucher aux autres,
                                et chaque appel est journalisé (méthode, chemin,
                                statut, IP). Un appel hors de ses droits répond{' '}
                                <code>403 scope_denied</code>.
                            </p>
                        </Section>

                        <Section
                            id="acces"
                            eyebrow="Démarrer"
                            title="Accès depuis l’app"
                        >
                            <p>
                                Les mêmes appels fonctionnent quel que soit le
                                type de base choisi dans la console :
                            </p>
                            <Table
                                head={['Base', 'Une collection devient…']}
                                rows={[
                                    [
                                        'Collections JSON',
                                        'Un ensemble de documents JSON libres',
                                    ],
                                    [
                                        'SQLite relationnel',
                                        'Une vraie table SQL (créée au premier ajout), une colonne par champ, ajoutée quand un nouveau champ apparaît. Visible et requêtable dans l’éditeur SQL.',
                                    ],
                                ]}
                            />
                            <p>
                                Si aucune base n’a été créée, une base
                                Collections l’est au premier document. Chaque
                                document ou fichier créé depuis une app garde
                                son auteur (<code>owner</code>). En SQL, les
                                colonnes <code>id</code>, <code>owner</code>,{' '}
                                <code>created_at</code> et{' '}
                                <code>updated_at</code> sont réservées ; les
                                objets et listes sont stockés en JSON (TEXT),
                                les booléens en INTEGER, et reviennent avec leur
                                type.
                            </p>
                            <H3>Documents</H3>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="GET"
                                    path="/api/v1/db/{collection}/documents"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/db/{collection}/documents"
                                    auth="public"
                                />
                                <Endpoint
                                    method="GET"
                                    path="/api/v1/db/{collection}/documents/{id}"
                                    auth="public"
                                />
                                <Endpoint
                                    method="PATCH"
                                    path="/api/v1/db/{collection}/documents/{id}"
                                    auth="public"
                                />
                                <Endpoint
                                    method="PUT"
                                    path="/api/v1/db/{collection}/documents/{id}"
                                    auth="public"
                                />
                                <Endpoint
                                    method="DELETE"
                                    path="/api/v1/db/{collection}/documents/{id}"
                                    auth="public"
                                />
                            </div>
                            <p>
                                <code>PATCH</code> fusionne les champs envoyés,{' '}
                                <code>PUT</code> remplace tout le document.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `final notes = cloudbase.collection('notes');

final note = await notes.add({'text': 'Bonjour', 'done': false});
await notes.update(note.id, {'done': true});      // fusion
final all = await notes.list();                   // les plus récents d’abord
await notes.delete(note.id);

// Storage, avec ses propres règles
final file = await cloudbase.storage.upload(bytes: bytes, filename: 'photo.png');
print(file['url']); // URL publique`,
                                    },
                                    {
                                        label: 'cURL',
                                        code: `curl -X POST ${base}/api/v1/db/notes/documents \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY" \\
  -H "Authorization: Bearer $ACCESS_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"data":{"text":"Bonjour","done":false}}'`,
                                    },
                                ]}
                            />
                        </Section>

                        <Section
                            id="regles"
                            eyebrow="Démarrer"
                            title="Règles de sécurité"
                        >
                            <p>
                                Dans la console (Storage ou Database → Règles de
                                sécurité), choisissez un modèle ou écrivez vos
                                propres règles. Elles s’appliquent dès la
                                publication.
                            </p>
                            <Table
                                head={['Mode', 'Effet']}
                                rows={[
                                    [
                                        <code key="t">Mode test</code>,
                                        'Par défaut : tout utilisateur connecté lit et écrit tout pendant 30 jours, puis les apps sont refusées (rules_expired).',
                                    ],
                                    [
                                        <code key="o">Chacun ses données</code>,
                                        'Chaque utilisateur ne voit, ne modifie et ne supprime que ce qu’il a créé.',
                                    ],
                                    [
                                        <code key="l">Serveur uniquement</code>,
                                        'Les apps sont refusées (rules_denied) ; seule la clé serveur fonctionne.',
                                    ],
                                    [
                                        <code key="c">Personnalisées</code>,
                                        'Vos règles, par collection et par opération. Les visiteurs non connectés peuvent être autorisés.',
                                    ],
                                ]}
                            />
                            <H3>Écrire ses règles</H3>
                            <p>
                                Un objet JSON : une entrée par collection (
                                <code>*</code> pour les autres), et pour chaque
                                opération (<code>read</code>,{' '}
                                <code>create</code>, <code>update</code>,{' '}
                                <code>delete</code>, ou <code>write</code> pour
                                les trois) une condition. Ce qui n’est couvert
                                par aucune règle est refusé.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Database',
                                        code: `{
    "posts": {
        "read": "true",
        "create": "auth != null && request.data.title is string",
        "update": "auth != null && resource.owner == auth.uid",
        "delete": "auth != null && resource.owner == auth.uid"
    },
    "notes": {
        "read": "auth != null && resource.owner == auth.uid",
        "write": "auth != null"
    },
    "*": { "read": "false", "write": "false" }
}`,
                                    },
                                    {
                                        label: 'Storage',
                                        code: `{
    "read": "true",
    "create": "auth != null && request.size < 5000000 && request.type in ['image/png', 'image/jpeg']",
    "delete": "resource.owner == auth.uid"
}`,
                                    },
                                ]}
                            />
                            <Table
                                head={['Variable', 'Contenu']}
                                rows={[
                                    [
                                        <code key="a">auth</code>,
                                        'null pour un visiteur, sinon { uid, email, email_verified, name, roles }',
                                    ],
                                    [
                                        <code key="r">resource</code>,
                                        'Document stocké { id, owner, data, created_at } ou fichier { id, owner, name, size, type }',
                                    ],
                                    [
                                        <code key="q">request</code>,
                                        'Database : { data } (document final, après fusion). Storage : { name, size, type }',
                                    ],
                                    [
                                        <code key="n">now</code>,
                                        'Heure actuelle (timestamp Unix, en secondes)',
                                    ],
                                ]}
                            />
                            <p>
                                Opérateurs :{' '}
                                <code>== != &lt; &lt;= &gt; &gt;=</code>,{' '}
                                <code>&amp;&amp; || !</code>, <code>in</code>{' '}
                                (liste, clés d’un objet, texte) et{' '}
                                <code>is</code> (<code>string</code>,{' '}
                                <code>number</code>, <code>bool</code>,{' '}
                                <code>map</code>, <code>list</code>,{' '}
                                <code>null</code>). Seul un résultat{' '}
                                <code>true</code> autorise.
                            </p>
                            <Callout tone="warning">
                                Dans une liste, les éléments refusés par{' '}
                                <code>read</code> sont retirés de la page. Une
                                règle contenant{' '}
                                <code>resource.owner == auth.uid</code> filtre
                                directement la requête : la pagination reste
                                exacte.
                            </Callout>

                            <H3>Rôles</H3>
                            <p>
                                Définissez les rôles du projet dans la console
                                (Authentication → Rôles), par exemple{' '}
                                <code>admin</code>, <code>editor</code>,{' '}
                                <code>premium</code>, et ceux donnés
                                automatiquement à l’inscription. Seuls la
                                console et un serveur (clé serveur) peuvent
                                changer les rôles d’un utilisateur, jamais
                                l’utilisateur lui-même. Les règles les lisent à
                                chaque requête : un changement s’applique
                                immédiatement.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Règles',
                                        code: `{
    "articles": {
        "read": "true",
        "write": "auth != null && ('editor' in auth.roles || 'admin' in auth.roles)"
    },
    "*": { "read": "auth != null", "write": "auth != null && 'admin' in auth.roles" }
}`,
                                    },
                                    {
                                        label: 'Serveur',
                                        code: `curl -X PUT ${base}/api/v1/admin/users/$USER_UUID/roles \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"roles":["editor","premium"]}'`,
                                    },
                                    {
                                        label: 'Flutter',
                                        code: `// Pour adapter l’interface : la sécurité vient des règles.
if (cloudbase.hasRole('editor')) showPublishButton();
print(cloudbase.roles); // [editor, premium]`,
                                    },
                                ]}
                            />
                        </Section>

                        <Section
                            id="seeders"
                            eyebrow="Démarrer"
                            title="Seeders"
                        >
                            <p>
                                Un seed décrit en JSON des utilisateurs, leurs
                                rôles et leurs documents, pour mettre un projet
                                de test ou de démo dans un état connu. Créez-le
                                dans la console (Seeders) ou envoyez-le depuis
                                un serveur.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'seed.json',
                                        code: `{
    "roles": ["admin", "editor"],
    "users": [
        { "ref": "ada", "email": "ada@example.com", "password": "motdepasse", "roles": ["admin"] },
        { "ref": "bob", "email": "bob@example.com", "password": "motdepasse", "roles": ["editor"] }
    ],
    "collections": {
        "articles": [
            { "owner": "@ada", "data": { "title": "Bienvenue", "reviewer": "@bob" } },
            { "title": "Sans auteur" }
        ]
    }
}`,
                                    },
                                    {
                                        label: 'Serveur / CI',
                                        code: `curl -X POST ${base}/api/v1/admin/seed \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"ci","reset":true,"seed":'"$(cat seed.json)"'}'`,
                                    },
                                ]}
                            />
                            <Table
                                head={['Clé', 'Contenu']}
                                rows={[
                                    [
                                        <code key="r">roles</code>,
                                        'Rôles ajoutés au projet s’ils n’existent pas (jamais retirés).',
                                    ],
                                    [
                                        <code key="u">users</code>,
                                        'email requis ; ref, password, name, roles, verified (true par défaut), disabled.',
                                    ],
                                    [
                                        <code key="c">collections</code>,
                                        '{ "owner": "@ref", "data": {…} } ou directement les données. Toute valeur "@ref" devient l’uuid de l’utilisateur.',
                                    ],
                                ]}
                            />
                            <Callout>
                                Relancer un seed est sans risque : les
                                utilisateurs sont retrouvés par e-mail et ses
                                documents sont remplacés. Un compte réel de même
                                e-mail n’est jamais modifié, et « Vider » ne
                                supprime que ce que le seed a créé. Dans la
                                console, « Données actuelles du projet » génère
                                un seed à partir de l’existant (sans mots de
                                passe).
                            </Callout>
                        </Section>

                        <Section id="sdk" eyebrow="Démarrer" title="SDK">
                            <p>
                                Des clients officiels sont disponibles dans le
                                dossier <code>sdk/</code> du projet :{' '}
                                <code>cloudbase_sdk</code> pour Flutter et{' '}
                                <code>Cloudbase\CloudbaseClient</code> pour PHP
                                / Laravel.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `import 'package:cloudbase_sdk/cloudbase_sdk.dart';

final cloudbase = CloudbaseClient.fromEnvironment(); // URL + clé projet du .env`,
                                    },
                                    {
                                        label: 'PHP',
                                        code: `use Cloudbase\\CloudbaseClient;

$cloudbase = new CloudbaseClient(
    baseUrl: '${base}',
    secretKey: env('CLOUDBASE_SECRET_KEY'),
);`,
                                    },
                                ]}
                            />
                        </Section>

                        <Section
                            id="storage"
                            eyebrow="Services"
                            title="Storage"
                        >
                            <p>
                                Envoyez des images (JPEG, PNG, WEBP) ou des PDF
                                et recevez une URL publique. Avec la clé projet,
                                les règles de sécurité de Storage s’appliquent ;
                                la clé serveur passe outre.
                            </p>

                            <H3>Envoyer un fichier</H3>
                            <Endpoint
                                method="POST"
                                path="/api/v1/files"
                                auth="public"
                            />
                            <p>
                                Requête <code>multipart/form-data</code> avec le
                                champ <code>file</code>.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `final file = await cloudbase.storage.upload(bytes: bytes, filename: 'photo.jpg');
print(file['url']);`,
                                    },
                                    {
                                        label: 'cURL',
                                        code: `curl -X POST ${base}/api/v1/files \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY" \\
  -H "Authorization: Bearer $ACCESS_TOKEN" \\
  -F "file=@photo.jpg"`,
                                    },
                                    {
                                        label: 'Réponse 201',
                                        code: `{
  "data": {
    "id": 42,
    "uuid": "c3a1e6f0-…",
    "original_name": "photo.jpg",
    "mime_type": "image/jpeg",
    "type": "image",
    "size": 184320,
    "url": "${base}/storage/uploads/…/c3a1e6f0.jpg",
    "created_at": "2026-09-14T12:00:00.000000Z"
  }
}`,
                                    },
                                ]}
                            />

                            <H3>Lister les fichiers</H3>
                            <Endpoint
                                method="GET"
                                path="/api/v1/files"
                                auth="public"
                            />
                            <p>
                                Renvoie <code>{'{ "data": [ … ] }'}</code>, du
                                plus récent au plus ancien.
                            </p>

                            <H3>Supprimer un fichier</H3>
                            <Endpoint
                                method="DELETE"
                                path="/api/v1/files/{id}"
                                auth="public"
                            />
                            <p>
                                Renvoie <code>204 No Content</code>, ou{' '}
                                <code>404</code> si le fichier n’appartient pas
                                au projet, <code>403</code> si les règles le
                                refusent.
                            </p>
                        </Section>

                        <Section
                            id="database"
                            eyebrow="Services"
                            title="Database"
                        >
                            <p>
                                Chaque projet gratuit peut créer une base privée
                                de 1 Mo. À la création, choisissez SQLite
                                relationnel ou Collections JSON ; le SQL direct
                                n’est pas exposé par l’API Collections.
                            </p>
                            <Callout>
                                Depuis une app, utilisez les documents avec la
                                clé projet (voir{' '}
                                <a href="#acces" className="text-brand-ink">
                                    Accès depuis l’app
                                </a>
                                ). Les routes ci-dessous gèrent toutes les bases
                                et demandent la clé serveur.
                            </Callout>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="GET"
                                    path="/api/v1/databases"
                                    auth="secret"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/databases"
                                    auth="secret"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/databases/{uuid}/collections"
                                    auth="secret"
                                />
                                <Endpoint
                                    method="GET"
                                    path="/api/v1/databases/{uuid}/collections/{id}/records"
                                    auth="secret"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/databases/{uuid}/collections/{id}/records"
                                    auth="secret"
                                />
                                <Endpoint
                                    method="DELETE"
                                    path="/api/v1/databases/{uuid}/collections/{id}/records/{record}"
                                    auth="secret"
                                />
                            </div>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Créer une base',
                                        code: `curl -X POST ${base}/api/v1/databases \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Production","engine":"collections"}'`,
                                    },
                                    {
                                        label: 'Collection',
                                        code: `curl -X POST ${base}/api/v1/databases/UUID_BASE/collections \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Tasks"}'`,
                                    },
                                    {
                                        label: 'Insérer',
                                        code: `curl -X POST ${base}/api/v1/databases/UUID_BASE/collections/ID_COLLECTION/records \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"data":{"title":"Première tâche","done":false}}'`,
                                    },
                                ]}
                            />
                            <H3>Temps réel</H3>
                            <p>
                                Comme <code>onSnapshot</code> de Firestore :
                                l’app reçoit chaque création, modification et
                                suppression d’une collection dès qu’elle a lieu,
                                y compris celles faites par un serveur ou une
                                fonction. Seuls les documents que les règles de
                                lecture laissent voir arrivent.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `StreamBuilder<List<CloudbaseDocument>>(
  stream: cloudbase.collection('messages').snapshots(limit: 50),
  builder: (context, snapshot) => ListView(children: [
    for (final doc in snapshot.data ?? const []) Text(doc.data['texte'] as String),
  ]),
);

// Ou chaque changement : created, updated, deleted
cloudbase.collection('messages').watch().listen((change) => print(change.type));`,
                                    },
                                    {
                                        label: 'Web (EventSource)',
                                        code: `// Server-Sent Events : GET /api/v1/db/{collection}/stream
// (en-têtes X-Project-Key et Authorization : utilisez fetch + un lecteur SSE,
//  ou passez par votre back-end)
event: ready   data: {"cursor": 1520}
event: change  id: 1521
data: {"type":"created","id":"…","document":{"id":"…","data":{…},"owner":"…"}}`,
                                    },
                                ]}
                            />
                            <p>
                                Une connexion dure 25 s, puis le client se
                                reconnecte avec <code>Last-Event-ID</code> et
                                reprend sans rien perdre (les changements sont
                                gardés 24 h). Le SDK Flutter le fait seul.
                            </p>
                        </Section>

                        <Section
                            id="auth"
                            eyebrow="Services"
                            title="Authentication"
                        >
                            <p>
                                Les comptes de vos utilisateurs finaux, isolés
                                par projet. Chaque méthode de connexion s’active
                                séparément dans la console. Toutes ces routes
                                utilisent la{' '}
                                <strong className="text-fg">clé projet</strong>{' '}
                                dans <code>X-Project-Key</code> et renvoient un{' '}
                                <code>access_token</code> de session.
                            </p>

                            <H3>E-mail et mot de passe</H3>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/signup"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/email/verify"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/email/resend"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/login"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/password/forgot"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/password/reset"
                                    auth="public"
                                />
                            </div>
                            <p>
                                Si la vérification de l’e-mail est obligatoire
                                (par défaut), l’inscription envoie un code à 6
                                chiffres et ne renvoie pas encore de session :
                                appelez <code>/email/verify</code> avec ce code.
                                La réinitialisation fonctionne de la même façon,
                                sans lien ni deep link à configurer.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `final result = await cloudbase.signUp(
  email: 'ada@example.com',
  password: 'motdepasse',
);

if (result.verificationRequired) {
  final session = await cloudbase.verifyEmail(email: 'ada@example.com', code: '482913');
}

final session = await cloudbase.signIn(email: 'ada@example.com', password: 'motdepasse');`,
                                    },
                                    {
                                        label: 'cURL',
                                        code: `curl -X POST ${base}/api/v1/auth/signup \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"email":"ada@example.com","password":"motdepasse"}'`,
                                    },
                                    {
                                        label: 'Réponse',
                                        code: `{
  "data": {
    "user": { "uuid": "…", "email": "ada@example.com", "email_verified_at": "…" },
    "access_token": "1|…",
    "token_type": "Bearer"
  }
}`,
                                    },
                                ]}
                            />

                            <H3>Code par e-mail (OTP)</H3>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/otp/request"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/otp/verify"
                                    auth="public"
                                />
                            </div>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `await cloudbase.requestOtp(email: 'client@example.com');
final session = await cloudbase.verifyOtp(email: 'client@example.com', code: '123456');`,
                                    },
                                ]}
                            />

                            <H3>Google et GitHub (OAuth)</H3>
                            <p>
                                Chaque projet utilise ses propres identifiants
                                OAuth, saisis dans la console. La connexion se
                                fait dans un navigateur, puis Cloudbase renvoie
                                l’utilisateur vers votre application avec un{' '}
                                <code>code</code> à usage unique, échangé contre
                                une session. Le flux est protégé par PKCE.
                            </p>
                            <ol className="marker:text-fg-subtle flex list-decimal flex-col gap-2 pl-5">
                                <li>
                                    Dans la console, ajoutez votre URL de retour
                                    (<code>monapp://callback</code> ou{' '}
                                    <code>
                                        https://monapp.com/auth/callback
                                    </code>
                                    ) dans « URLs de redirection ».
                                </li>
                                <li>
                                    Chez Google ou GitHub, déclarez l’URL de
                                    rappel Cloudbase :{' '}
                                    <code>
                                        {base}/api/v1/auth/oauth/google/callback
                                    </code>{' '}
                                    (ou <code>…/github/callback</code>).
                                </li>
                                <li>
                                    Collez le client ID et le secret dans la
                                    console, puis activez le fournisseur.
                                </li>
                            </ol>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="GET"
                                    path="/api/v1/auth/oauth/{provider}/authorize"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/oauth/exchange"
                                    auth="public"
                                />
                            </div>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `final pkce = CloudbasePkce.generate();
final url = cloudbase.oauthUrl(provider: 'google', redirectTo: 'monapp://callback', pkce: pkce);

// flutter_web_auth_2 ouvre le navigateur et rend la main au retour sur monapp://
final result = await FlutterWebAuth2.authenticate(url: url.toString(), callbackUrlScheme: 'monapp');
final params = Uri.parse(result).queryParameters;

if (params['error'] != null) throw Exception(params['error_description']);
final session = await cloudbase.exchangeOAuthCode(code: params['code']!, pkce: pkce);`,
                                    },
                                    {
                                        label: 'URL',
                                        code: `${base}/api/v1/auth/oauth/google/authorize
  ?project_key=pk_live_…
  &redirect_to=monapp://callback
  &code_challenge=<base64url(sha256(verifier))>
  &code_challenge_method=S256

# Retour : monapp://callback?code=…   (ou ?error=…&error_description=…)`,
                                    },
                                    {
                                        label: 'Échange',
                                        code: `curl -X POST ${base}/api/v1/auth/oauth/exchange \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"code":"…","code_verifier":"…"}'`,
                                    },
                                ]}
                            />
                            <Callout tone="warning">
                                Un compte Google ou GitHub est rattaché à un
                                compte existant uniquement si le fournisseur
                                certifie l’adresse e-mail. Sinon la connexion
                                est refusée avec <code>email_not_verified</code>
                                .
                            </Callout>

                            <H3>Passkeys (Face ID, Touch ID, Android)</H3>
                            <p>
                                Les passkeys WebAuthn remplacent le mot de passe
                                par la biométrie de l’appareil. Cloudbase ne
                                stocke que des clés publiques : aucune empreinte
                                ni image du visage ne quitte le téléphone. Un
                                utilisateur connecté ajoute une passkey, ou un
                                nouvel utilisateur s’inscrit uniquement avec une
                                passkey (son e-mail est confirmé par un code
                                avant la création du compte). Ensuite, il se
                                connecte sans e-mail ni mot de passe.
                            </p>
                            <ol className="marker:text-fg-subtle flex list-decimal flex-col gap-2 pl-5">
                                <li>
                                    Dans la console, renseignez le domaine (
                                    <code>monapp.com</code>), l’App ID iOS et/ou
                                    le package et l’empreinte SHA-256 Android.
                                </li>
                                <li>
                                    Publiez les fichiers générés sur{' '}
                                    <code>
                                        https://monapp.com/.well-known/apple-app-site-association
                                    </code>{' '}
                                    et <code>/.well-known/assetlinks.json</code>
                                    .
                                </li>
                                <li>
                                    Côté app, déclarez le domaine (Associated
                                    Domains{' '}
                                    <code>webcredentials:monapp.com</code> sur
                                    iOS) et utilisez un plugin passkeys qui
                                    accepte le JSON WebAuthn standard.
                                </li>
                            </ol>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/passkeys/register/options"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/passkeys/register"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/passkeys/signup/options"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/passkeys/signup"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/passkeys/login/options"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/passkeys/login"
                                    auth="public"
                                />
                                <Endpoint
                                    method="GET"
                                    path="/api/v1/auth/passkeys"
                                    auth="public"
                                />
                                <Endpoint
                                    method="DELETE"
                                    path="/api/v1/auth/passkeys/{id}"
                                    auth="public"
                                />
                            </div>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Ajouter',
                                        code: `// Utilisateur déjà connecté (session)
final challenge = await cloudbase.passkeyRegistrationOptions();

// Votre plugin passkeys reçoit le JSON WebAuthn standard et renvoie la réponse JSON
final credential = await passkeysPlugin.register(challenge.options);

await cloudbase.registerPasskey(session,
    challengeId: challenge.challengeId, credential: credential, name: 'iPhone de Ada');`,
                                    },
                                    {
                                        label: 'Inscription',
                                        code: `// Inscription sans mot de passe : un code arrive par e-mail
final challenge = await cloudbase.passkeySignUpOptions(email: 'grace@example.com', name: 'Grace');

// Pendant que l’utilisateur saisit le code, la passkey est créée
final credential = await passkeysPlugin.register(challenge.options);
final session = await cloudbase.signUpWithPasskey(
  challengeId: challenge.challengeId,
  credential: credential,
  code: challenge.verificationRequired ? '482913' : null,
);`,
                                    },
                                    {
                                        label: 'Se connecter',
                                        code: `final challenge = await cloudbase.passkeyLoginOptions(); // ou (email: …)
final credential = await passkeysPlugin.authenticate(challenge.options);

final session = await cloudbase.signInWithPasskey(
    challengeId: challenge.challengeId, credential: credential);`,
                                    },
                                ]}
                            />
                            <Callout>
                                Un défi est à usage unique et expire après 5
                                minutes. Les origines acceptées sont le domaine
                                en HTTPS, vos origines web déclarées et la
                                signature de votre app Android.
                            </Callout>

                            <H3>Session</H3>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="GET"
                                    path="/api/v1/auth/me"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/logout"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/refresh"
                                    auth="public"
                                />
                            </div>
                            <p>
                                Envoyez la clé projet dans{' '}
                                <code>X-Project-Key</code> et le jeton de
                                l’utilisateur dans{' '}
                                <code>Authorization: Bearer …</code>. Une
                                session dure 30 jours (<code>expires_at</code>{' '}
                                dans la réponse) : appelez{' '}
                                <code>/auth/refresh</code> avant l’échéance pour
                                obtenir un nouveau jeton, l’ancien est aussitôt
                                révoqué.
                            </p>

                            <H3>Compte de l’utilisateur</H3>
                            <p>
                                L’utilisateur connecté gère lui-même son compte,
                                avec sa session. La suppression du compte depuis
                                l’app est exigée par l’App Store pour toute app
                                qui permet de s’inscrire.
                            </p>
                            <div className="flex flex-col gap-2">
                                <Endpoint
                                    method="PATCH"
                                    path="/api/v1/auth/me"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/password/change"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/email/change"
                                    auth="public"
                                />
                                <Endpoint
                                    method="POST"
                                    path="/api/v1/auth/email/change/confirm"
                                    auth="public"
                                />
                                <Endpoint
                                    method="DELETE"
                                    path="/api/v1/auth/me"
                                    auth="public"
                                />
                            </div>
                            <Table
                                head={['Appel', 'Effet']}
                                rows={[
                                    [
                                        <code key="p">PATCH /auth/me</code>,
                                        '{ "name": "…" } : change le nom affiché (null pour l’effacer).',
                                    ],
                                    [
                                        <code key="w">password/change</code>,
                                        '{ "current_password", "password" } : le mot de passe actuel est exigé s’il existe ; sinon, un mot de passe est ajouté. Les autres sessions sont fermées et un e-mail prévient l’utilisateur.',
                                    ],
                                    [
                                        <code key="e">email/change</code>,
                                        '{ "email" } : un code part vers la nouvelle adresse, puis email/change/confirm { "code" } l’applique. L’ancienne adresse est prévenue.',
                                    ],
                                    [
                                        <code key="d">DELETE /auth/me</code>,
                                        '{ "password" } si le compte en a un. Supprime le compte, ses sessions, passkeys, fichiers et documents (Collections et lignes SQL dont il est l’auteur).',
                                    ],
                                ]}
                            />
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Flutter',
                                        code: `await cloudbase.updateProfile(name: 'Ada Lovelace');
await cloudbase.changePassword(currentPassword: 'ancien', newPassword: 'nouveau-mot-de-passe');

final debugCode = await cloudbase.requestEmailChange('ada@nouveau.fr');
await cloudbase.confirmEmailChange('482913');

final deleted = await cloudbase.deleteAccount(password: '••••••••');
print(deleted); // {files: 2, documents: 5}`,
                                    },
                                ]}
                            />
                            <p>
                                Depuis la console, vous pouvez aussi désactiver
                                un compte (connexion refusée avec{' '}
                                <code>account_disabled</code>, données
                                conservées) ou lui envoyer un code de
                                réinitialisation.
                            </p>

                            <Table
                                head={['Code', 'Signification']}
                                rows={[
                                    [
                                        <code key="f1">function_error</code>,
                                        'La fonction a levé une erreur (500) ; le message et la sortie console sont dans les journaux',
                                    ],
                                    [
                                        <code key="f2">function_timeout</code>,
                                        'La fonction a dépassé son délai et a été arrêtée (504)',
                                    ],
                                    [
                                        <code key="0">account_disabled</code>,
                                        'Compte désactivé depuis la console (403)',
                                    ],
                                    [
                                        <code key="1">
                                            invalid_credentials
                                        </code>,
                                        'E-mail ou mot de passe incorrect (401)',
                                    ],
                                    [
                                        <code key="2">email_not_verified</code>,
                                        'Saisir le code de vérification (403)',
                                    ],
                                    [
                                        <code key="3">email_taken</code>,
                                        'Un compte existe déjà (422)',
                                    ],
                                    [
                                        <code key="4">weak_password</code>,
                                        'Mot de passe trop court (422)',
                                    ],
                                    [
                                        <code key="5">invalid_code</code>,
                                        'Code faux, expiré ou trop d’essais (422)',
                                    ],
                                    [
                                        <code key="6">provider_disabled</code>,
                                        'Méthode désactivée pour ce projet (403)',
                                    ],
                                    [
                                        <code key="7">too_many_requests</code>,
                                        'Patientez avant de redemander un code (429)',
                                    ],
                                    [
                                        <code key="8">
                                            redirect_not_allowed
                                        </code>,
                                        'URL de retour absente de la liste du projet (400)',
                                    ],
                                    [
                                        <code key="9">
                                            provider_not_configured
                                        </code>,
                                        'Client ID ou secret OAuth manquant (403)',
                                    ],
                                    [
                                        <code key="10">access_denied</code>,
                                        'Connexion annulée chez le fournisseur',
                                    ],
                                    [
                                        <code key="11">provider_error</code>,
                                        'Le fournisseur a refusé l’échange',
                                    ],
                                    [
                                        <code key="12">invalid_session</code>,
                                        'Jeton de session expiré, révoqué ou d’un autre projet (401)',
                                    ],
                                    [
                                        <code key="13">
                                            origin_not_allowed
                                        </code>,
                                        'Appel depuis un site non déclaré dans le projet (403)',
                                    ],
                                    [
                                        <code key="14">rules_expired</code>,
                                        'Mode test du service expiré : choisissez des règles (403)',
                                    ],

                                    [
                                        <code key="15">rules_denied</code>,
                                        'Refusé par les règles de sécurité du projet (403)',
                                    ],
                                ]}
                            />
                            <Callout>
                                En environnement local, les réponses qui
                                envoient un code contiennent un champ{' '}
                                <code>debug_code</code> pour faciliter les
                                tests.
                            </Callout>
                        </Section>

                        <Section
                            id="functions"
                            eyebrow="Services"
                            title="Fonctions et secrets"
                        >
                            <p>
                                Une fonction est votre code TypeScript, exécuté
                                côté serveur à chaque appel de son URL ou à
                                chaque événement du projet : pour tout ce qui ne
                                doit pas vivre dans l’app. Paiements, webhooks,
                                appels à une API avec une clé secrète, logique
                                de confiance. Écrivez-la, déployez-la et
                                testez-la dans la console (Fonctions).
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'paiement.ts',
                                        code: `export default async (req: Request, ctx: Context) => {
    if (!ctx.user) return Response.json({ message: 'Connectez-vous' }, { status: 401 });

    const { plan } = await req.json();
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: { Authorization: \`Bearer \${Deno.env.get('STRIPE_SECRET_KEY')}\` },
        body: new URLSearchParams({ mode: 'subscription', customer_email: ctx.user.email, /* … */ }),
    });

    console.log('checkout pour', ctx.user.email, plan); // visible dans les journaux
    return Response.json({ url: (await res.json()).url });
};`,
                                    },
                                    {
                                        label: 'Flutter',
                                        code: `final result = await cloudbase.functions.invoke('paiement', body: {'plan': 'pro'});
launchUrl(Uri.parse(result['url']));`,
                                    },
                                    {
                                        label: 'cURL',
                                        code: `curl -X POST ${base}/api/v1/functions/paiement \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY" \\
  -H "Authorization: Bearer $ACCESS_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"plan":"pro"}'`,
                                    },
                                ]}
                            />
                            <H3>Ce que reçoit la fonction</H3>
                            <Table
                                head={['', 'Contenu']}
                                rows={[
                                    [
                                        <code key="r">req</code>,
                                        'Une Request standard : méthode, en-têtes, corps, URL (avec le chemin après le nom et la query).',
                                    ],
                                    [
                                        <code key="u">ctx.user</code>,
                                        'null pour un visiteur, sinon { uid, email, name, roles, email_verified }.',
                                    ],
                                    [
                                        <code key="p">ctx.project</code>,
                                        '{ name, uuid }',
                                    ],
                                    [
                                        <code key="a">ctx.admin</code>,
                                        'Accès complet aux données du projet, sans règles de sécurité (voir plus bas).',
                                    ],
                                    [
                                        <code key="v">ctx.event</code>,
                                        'Pour une fonction déclenchée par un événement : ce qui s’est passé. null sinon.',
                                    ],
                                    [
                                        <code key="e">Deno.env.get()</code>,
                                        'Vos secrets, plus CLOUDBASE_URL et CLOUDBASE_PROJECT_KEY.',
                                    ],
                                ]}
                            />
                            <p>
                                Retournez une <code>Response</code>, ou un
                                simple objet (renvoyé en JSON). Le style
                                Supabase <code>Deno.serve(handler)</code> est
                                aussi accepté.
                            </p>
                            <H3>Accès</H3>
                            <Table
                                head={['Mode', 'Appel']}
                                rows={[
                                    [
                                        'Clé projet',
                                        'POST /api/v1/functions/{nom} avec X-Project-Key (et la session si connecté), ou une clé serveur.',
                                    ],
                                    [
                                        'Utilisateur connecté',
                                        'Pareil, mais refusé sans session : ctx.user est toujours rempli.',
                                    ],
                                    [
                                        'Publique (webhook)',
                                        'Aussi sans clé : POST /api/v1/hooks/{uuid du projet}/{nom}, pour Stripe, GitHub… Vérifiez la signature du webhook dans la fonction.',
                                    ],
                                ]}
                            />
                            <H3>Déclencheurs (fonctions en arrière-plan)</H3>
                            <p>
                                Comme sur Firebase, une fonction peut se lancer
                                toute seule quand quelque chose se passe dans le
                                projet. Il suffit de choisir l’événement dans «
                                Déclenchement » ; elle n’a alors plus d’URL.
                                Elle tourne en arrière-plan via la file
                                d’attente, sans ralentir l’app.
                            </p>
                            <Table
                                head={['Événement', 'ctx.event contient']}
                                rows={[
                                    [
                                        <code key="c">db.created</code>,
                                        '{ collection, id, owner, data, actor } — limité à une collection si vous la précisez',
                                    ],
                                    [
                                        <code key="u">db.updated</code>,
                                        'Pareil, plus before : les données avant la modification',
                                    ],
                                    [
                                        <code key="d">db.deleted</code>,
                                        '{ collection, id, owner, before }',
                                    ],
                                    [
                                        <code key="ac">auth.user.created</code>,
                                        '{ user: { uid, email, name, roles } } — toutes les méthodes d’inscription',
                                    ],
                                    [
                                        <code key="ad">auth.user.deleted</code>,
                                        '{ user }',
                                    ],
                                    [
                                        <code key="su">
                                            storage.file.uploaded
                                        </code>,
                                        '{ file: { id, name, size, type, url, owner } }',
                                    ],
                                    [
                                        <code key="sd">
                                            storage.file.deleted
                                        </code>,
                                        '{ file }',
                                    ],
                                ]}
                            />
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'bienvenue.ts · auth.user.created',
                                        code: `export default async (_req: Request, ctx: any) => {
    const { user } = ctx.event;

    // Un profil créé pour chaque inscrit, à son nom.
    await ctx.admin.collection('profils').add({ email: user.email, plan: 'gratuit' }, { owner: user.uid });

    await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: \`Bearer \${Deno.env.get('RESEND_API_KEY')}\`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: 'hello@monapp.fr', to: user.email, subject: 'Bienvenue !', html: '<p>Merci</p>' }),
    });
};`,
                                    },
                                ]}
                            />
                            <p>
                                Les seeders ne déclenchent rien (pas d’e-mails
                                aux comptes de test). Une fonction qui écrit
                                dans la collection qu’elle écoute ne boucle pas
                                à l’infini : la chaîne s’arrête après 3 niveaux.
                                Le bouton Tester de la console envoie un
                                événement d’exemple.
                            </p>
                            <H3>Fonctions planifiées (cron)</H3>
                            <p>
                                Choisissez « Planifiée (cron) » dans
                                Déclenchement et donnez une expression cron, en
                                à l’heure du projet : son fuseau horaire se
                                règle dans Paramètres du projet (Europe/Paris
                                par défaut), changements d’heure compris. La
                                fonction reçoit{' '}
                                <code>
                                    {
                                        'ctx.event = { type: "schedule", schedule, scheduled_at }'
                                    }
                                </code>{' '}
                                ; la console affiche son prochain passage.
                            </p>
                            <Table
                                head={['Expression', 'Quand']}
                                rows={[
                                    [
                                        <code key="a">*/15 * * * *</code>,
                                        'Toutes les 15 minutes',
                                    ],
                                    [
                                        <code key="b">0 8 * * *</code>,
                                        'Chaque jour à 8 h',
                                    ],
                                    [
                                        <code key="c">0 9 * * 1</code>,
                                        'Chaque lundi à 9 h',
                                    ],
                                    [
                                        <code key="d">0 0 1 * *</code>,
                                        'Le 1er de chaque mois à minuit',
                                    ],
                                    [
                                        <code key="e">
                                            @hourly · @daily · @weekly
                                        </code>,
                                        'Raccourcis',
                                    ],
                                ]}
                            />
                            <H3>ctx.admin : accès complet</H3>
                            <p>
                                Dans toutes les fonctions,{' '}
                                <code>ctx.admin</code> lit et écrit les données
                                du projet{' '}
                                <strong>sans passer par les règles</strong>,
                                comme la <code>service_role</code> de Supabase
                                ou l’Admin SDK de Firebase. Aucune clé n’est
                                exposée : les appels passent par le moteur, pas
                                par le réseau.
                            </p>
                            <Table
                                head={['Appel', 'Effet']}
                                rows={[
                                    [
                                        <code key="l">
                                            collection(n).list(
                                            {'{ page, perPage, owner }'})
                                        </code>,
                                        '{ data, meta }',
                                    ],
                                    [
                                        <code key="g">
                                            collection(n).get(id)
                                        </code>,
                                        'Le document, ou null',
                                    ],
                                    [
                                        <code key="a">
                                            collection(n).add(data,{' '}
                                            {'{ owner }'})
                                        </code>,
                                        'Crée un document (owner : un uid, facultatif)',
                                    ],
                                    [
                                        <code key="u">
                                            collection(n).update(id, data)
                                        </code>,
                                        'Fusionne les champs ; set(id, data) remplace tout',
                                    ],
                                    [
                                        <code key="d">
                                            collection(n).delete(id)
                                        </code>,
                                        'Supprime',
                                    ],
                                    [
                                        <code key="us">
                                            users.list() · get(uid) ·
                                            setRoles(uid, roles)
                                        </code>,
                                        'Les utilisateurs du projet et leurs rôles',
                                    ],
                                    [
                                        <code key="f">
                                            files.list() · get(id) · delete(id)
                                        </code>,
                                        'Les fichiers du stockage',
                                    ],
                                    [
                                        <code key="fu">
                                            files.upload(nom, octets,{' '}
                                            {'{ owner }'})
                                        </code>,
                                        'Enregistre un fichier (Uint8Array, Blob ou texte) : mêmes formats, tailles et quota que depuis une app',
                                    ],
                                    [
                                        <code key="fr">files.read(id)</code>,
                                        'Le fichier avec son contenu en octets (data) — pour générer une miniature, analyser un PDF…',
                                    ],
                                ]}
                            />
                            <Callout tone="warning">
                                Dans une fonction appelée par l’app, vérifiez
                                vous-même <code>ctx.user</code> avant d’utiliser{' '}
                                <code>ctx.admin</code> : les règles ne vous
                                protègent plus.
                            </Callout>
                            <H3>Depuis un terminal ou une CI</H3>
                            <p>
                                La CLI <code>cloudbase</code> déploie les
                                fonctions rangées dans votre dépôt (
                                <code>functions/&lt;nom&gt;/index.ts</code>,
                                réglages dans <code>cloudbase.json</code>) avec
                                une clé serveur nommée qui a le droit{' '}
                                <code>functions.manage</code>.
                            </p>
                            <CodeBlock
                                snippets={[
                                    {
                                        label: 'Terminal',
                                        code: `npx cloudbase init                      # cloudbase.json + functions/bonjour/index.ts
npx cloudbase functions deploy          # toutes ; les inchangées sont ignorées
npx cloudbase functions logs bonjour
npx cloudbase secrets set STRIPE_SECRET_KEY=sk_test_…`,
                                    },
                                    {
                                        label: 'cloudbase.json',
                                        code: `{
    "functions": {
        "paiement": { "access": "user" },
        "bienvenue": { "trigger": "auth.user.created" },
        "rapport": { "trigger": "schedule", "schedule": "0 8 * * 1" }
    }
}`,
                                    },
                                    {
                                        label: 'API',
                                        code: `PUT    /api/v1/manage/functions/{nom}   { code, access, trigger, trigger_filter, timeout }
GET    /api/v1/manage/functions
GET    /api/v1/manage/functions/{nom}/logs
DELETE /api/v1/manage/functions/{nom}
PUT    /api/v1/manage/secrets/{NOM}       { value }`,
                                    },
                                ]}
                            />
                            <H3>Secrets</H3>
                            <p>
                                Enregistrez vos clés tierces (
                                <code>STRIPE_SECRET_KEY</code>,{' '}
                                <code>OPENAI_API_KEY</code>…) dans Fonctions →
                                Secrets. Elles sont chiffrées, jamais
                                réaffichées, et n’atteignent ni l’app ni la
                                console : seules vos fonctions les lisent.
                            </p>
                            <Callout tone="warning">
                                Chaque appel tourne dans un processus isolé :
                                pas d’accès aux fichiers ni aux processus du
                                serveur, seulement les secrets du projet, une
                                mémoire limitée (128 Mo) et un délai maximal (10
                                s par défaut, 60 s max). Le serveur a besoin de
                                Deno (recommandé en production) ou de Node 22.6+
                                en développement.
                            </Callout>
                        </Section>

                        <Section
                            id="limites"
                            eyebrow="Référence"
                            title="Limites"
                        >
                            <Table
                                head={['Limite', 'Valeur par défaut']}
                                rows={[
                                    ['Stockage par projet gratuit', '5 Mo'],
                                    ['Taille max. par image', '5 Mo'],
                                    ['Taille max. par PDF', '10 Mo'],
                                    [
                                        'Formats acceptés',
                                        'JPEG, PNG, WEBP, PDF',
                                    ],
                                    ['Base de données', '1 × 1 Mo'],
                                    ['Requêtes Storage par minute', '30'],
                                ]}
                            />
                        </Section>

                        <Section
                            id="erreurs"
                            eyebrow="Référence"
                            title="Erreurs"
                        >
                            <p>
                                Les erreurs renvoient un JSON{' '}
                                <code>{'{ "message": "…" }'}</code> avec le code
                                HTTP approprié.
                            </p>
                            <Table
                                head={['Code', 'Signification']}
                                rows={[
                                    [
                                        <code key="401">401</code>,
                                        'Clé API manquante, invalide, révoquée ou du mauvais type',
                                    ],
                                    [
                                        <code key="403">403</code>,
                                        'Service désactivé pour ce projet ou compte suspendu',
                                    ],
                                    [
                                        <code key="404">404</code>,
                                        'Ressource absente ou hors de votre projet',
                                    ],
                                    [
                                        <code key="422">422</code>,
                                        'Validation : type, taille, quota ou code OTP invalide',
                                    ],
                                    [
                                        <code key="429">429</code>,
                                        'Trop de requêtes, réessayez plus tard',
                                    ],
                                ]}
                            />
                        </Section>
                    </article>
                </main>

                {/* On this page */}
                <aside className="hidden xl:block">
                    <div className="sticky top-24 flex flex-col gap-6">
                        <div>
                            <p className="text-fg-subtle mb-2 text-[11px] font-semibold tracking-wide uppercase">
                                Sur cette page
                            </p>
                            {toc.length === 0 ? (
                                <p className="text-fg-subtle text-[12.5px]">
                                    {items.find((i) => i.id === active)?.label}
                                </p>
                            ) : (
                                <ul className="border-line flex flex-col border-l">
                                    {toc.map((h) => (
                                        <li key={h.id}>
                                            <a
                                                href={`#${h.id}`}
                                                className="text-fg-muted hover:border-fg-subtle hover:text-fg -ml-px block border-l border-transparent py-1 pl-3 text-[12.5px] leading-snug transition-colors"
                                            >
                                                {h.text}
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                        <div className="border-line bg-surface rounded-xl border p-4">
                            <p className="text-fg text-[13px] font-medium">
                                Pour votre assistant IA
                            </p>
                            <p className="text-fg-muted mt-1 text-xs leading-relaxed">
                                Copiez la section en Markdown, avec tous les
                                exemples de code, pour la coller dans votre
                                éditeur ou votre chat.
                            </p>
                            <button
                                type="button"
                                onClick={() =>
                                    copyMarkdown(
                                        toMarkdown(
                                            document.getElementById(active),
                                        ),
                                        `Section « ${items.find((i) => i.id === active)?.label ?? ''} »`,
                                    )
                                }
                                className="bg-brand text-brand-fg hover:bg-brand-hover mt-3 flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors"
                            >
                                <CopyIcon size={12} /> Copier cette section
                            </button>
                        </div>
                    </div>
                </aside>
            </div>
        </MarketingLayout>
    );
}
