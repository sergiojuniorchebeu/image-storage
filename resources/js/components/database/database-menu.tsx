import { MigrationsSheet } from '@/components/database/migrations-sheet';
import {
    CodeIcon,
    DatabaseIcon,
    DownloadIcon,
    FileIcon,
    HistoryIcon,
    KeyIcon,
    PencilIcon,
    PlusIcon,
    SettingsIcon,
    TableIcon,
    TerminalIcon,
    TrashIcon,
    UploadIcon,
    type IconComponent,
} from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import {
    Dropdown,
    DropdownItem,
    DropdownSeparator,
} from '@/components/ui/dropdown';
import { Sheet } from '@/components/ui/sheet';
import { formatBytes, formatDateTime, formatRelative } from '@/lib/format';
import { TILE } from '@/lib/services';
import { cn } from '@/lib/utils';
import type { ProjectDatabase } from '@/types/models';
import { router } from '@inertiajs/react';
import { useRef, useState } from 'react';

type Activity = NonNullable<ProjectDatabase['activities']>[number];

const ACTIONS: Record<
    string,
    { label: string; icon: IconComponent; danger?: boolean }
> = {
    'sql.executed': { label: 'Requête SQL exécutée', icon: TerminalIcon },
    'migration.applied': { label: 'Migration appliquée', icon: CodeIcon },
    'collection.created': { label: 'Collection créée', icon: PlusIcon },
    'document.created': { label: 'Document créé', icon: FileIcon },
    'document.updated': { label: 'Document modifié', icon: PencilIcon },
    'document.deleted': {
        label: 'Document supprimé',
        icon: TrashIcon,
        danger: true,
    },
    'row.updated': { label: 'Ligne modifiée', icon: PencilIcon },
    'row.deleted': { label: 'Ligne supprimée', icon: TrashIcon, danger: true },
    'backup.downloaded': {
        label: 'Sauvegarde téléchargée',
        icon: DownloadIcon,
    },
    'backup.restored': {
        label: 'Base restaurée',
        icon: UploadIcon,
        danger: true,
    },
};

function ActivitySheet({
    open,
    onClose,
    activities,
}: {
    open: boolean;
    onClose: () => void;
    activities: Activity[];
}) {
    return (
        <Sheet
            open={open}
            onClose={onClose}
            title="Activité"
            className="max-w-lg"
        >
            <p className="text-fg-muted text-[13px]">
                Les {activities.length} dernières actions effectuées depuis la
                console.
            </p>
            {activities.length === 0 ? (
                <p className="border-line-strong text-fg-subtle mt-6 rounded-xl border border-dashed px-4 py-10 text-center text-[13px]">
                    Aucune activité pour le moment.
                </p>
            ) : (
                <ol className="relative mt-6">
                    <span
                        aria-hidden="true"
                        className="bg-line absolute top-2 bottom-2 left-[13px] w-px"
                    />
                    {activities.map((activity) => {
                        const meta = ACTIONS[activity.action] ?? {
                            label: activity.action,
                            icon: DatabaseIcon,
                        };
                        const Icon = meta.icon;
                        const details = Object.entries(
                            activity.context ?? {},
                        ).filter(([, v]) => v !== null && v !== '');

                        return (
                            <li
                                key={activity.id}
                                className="relative flex gap-3 pb-5 last:pb-0"
                            >
                                <span
                                    className={cn(
                                        'ring-surface relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4',
                                        meta.danger
                                            ? 'bg-danger-soft text-danger'
                                            : TILE,
                                    )}
                                >
                                    <Icon size={12} />
                                </span>
                                <div className="min-w-0 flex-1 pt-0.5">
                                    <div className="flex items-baseline justify-between gap-3">
                                        <p className="text-fg text-[13px] font-medium">
                                            {meta.label}
                                        </p>
                                        <span
                                            className="text-fg-subtle shrink-0 text-[11px]"
                                            title={formatDateTime(
                                                activity.created_at,
                                            )}
                                        >
                                            {formatRelative(
                                                activity.created_at,
                                            )}
                                        </span>
                                    </div>
                                    <p className="text-fg-subtle text-xs">
                                        {activity.user?.name ??
                                            'Utilisateur supprimé'}
                                    </p>
                                    {details.length > 0 && (
                                        <div className="mt-1.5 flex flex-wrap gap-1">
                                            {details.map(([key, value]) => (
                                                <span
                                                    key={key}
                                                    className="border-line bg-surface-2 text-fg-muted max-w-full truncate rounded border px-1.5 py-0.5 font-mono text-[10.5px]"
                                                >
                                                    {key}: {String(value)}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ol>
            )}
        </Sheet>
    );
}

function RestoreDialog({
    open,
    onClose,
    database,
}: {
    open: boolean;
    onClose: () => void;
    database: ProjectDatabase;
}) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const [understood, setUnderstood] = useState(false);
    const [processing, setProcessing] = useState(false);

    const close = () => {
        setFile(null);
        setUnderstood(false);
        onClose();
    };

    const restore = () => {
        if (!file) return;
        router.post(
            `/dashboard/databases/${database.uuid}/restore`,
            { database_file: file },
            {
                forceFormData: true,
                preserveScroll: true,
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
                onSuccess: close,
            },
        );
    };

    return (
        <Dialog
            open={open}
            onClose={close}
            title="Restaurer une sauvegarde"
            description={`Remplace tout le contenu de « ${database.name} » par un fichier SQLite.`}
            footer={
                <>
                    <Button variant="ghost" size="sm" onClick={close}>
                        Annuler
                    </Button>
                    <Button
                        variant="danger"
                        size="sm"
                        onClick={restore}
                        disabled={!file || !understood || processing}
                    >
                        {processing ? 'Restauration…' : 'Restaurer'}
                    </Button>
                </>
            }
        >
            <input
                ref={inputRef}
                type="file"
                accept=".sqlite,.sqlite3,.db,application/vnd.sqlite3"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="border-line-strong hover:bg-surface-2 flex w-full items-center gap-3 rounded-xl border border-dashed p-4 text-left transition-colors"
            >
                <span
                    className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                        TILE,
                    )}
                >
                    <UploadIcon size={16} />
                </span>
                <span className="min-w-0">
                    <span className="text-fg block truncate text-[13px] font-medium">
                        {file ? file.name : 'Choisir un fichier .sqlite'}
                    </span>
                    <span className="text-fg-subtle block text-xs">
                        {file
                            ? formatBytes(file.size)
                            : `${formatBytes(database.quota_bytes)} maximum`}
                    </span>
                </span>
            </button>
            <label className="border-danger/25 bg-danger-soft text-fg-muted mt-4 flex items-start gap-2.5 rounded-lg border p-3 text-[13px]">
                <input
                    type="checkbox"
                    checked={understood}
                    onChange={(e) => setUnderstood(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--danger)]"
                />
                Je comprends que les données actuelles seront définitivement
                remplacées. Téléchargez une sauvegarde avant si besoin.
            </label>
        </Dialog>
    );
}

/** "Paramètres" menu of the database bar: backup, restore, migrations, activity. */
export function DatabaseMenu({ database }: { database: ProjectDatabase }) {
    const [panel, setPanel] = useState<
        'restore' | 'migrations' | 'activity' | null
    >(null);
    const migrations = database.migrations?.length ?? 0;

    return (
        <>
            <Dropdown
                className="w-60"
                trigger={({ toggle }) => (
                    <Button size="sm" variant="secondary" onClick={toggle}>
                        <SettingsIcon size={14} /> Paramètres
                    </Button>
                )}
            >
                {(close) => (
                    <>
                        <DropdownItem
                            icon={<DownloadIcon size={14} />}
                            onClick={() => {
                                close();
                                window.location.assign(
                                    `/dashboard/databases/${database.uuid}/download`,
                                );
                            }}
                        >
                            Télécharger la sauvegarde
                        </DropdownItem>
                        <DropdownItem
                            icon={<UploadIcon size={14} />}
                            onClick={() => {
                                close();
                                setPanel('restore');
                            }}
                        >
                            Restaurer une sauvegarde
                        </DropdownItem>
                        <DropdownSeparator />
                        {database.engine === 'sqlite' && (
                            <DropdownItem
                                icon={<TableIcon size={14} />}
                                onClick={() => {
                                    close();
                                    setPanel('migrations');
                                }}
                            >
                                <span className="flex-1">Migrations</span>
                                <span className="text-fg-subtle text-[11px] tabular-nums">
                                    {migrations}
                                </span>
                            </DropdownItem>
                        )}
                        <DropdownItem
                            icon={<HistoryIcon size={14} />}
                            onClick={() => {
                                close();
                                setPanel('activity');
                            }}
                        >
                            Activité
                        </DropdownItem>
                        <DropdownSeparator />
                        <div className="text-fg-subtle flex items-center gap-2 px-2.5 py-1.5 text-[11px]">
                            <KeyIcon size={11} /> Accès API par clé serveur
                            uniquement
                        </div>
                    </>
                )}
            </Dropdown>

            <RestoreDialog
                open={panel === 'restore'}
                onClose={() => setPanel(null)}
                database={database}
            />
            {database.engine === 'sqlite' && (
                <MigrationsSheet
                    open={panel === 'migrations'}
                    onClose={() => setPanel(null)}
                    database={database}
                />
            )}
            <ActivitySheet
                open={panel === 'activity'}
                onClose={() => setPanel(null)}
                activities={database.activities ?? []}
            />
        </>
    );
}
