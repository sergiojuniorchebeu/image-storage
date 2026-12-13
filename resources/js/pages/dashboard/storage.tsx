import { PageHeader } from '@/components/console/page-header';
import { AccessRulesCard } from '@/components/console/access-rules-card';
import { ServiceDisabled } from '@/components/console/service-disabled';
import {
    CheckIcon,
    ExternalLinkIcon,
    FileIcon,
    GridIcon,
    ImageIcon,
    ListIcon,
    SearchIcon,
    StorageIcon,
    TrashIcon,
    UploadIcon,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { CopyButton, CopyField } from '@/components/ui/copy-button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Segmented } from '@/components/ui/segmented';
import { Sheet } from '@/components/ui/sheet';
import { StatusDot } from '@/components/ui/status-dot';
import { ConsoleLayout } from '@/layouts/console-layout';
import {
    formatBytes,
    formatDate,
    formatDateTime,
    percentOf,
} from '@/lib/format';
import { TILE, SERVICES } from '@/lib/services';
import { cn } from '@/lib/utils';
import type { StoredFile, ServiceAccess } from '@/types/models';
import { Head, router } from '@inertiajs/react';
import { useMemo, useRef, useState, type DragEvent } from 'react';

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf';

type Upload = { name: string; progress: number };
type TypeFilter = 'all' | 'image' | 'pdf';
type View = 'list' | 'grid';

function FileThumb({
    file,
    className,
}: {
    file: StoredFile;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'flex shrink-0 items-center justify-center overflow-hidden rounded-lg',
                file.type === 'image' ? 'bg-surface-2' : TILE,
                className,
            )}
        >
            {file.type === 'image' ? (
                <img
                    src={file.url}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover"
                />
            ) : (
                <FileIcon size={15} />
            )}
        </span>
    );
}

function TypeTabs({
    value,
    onChange,
    counts,
}: {
    value: TypeFilter;
    onChange: (value: TypeFilter) => void;
    counts: Record<TypeFilter, number>;
}) {
    const tabs: Array<[TypeFilter, string]> = [
        ['all', 'Tous'],
        ['image', 'Images'],
        ['pdf', 'PDF'],
    ];

    return (
        <div className="flex items-center gap-1">
            {tabs.map(([key, label]) => (
                <button
                    key={key}
                    type="button"
                    onClick={() => onChange(key)}
                    className={cn(
                        'flex h-8 items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-colors',
                        value === key
                            ? 'bg-surface-2 text-fg'
                            : 'text-fg-subtle hover:text-fg',
                    )}
                >
                    {label}
                    <span className="text-fg-subtle text-xs tabular-nums">
                        {counts[key]}
                    </span>
                </button>
            ))}
        </div>
    );
}

export default function Storage({
    enabled,
    files,
    usedBytes,
    quotaBytes,
    access,
}: {
    enabled: boolean;
    files: StoredFile[];
    usedBytes: number;
    quotaBytes: number;
    access: ServiceAccess;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const [uploads, setUploads] = useState<Upload[]>([]);
    const [query, setQuery] = useState('');
    const [type, setType] = useState<TypeFilter>('all');
    const [view, setView] = useState<View>('list');
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [toDelete, setToDelete] = useState<StoredFile | null>(null);
    const [deleting, setDeleting] = useState(false);

    const percent = percentOf(usedBytes, quotaBytes);
    const selected = files.find((file) => file.id === selectedId) ?? null;

    const counts = useMemo(
        () => ({
            all: files.length,
            image: files.filter((f) => f.type === 'image').length,
            pdf: files.filter((f) => f.type === 'pdf').length,
        }),
        [files],
    );

    const visible = useMemo(
        () =>
            files.filter(
                (file) =>
                    (type === 'all' || file.type === type) &&
                    file.original_name
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()),
            ),
        [files, type, query],
    );

    const browse = () => inputRef.current?.click();

    const uploadFiles = async (list: FileList | null) => {
        if (!list || list.length === 0 || !enabled) return;

        const queue = Array.from(list);
        setUploads(queue.map((file) => ({ name: file.name, progress: 0 })));

        for (const [index, file] of queue.entries()) {
            await new Promise<void>((resolve) => {
                router.post(
                    '/dashboard/files',
                    { file },
                    {
                        forceFormData: true,
                        preserveScroll: true,
                        onProgress: (event) => {
                            const progress = event?.percentage ?? 0;
                            setUploads((current) =>
                                current.map((u, i) =>
                                    i === index ? { ...u, progress } : u,
                                ),
                            );
                        },
                        onFinish: () => {
                            setUploads((current) =>
                                current.map((u, i) =>
                                    i === index ? { ...u, progress: 100 } : u,
                                ),
                            );
                            resolve();
                        },
                    },
                );
            });
        }

        setTimeout(() => setUploads([]), 1200);
        if (inputRef.current) inputRef.current.value = '';
    };

    const onDrop = (e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        setDragging(false);
        void uploadFiles(e.dataTransfer.files);
    };

    const confirmDelete = () => {
        if (!toDelete) return;

        router.delete(`/dashboard/files/${toDelete.id}`, {
            preserveScroll: true,
            onStart: () => setDeleting(true),
            onFinish: () => {
                setDeleting(false);
                if (selectedId === toDelete.id) setSelectedId(null);
                setToDelete(null);
            },
        });
    };

    return (
        <ConsoleLayout breadcrumb="Storage">
            <Head title="Storage" />

            <input
                ref={inputRef}
                type="file"
                accept={ACCEPT}
                multiple
                className="hidden"
                onChange={(e) => void uploadFiles(e.target.files)}
            />

            <PageHeader
                icon={<StorageIcon size={18} />}
                title="Storage"
                badge={
                    <span className="text-fg-subtle flex items-center gap-1.5 text-xs">
                        <StatusDot active={enabled} />
                        {enabled ? 'Actif' : 'Inactif'}
                    </span>
                }
                description="Images et PDF servis via une URL publique."
                actions={
                    <Button
                        onClick={browse}
                        disabled={!enabled || uploads.length > 0}
                    >
                        <UploadIcon size={15} /> Envoyer
                    </Button>
                }
            />

            {!enabled && (
                <div className="mt-8">
                    <ServiceDisabled service={SERVICES.storage} />
                </div>
            )}

            {enabled && (
                <div className="mt-8">
                    <AccessRulesCard service="storage" access={access} />
                </div>
            )}

            {/* Usage, kept to a single quiet line */}
            <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                <div className="flex items-baseline gap-2">
                    <span className="text-fg text-2xl font-semibold tracking-tight tabular-nums">
                        {formatBytes(usedBytes)}
                    </span>
                    <span className="text-fg-subtle text-sm">
                        sur {formatBytes(quotaBytes)}
                    </span>
                </div>
                <ProgressBar
                    value={percent}
                    className="h-1 flex-1 sm:max-w-sm"
                />
                <span className="text-fg-subtle text-xs sm:ml-auto">
                    Images ≤ 5 Mo · PDF ≤ 10 Mo · JPEG, PNG, WEBP, PDF
                </span>
            </div>

            <div
                onDragOver={(e) => {
                    e.preventDefault();
                    if (enabled) setDragging(true);
                }}
                onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node))
                        setDragging(false);
                }}
                onDrop={onDrop}
                className="border-line bg-surface relative mt-8 rounded-2xl border"
            >
                {dragging && (
                    <div className="animate-fade-in border-tint-ink/40 bg-tint/80 pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed backdrop-blur-sm">
                        <span
                            className={cn(
                                'flex h-12 w-12 items-center justify-center rounded-2xl',
                                TILE,
                            )}
                        >
                            <UploadIcon size={20} />
                        </span>
                        <p className="text-fg text-sm font-medium">
                            Déposez vos fichiers pour les envoyer
                        </p>
                    </div>
                )}

                {files.length > 0 && (
                    <div className="border-line flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <TypeTabs
                            value={type}
                            onChange={setType}
                            counts={counts}
                        />
                        <div className="flex items-center gap-2">
                            <div className="relative flex-1 sm:w-56 sm:flex-none">
                                <SearchIcon
                                    size={14}
                                    className="text-fg-subtle pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                                />
                                <input
                                    type="search"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder="Rechercher…"
                                    className="bg-surface-2 text-fg placeholder:text-fg-subtle focus:ring-fg/10 h-8 w-full rounded-lg pr-3 pl-8 text-[13px] outline-none focus:ring-2"
                                />
                            </div>
                            <Segmented
                                value={view}
                                onChange={setView}
                                options={[
                                    {
                                        value: 'list',
                                        label: <ListIcon size={14} />,
                                        title: 'Liste',
                                    },
                                    {
                                        value: 'grid',
                                        label: <GridIcon size={14} />,
                                        title: 'Grille',
                                    },
                                ]}
                            />
                        </div>
                    </div>
                )}

                {files.length === 0 ? (
                    <button
                        type="button"
                        onClick={browse}
                        disabled={!enabled}
                        className="group flex w-full flex-col items-center justify-center px-6 py-20 text-center disabled:cursor-not-allowed"
                    >
                        <span
                            className={cn(
                                'flex h-14 w-14 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:-translate-y-1',
                                TILE,
                            )}
                        >
                            <UploadIcon size={22} />
                        </span>
                        <span className="text-fg mt-5 text-sm font-semibold">
                            Déposez votre premier fichier
                        </span>
                        <span className="text-fg-muted mt-1.5 max-w-sm text-[13px]">
                            Glissez-déposez ici, cliquez pour parcourir, ou
                            envoyez-le via l’API avec votre clé serveur.
                        </span>
                    </button>
                ) : visible.length === 0 ? (
                    <div className="px-6 py-16 text-center">
                        <p className="text-fg text-sm font-medium">
                            Aucun résultat
                        </p>
                        <p className="text-fg-subtle mt-1 text-[13px]">
                            Aucun fichier ne correspond à ces filtres.
                        </p>
                    </div>
                ) : view === 'list' ? (
                    <ul className="divide-line divide-y">
                        {visible.map((file) => (
                            <li key={file.id}>
                                <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setSelectedId(file.id)}
                                    onKeyDown={(e) =>
                                        e.key === 'Enter' &&
                                        setSelectedId(file.id)
                                    }
                                    className="group hover:bg-surface-2/60 flex cursor-pointer items-center gap-4 px-4 py-3.5 transition-colors"
                                >
                                    <FileThumb
                                        file={file}
                                        className="h-10 w-10"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-fg truncate text-sm font-medium">
                                            {file.original_name}
                                        </p>
                                        <p className="text-fg-subtle mt-0.5 text-xs">
                                            {file.type === 'image'
                                                ? 'Image'
                                                : 'PDF'}{' '}
                                            · {formatBytes(file.size)}
                                        </p>
                                    </div>
                                    <span className="text-fg-subtle hidden text-xs sm:block">
                                        {formatDate(file.created_at)}
                                    </span>
                                    <div
                                        className="flex items-center gap-1 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <CopyButton
                                            value={file.url}
                                            className="border-0 bg-transparent"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setToDelete(file)}
                                            title="Supprimer"
                                            className="text-fg-subtle hover:bg-danger-soft hover:text-danger flex h-7 w-7 items-center justify-center rounded-md transition-colors"
                                        >
                                            <TrashIcon size={14} />
                                        </button>
                                    </div>
                                </div>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3 lg:grid-cols-4">
                        {visible.map((file) => (
                            <button
                                key={file.id}
                                type="button"
                                onClick={() => setSelectedId(file.id)}
                                className="group hover-lift border-line bg-surface overflow-hidden rounded-xl border text-left"
                            >
                                <div
                                    className={cn(
                                        'flex aspect-[4/3] items-center justify-center overflow-hidden',
                                        file.type === 'image'
                                            ? 'bg-surface-2'
                                            : TILE,
                                    )}
                                >
                                    {file.type === 'image' ? (
                                        <img
                                            src={file.url}
                                            alt=""
                                            loading="lazy"
                                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                                        />
                                    ) : (
                                        <FileIcon size={26} />
                                    )}
                                </div>
                                <div className="px-3 py-2.5">
                                    <p className="text-fg truncate text-xs font-medium">
                                        {file.original_name}
                                    </p>
                                    <p className="text-fg-subtle mt-0.5 text-[11px]">
                                        {formatBytes(file.size)}
                                    </p>
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* File details */}
            <Sheet
                open={selected !== null}
                onClose={() => setSelectedId(null)}
                title={selected?.original_name}
                footer={
                    selected && (
                        <>
                            <a
                                href={selected.url}
                                target="_blank"
                                rel="noreferrer"
                                className="border-line-strong bg-surface-2 text-fg hover:bg-surface-3 inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors"
                            >
                                <ExternalLinkIcon size={14} /> Ouvrir
                            </a>
                            <Button
                                variant="danger-soft"
                                onClick={() => setToDelete(selected)}
                            >
                                <TrashIcon size={14} /> Supprimer
                            </Button>
                        </>
                    )
                }
            >
                {selected && (
                    <>
                        <div
                            className={cn(
                                'flex aspect-video items-center justify-center overflow-hidden rounded-xl',
                                selected.type === 'image'
                                    ? 'bg-surface-2'
                                    : TILE,
                            )}
                        >
                            {selected.type === 'image' ? (
                                <img
                                    src={selected.url}
                                    alt={selected.original_name}
                                    className="max-h-full max-w-full object-contain"
                                />
                            ) : (
                                <span className="flex flex-col items-center gap-2">
                                    <FileIcon size={32} />
                                    <span className="text-xs">
                                        Document PDF
                                    </span>
                                </span>
                            )}
                        </div>

                        <p className="text-fg-muted mt-6 mb-2 text-xs font-medium">
                            URL publique
                        </p>
                        <CopyField value={selected.url} />

                        <dl className="divide-line border-line mt-6 divide-y rounded-xl border text-[13px]">
                            {(
                                [
                                    ['Type', selected.mime_type],
                                    ['Taille', formatBytes(selected.size)],
                                    [
                                        'Ajouté le',
                                        formatDateTime(selected.created_at),
                                    ],
                                    ['Identifiant', selected.uuid],
                                ] as const
                            ).map(([label, value]) => (
                                <div
                                    key={label}
                                    className="flex justify-between gap-4 px-4 py-2.5"
                                >
                                    <dt className="text-fg-subtle">{label}</dt>
                                    <dd className="text-fg-muted truncate text-right font-mono text-xs">
                                        {value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </>
                )}
            </Sheet>

            {/* Floating upload progress */}
            {uploads.length > 0 && (
                <div className="animate-fade-in-up border-line-strong bg-surface shadow-elevated fixed right-4 bottom-4 z-40 w-80 rounded-2xl border p-4">
                    <p className="text-fg mb-3 text-[13px] font-medium">
                        Envoi de {uploads.length} fichier
                        {uploads.length > 1 ? 's' : ''}
                    </p>
                    <ul className="flex flex-col gap-3">
                        {uploads.map((upload) => {
                            const done = upload.progress >= 100;

                            return (
                                <li
                                    key={upload.name}
                                    className="flex items-center gap-3"
                                >
                                    <span
                                        className={cn(
                                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                            done ? TILE : TILE,
                                        )}
                                    >
                                        {done ? (
                                            <CheckIcon size={13} />
                                        ) : (
                                            <ImageIcon size={13} />
                                        )}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-fg truncate text-xs">
                                            {upload.name}
                                        </p>
                                        <ProgressBar
                                            value={upload.progress}
                                            tone="brand"
                                            className="mt-1.5 h-1"
                                        />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            <ConfirmDialog
                open={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={confirmDelete}
                processing={deleting}
                title="Supprimer ce fichier ?"
                description={
                    <>
                        « {toDelete?.original_name} » sera supprimé
                        définitivement et son URL publique cessera de
                        fonctionner.
                    </>
                }
                confirmLabel="Supprimer"
            />
        </ConsoleLayout>
    );
}
