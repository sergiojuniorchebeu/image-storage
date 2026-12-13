import {
    BellIcon,
    CodeIcon,
    DatabaseIcon,
    FileIcon,
    HomeIcon,
    ImageIcon,
    KeyIcon,
    LockIcon,
    PlugIcon,
    SearchIcon,
    ShieldIcon,
    StorageIcon,
    type IconComponent,
} from '@/components/icons';
import { LogoMark } from '@/components/logo';
import { Reveal } from '@/components/reveal';
import { StatusDot } from '@/components/ui/status-dot';
import { TILE } from '@/lib/services';
import { cn } from '@/lib/utils';

const nav: Array<{
    label: string;
    icon: IconComponent;
    service?: boolean;
    on?: boolean;
    active?: boolean;
}> = [
    { label: 'Vue d’ensemble', icon: HomeIcon, active: true },
    { label: 'Storage', icon: StorageIcon, service: true, on: true },
    { label: 'Database', icon: DatabaseIcon, service: true, on: true },
    { label: 'Authentication', icon: ShieldIcon, service: true, on: true },
    { label: 'Fonctions', icon: CodeIcon, service: true, on: true },
    { label: 'Push', icon: BellIcon, service: true, on: false },
];

const tiles = [
    { label: 'Stockage', value: '2,1 Mo', hint: 'sur 5 Mo', percent: 42 },
    { label: 'Base', value: '0,4 Mo', hint: 'sur 1 Mo', percent: 40 },
    { label: 'Utilisateurs', value: '128', hint: '3 rôles' },
    { label: 'Fonctions', value: '4', hint: 'dont 1 cron', dot: true },
];

const files = [
    { name: 'hero-cover.webp', meta: 'Image · 412 Ko', image: true },
    { name: 'facture-0042.pdf', meta: 'PDF · 1,2 Mo', image: false },
    { name: 'avatar-ada.png', meta: 'Image · 184 Ko', image: true },
];

/** Static mock of the console, used as the hero "screenshot". */
export function ConsolePreview() {
    return (
        <Reveal
            delay={150}
            className="relative mx-auto mt-16 max-w-5xl text-left"
        >
            <div
                aria-hidden="true"
                className="bg-tint absolute inset-x-12 top-10 -bottom-6 rounded-3xl opacity-70"
            />

            <div className="border-line-strong bg-bg shadow-elevated relative overflow-hidden rounded-2xl border">
                {/* Browser chrome */}
                <div className="border-line bg-surface flex items-center gap-3 border-b px-4 py-2.5">
                    <div className="flex gap-1.5">
                        {[0, 1, 2].map((i) => (
                            <span
                                key={i}
                                className="bg-line-strong h-2.5 w-2.5 rounded-full"
                            />
                        ))}
                    </div>
                    <div className="bg-surface-2 text-fg-subtle mx-auto flex items-center gap-1.5 rounded-md px-3 py-1 font-mono text-[11px]">
                        <LockIcon size={10} />
                        cloudbase.app/dashboard
                    </div>
                    <span className="w-10" />
                </div>

                <div className="grid sm:grid-cols-[176px_1fr]">
                    {/* Sidebar */}
                    <div className="hidden flex-col gap-3 p-3 sm:flex">
                        <div className="flex items-center gap-2 px-1">
                            <LogoMark className="h-5 w-5 rounded-md" />
                            <span className="text-fg text-xs font-semibold">
                                Cloudbase
                            </span>
                        </div>
                        <div className="border-line bg-surface shadow-soft flex items-center gap-2 rounded-lg border p-1.5">
                            <span
                                className={cn(
                                    'flex h-5 w-5 items-center justify-center rounded text-[9px] font-bold',
                                    TILE,
                                )}
                            >
                                M
                            </span>
                            <span className="min-w-0">
                                <span className="text-fg block truncate text-[11px] font-medium">
                                    Mon app
                                </span>
                                <span className="text-fg-subtle block text-[9px]">
                                    Plan gratuit
                                </span>
                            </span>
                        </div>
                        <div className="text-fg-subtle flex items-center gap-2 px-2 text-[11px]">
                            <SearchIcon size={11} />
                            <span className="flex-1">Rechercher…</span>
                            <kbd className="border-line-strong rounded border px-1 font-mono text-[8px]">
                                ⌘K
                            </kbd>
                        </div>
                        <div className="flex flex-col gap-0.5">
                            {nav.map((item) => (
                                <div
                                    key={item.label}
                                    className={cn(
                                        'flex items-center gap-2 rounded-md px-1.5 py-1 text-[11px] font-medium',
                                        item.active
                                            ? 'bg-surface text-fg shadow-soft ring-line ring-1'
                                            : 'text-fg-muted',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'flex h-4.5 w-4.5 items-center justify-center rounded',
                                            item.service ? TILE : 'text-fg',
                                            item.service &&
                                                !item.on &&
                                                'opacity-50',
                                        )}
                                    >
                                        <item.icon size={10} />
                                    </span>
                                    <span className="flex-1">{item.label}</span>
                                    {item.service && (
                                        <StatusDot active={!!item.on} />
                                    )}
                                </div>
                            ))}
                            <div className="text-fg-muted mt-2 flex items-center gap-2 px-1.5 py-1 text-[11px] font-medium">
                                <KeyIcon size={10} className="ml-0.5" />
                                Clé projet
                            </div>
                        </div>
                    </div>

                    {/* Inset panel */}
                    <div className="border-line bg-surface m-0 overflow-hidden sm:my-2 sm:mr-2 sm:rounded-xl sm:border">
                        <div className="border-line flex items-center justify-between border-b px-4 py-2.5">
                            <span className="text-fg-subtle text-[11px]">
                                Mon app{' '}
                                <span className="text-line-strong mx-1">/</span>
                                <span className="text-fg font-medium">
                                    Vue d’ensemble
                                </span>
                            </span>
                            <span className="border-line-strong bg-surface-2 text-fg flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium">
                                <PlugIcon size={10} /> Connecter
                            </span>
                        </div>

                        <div className="p-4 sm:p-5">
                            <div className="flex items-center gap-2">
                                <p className="text-fg text-sm font-semibold">
                                    Mon app
                                </p>
                                <span className="border-brand/20 bg-brand-soft text-brand-ink rounded-full border px-1.5 text-[9px] font-medium">
                                    Gratuit
                                </span>
                            </div>

                            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
                                {tiles.map((tile) => (
                                    <div
                                        key={tile.label}
                                        className="border-line rounded-lg border p-2.5"
                                    >
                                        <p className="text-fg-subtle text-[10px]">
                                            {tile.label}
                                        </p>
                                        <p className="text-fg mt-1 flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                                            {tile.value}
                                            {tile.dot && (
                                                <span className="bg-success h-1.5 w-1.5 rounded-full" />
                                            )}
                                        </p>
                                        {tile.percent !== undefined && (
                                            <div className="bg-surface-3 mt-2 h-1 overflow-hidden rounded-full">
                                                <div
                                                    className="bg-brand h-full rounded-full"
                                                    style={{
                                                        width: `${tile.percent}%`,
                                                    }}
                                                />
                                            </div>
                                        )}
                                        <p className="text-fg-subtle mt-1.5 text-[9px]">
                                            {tile.hint}
                                        </p>
                                    </div>
                                ))}
                            </div>

                            <div className="mt-3 grid gap-2 lg:grid-cols-[1.4fr_1fr]">
                                <div className="border-line rounded-lg border">
                                    <p className="border-line text-fg-muted border-b px-3 py-2 text-[10px] font-medium">
                                        Fichiers récents
                                    </p>
                                    {files.map((file) => (
                                        <div
                                            key={file.name}
                                            className="border-line flex items-center gap-2.5 border-b px-3 py-2 last:border-0"
                                        >
                                            <span
                                                className={cn(
                                                    'flex h-6 w-6 items-center justify-center rounded-md',
                                                    TILE,
                                                )}
                                            >
                                                {file.image ? (
                                                    <ImageIcon size={11} />
                                                ) : (
                                                    <FileIcon size={11} />
                                                )}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="text-fg block truncate text-[11px] font-medium">
                                                    {file.name}
                                                </span>
                                                <span className="text-fg-subtle block text-[9px]">
                                                    {file.meta}
                                                </span>
                                            </span>
                                        </div>
                                    ))}
                                </div>
                                <div className="border-line hidden rounded-lg border lg:block">
                                    <p className="border-line text-fg-muted border-b px-3 py-2 text-[10px] font-medium">
                                        Services
                                    </p>
                                    {nav
                                        .filter((item) => item.service)
                                        .map((item) => (
                                            <div
                                                key={item.label}
                                                className="text-fg flex items-center gap-2 px-3 py-[7px] text-[11px]"
                                            >
                                                <item.icon
                                                    size={11}
                                                    className="text-tint-ink"
                                                />
                                                <span className="flex-1">
                                                    {item.label}
                                                </span>
                                                <span
                                                    className={cn(
                                                        'flex h-3.5 w-6 items-center rounded-full px-0.5',
                                                        item.on
                                                            ? 'bg-brand justify-end'
                                                            : 'bg-surface-3',
                                                    )}
                                                >
                                                    <span className="h-2.5 w-2.5 rounded-full bg-white" />
                                                </span>
                                            </div>
                                        ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </Reveal>
    );
}
