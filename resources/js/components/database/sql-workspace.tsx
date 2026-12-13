import {
    CodeIcon,
    KeyIcon,
    ListIcon,
    TableIcon,
    TerminalIcon,
    TrashIcon,
} from '@/components/icons';
import { TypeBadge } from '@/components/console/value';
import { BrowseBar } from '@/components/database/browse-bar';
import { DataGrid } from '@/components/database/data-grid';
import { MigrationsSheet } from '@/components/database/migrations-sheet';
import { useRemotePage } from '@/components/database/use-remote-page';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { Sheet } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { ProjectDatabase } from '@/types/models';
import { router, usePage } from '@inertiajs/react';
import { useState, type KeyboardEvent } from 'react';

type Mode = 'table' | 'sql';
type Table = ProjectDatabase['tables'][number];
type Column = Table['columns'][number];
type Row = Record<string, unknown>;

const TEMPLATES = [
    { label: 'SELECT', sql: 'SELECT * FROM tasks' },
    {
        label: 'CREATE TABLE',
        sql: 'CREATE TABLE tasks (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  title TEXT NOT NULL,\n  done INTEGER DEFAULT 0\n)',
    },
    {
        label: 'INSERT',
        sql: "INSERT INTO tasks (title) VALUES ('Première tâche')",
    },
];

function SqlEditor({ database }: { database: ProjectDatabase }) {
    const { flash } = usePage().props;
    const last =
        flash?.database_query?.database_uuid === database.uuid
            ? flash.database_query
            : null;
    const [sql, setSql] = useState(
        last?.sql ?? `SELECT * FROM ${database.tables[0]?.name ?? 'tasks'}`,
    );
    const [running, setRunning] = useState(false);
    const lines = sql.split('\n').length;

    const run = () => {
        if (!sql.trim()) return;
        router.post(
            `/dashboard/databases/${database.uuid}/query`,
            { sql },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setRunning(true),
                onFinish: () => setRunning(false),
            },
        );
    };

    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            run();
        }
    };

    const result = last?.result;

    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="border-line flex items-center justify-between gap-3 border-b px-4 py-2">
                <div className="flex flex-wrap gap-1">
                    {TEMPLATES.map((template) => (
                        <button
                            key={template.label}
                            type="button"
                            onClick={() => setSql(template.sql)}
                            className="border-line text-fg-muted hover:border-line-strong hover:text-fg rounded-md border px-2 py-1 font-mono text-[11px] transition-colors"
                        >
                            {template.label}
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-2">
                    <kbd className="border-line-strong text-fg-subtle hidden rounded border px-1.5 font-mono text-[10px] sm:inline">
                        ⌘ ↵
                    </kbd>
                    <Button
                        size="sm"
                        onClick={run}
                        disabled={running || !sql.trim()}
                    >
                        {running ? 'Exécution…' : 'Exécuter'}
                    </Button>
                </div>
            </div>

            <div className="bg-code flex font-mono text-[12.5px] leading-6">
                <div
                    aria-hidden="true"
                    className="border-code-line text-code-muted border-r px-3 py-3 text-right select-none"
                >
                    {Array.from({ length: Math.max(lines, 6) }).map(
                        (_, index) => (
                            <div key={index}>{index + 1}</div>
                        ),
                    )}
                </div>
                <textarea
                    value={sql}
                    onChange={(e) => setSql(e.target.value)}
                    onKeyDown={onKeyDown}
                    spellCheck={false}
                    rows={Math.max(lines, 6)}
                    className="text-code-fg flex-1 resize-none bg-transparent px-4 py-3 outline-none"
                    aria-label="Requête SQL"
                />
            </div>

            <div className="border-line bg-surface-2/60 flex items-center justify-between border-y px-4 py-2 text-xs">
                <span className="text-fg-muted font-medium">Résultat</span>
                {result?.kind === 'rows' && (
                    <span className="text-fg-subtle">
                        {result.rows?.length ?? 0} ligne(s)
                    </span>
                )}
                {result?.kind === 'success' && (
                    <span className="text-success">
                        {result.affected ?? 0} ligne(s) affectée(s)
                    </span>
                )}
            </div>

            {result?.kind === 'rows' ? (
                <DataGrid
                    className="max-h-80"
                    columns={(result.columns ?? []).map((name) => ({ name }))}
                    rows={result.rows ?? []}
                    empty="La requête n’a renvoyé aucune ligne."
                />
            ) : (
                <p className="text-fg-subtle px-5 py-8 text-center text-[13px]">
                    {result?.kind === 'success'
                        ? 'Requête exécutée avec succès.'
                        : 'Écrivez une requête puis exécutez-la avec ⌘ ↵.'}
                </p>
            )}
        </div>
    );
}

type Affinity = 'integer' | 'real' | 'text' | 'blob';

/** SQLite type affinity rules, simplified: decides which input to show. */
function affinity(type: string): Affinity {
    const t = type.toUpperCase();
    if (t.includes('INT')) return 'integer';
    if (t.includes('CHAR') || t.includes('CLOB') || t.includes('TEXT'))
        return 'text';
    if (t.includes('BLOB')) return 'blob';
    if (
        t.includes('REAL') ||
        t.includes('FLOA') ||
        t.includes('DOUB') ||
        t.includes('NUM') ||
        t.includes('DEC')
    )
        return 'real';

    return 'text';
}

const fieldInput =
    'h-9 w-full rounded-lg border border-line-strong bg-surface-2 px-3 text-[13px] text-fg outline-none focus:border-fg-subtle focus:ring-3 focus:ring-fg/5 disabled:opacity-50';

/** Supabase-like row editor: one typed input per column, JSON as an escape hatch. */
function RowSheet({
    open,
    onClose,
    database,
    table,
    row,
    onChanged,
}: {
    open: boolean;
    onClose: () => void;
    database: ProjectDatabase;
    table: Table;
    row: Row;
    onChanged: () => void;
}) {
    const primary = table.columns.find((c) => c.primary)?.name;
    const [mode, setMode] = useState<'fields' | 'json'>('fields');
    const [values, setValues] = useState<Row>(row);
    const [json, setJson] = useState(() => JSON.stringify(row, null, 2));
    const [saving, setSaving] = useState(false);
    const [confirming, setConfirming] = useState(false);

    const changed = Object.fromEntries(
        Object.entries(values).filter(
            ([key, value]) => key !== primary && value !== row[key],
        ),
    );
    const dirty =
        mode === 'json'
            ? json !== JSON.stringify(row, null, 2)
            : Object.keys(changed).length > 0;
    const rowUrl = primary
        ? `/dashboard/databases/${database.uuid}/tables/${encodeURIComponent(table.name)}/rows/${encodeURIComponent(String(row[primary]))}`
        : null;

    const setValue = (column: Column, raw: string) => {
        const kind = affinity(column.type);
        let value: unknown = raw;
        if (raw === '' && column.nullable) value = null;
        else if (kind === 'integer' || kind === 'real')
            value = raw === '' ? null : Number(raw);
        setValues((current) => ({ ...current, [column.name]: value }));
    };

    const save = () => {
        if (!rowUrl) return;
        const data = mode === 'json' ? json : JSON.stringify(changed);
        router.patch(
            rowUrl,
            { data },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
                onSuccess: () => {
                    onChanged();
                    onClose();
                },
            },
        );
    };

    const destroy = () => {
        if (!rowUrl) return;
        router.delete(rowUrl, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => {
                setConfirming(false);
                onChanged();
                onClose();
            },
        });
    };

    return (
        <>
            <Sheet
                open={open}
                onClose={onClose}
                title={
                    primary
                        ? `${table.name} · ${primary} = ${String(row[primary])}`
                        : table.name
                }
                footer={
                    primary ? (
                        <>
                            <Button
                                variant="danger-soft"
                                onClick={() => setConfirming(true)}
                            >
                                <TrashIcon size={14} /> Supprimer
                            </Button>
                            <Button
                                className="flex-1"
                                onClick={save}
                                disabled={saving || !dirty}
                            >
                                {saving ? 'Enregistrement…' : 'Enregistrer'}
                            </Button>
                        </>
                    ) : undefined
                }
            >
                {!primary && (
                    <p className="border-warning/25 bg-warning-soft text-fg-muted mb-4 rounded-lg border px-3 py-2 text-xs">
                        Cette table n’a pas de clé primaire : la ligne est en
                        lecture seule.
                    </p>
                )}

                <div className="mb-4 flex items-center justify-between">
                    <p className="text-fg-muted text-[13px]">
                        {table.columns.length} colonnes
                    </p>
                    <Segmented
                        value={mode}
                        onChange={setMode}
                        options={[
                            {
                                value: 'fields',
                                label: <ListIcon size={13} />,
                                title: 'Champs',
                            },
                            {
                                value: 'json',
                                label: <CodeIcon size={13} />,
                                title: 'JSON',
                            },
                        ]}
                    />
                </div>

                {mode === 'fields' ? (
                    <div className="flex flex-col gap-4">
                        {table.columns.map((column) => {
                            const kind = affinity(column.type);
                            const value = values[column.name];
                            const readOnly =
                                !primary || column.primary || kind === 'blob';

                            return (
                                <label key={column.name} className="block">
                                    <span className="mb-1.5 flex items-center gap-2">
                                        {column.primary && (
                                            <KeyIcon
                                                size={12}
                                                className="text-tint-ink"
                                            />
                                        )}
                                        <span className="text-fg font-mono text-[12.5px]">
                                            {column.name}
                                        </span>
                                        <TypeBadge
                                            type={column.type || 'TEXT'}
                                        />
                                        {!column.nullable &&
                                            !column.primary && (
                                                <span className="text-fg-subtle text-[10px]">
                                                    requis
                                                </span>
                                            )}
                                    </span>
                                    {kind === 'text' &&
                                    typeof value === 'string' &&
                                    value.length > 60 ? (
                                        <textarea
                                            value={value}
                                            onChange={(e) =>
                                                setValue(column, e.target.value)
                                            }
                                            disabled={readOnly}
                                            rows={4}
                                            className={cn(
                                                fieldInput,
                                                'h-auto py-2',
                                            )}
                                        />
                                    ) : (
                                        <input
                                            type={
                                                kind === 'integer' ||
                                                kind === 'real'
                                                    ? 'number'
                                                    : 'text'
                                            }
                                            step={
                                                kind === 'real'
                                                    ? 'any'
                                                    : undefined
                                            }
                                            value={
                                                value === null ||
                                                value === undefined
                                                    ? ''
                                                    : typeof value === 'object'
                                                      ? JSON.stringify(value)
                                                      : String(
                                                            value as
                                                                | string
                                                                | number
                                                                | boolean,
                                                        )
                                            }
                                            placeholder={
                                                value === null
                                                    ? 'NULL'
                                                    : undefined
                                            }
                                            onChange={(e) =>
                                                setValue(column, e.target.value)
                                            }
                                            disabled={readOnly}
                                            className={cn(
                                                fieldInput,
                                                (kind === 'integer' ||
                                                    kind === 'real') &&
                                                    'font-mono',
                                            )}
                                        />
                                    )}
                                </label>
                            );
                        })}
                    </div>
                ) : (
                    <textarea
                        value={json}
                        onChange={(e) => setJson(e.target.value)}
                        disabled={!primary}
                        spellCheck={false}
                        rows={16}
                        className="border-code-line bg-code text-code-fg w-full resize-y rounded-xl border p-3 font-mono text-[12px] leading-5 outline-none"
                        aria-label="Ligne au format JSON"
                    />
                )}
            </Sheet>

            <ConfirmDialog
                open={confirming}
                onClose={() => setConfirming(false)}
                onConfirm={destroy}
                title="Supprimer cette ligne ?"
                description={`La ligne ${primary ? `${primary} = ${String(row[primary ?? ''])}` : ''} de « ${table.name} » sera supprimée définitivement.`}
                confirmLabel="Supprimer"
            />
        </>
    );
}

function TableEditor({ database }: { database: ProjectDatabase }) {
    const [selected, setSelected] = useState(database.tables[0]?.name ?? '');
    const [rowIndex, setRowIndex] = useState<number | null>(null);
    const table =
        database.tables.find((t) => t.name === selected) ?? database.tables[0];

    // Hooks run unconditionally; the empty state is decided after them.
    const browse = useRemotePage<Row>(
        table
            ? `/dashboard/databases/${database.uuid}/tables/${encodeURIComponent(table.name)}/rows`
            : null,
        (payload) => {
            const p = payload as {
                rows: Row[];
                total: number;
                last_page: number;
            };

            return { items: p.rows, total: p.total, lastPage: p.last_page };
        },
        table?.rows ?? [],
    );

    if (!table) {
        return (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
                <TableIcon size={20} className="text-fg-subtle" />
                <p className="text-fg text-sm font-medium">Aucune table</p>
                <p className="text-fg-muted max-w-xs text-[13px]">
                    Créez votre schéma avec une migration ou le modèle CREATE
                    TABLE de l’éditeur SQL.
                </p>
            </div>
        );
    }

    const row = rowIndex !== null ? (browse.items[rowIndex] ?? null) : null;

    return (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[200px_1fr]">
            <aside className="border-line border-b p-2 lg:border-r lg:border-b-0">
                <p className="text-fg-subtle px-2 pt-1 pb-2 text-[11px] font-medium">
                    Tables · {database.tables.length}
                </p>
                <div className="flex gap-1 overflow-x-auto lg:flex-col">
                    {database.tables.map((t) => (
                        <button
                            key={t.name}
                            type="button"
                            onClick={() => {
                                setSelected(t.name);
                                setRowIndex(null);
                            }}
                            className={cn(
                                'flex min-w-max items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors',
                                table.name === t.name
                                    ? 'bg-surface-2 text-fg font-medium'
                                    : 'text-fg-muted hover:bg-surface-2/60',
                            )}
                        >
                            <TableIcon size={13} className="text-fg-subtle" />
                            <span className="flex-1 truncate">{t.name}</span>
                            <span className="text-fg-subtle text-[11px] tabular-nums">
                                {t.count ?? t.rows.length}
                            </span>
                        </button>
                    ))}
                </div>
            </aside>

            <div className="flex min-w-0 flex-col">
                <div className="border-line flex items-center justify-between gap-3 border-b px-4 py-2">
                    <p className="text-fg truncate text-[13px] font-medium">
                        {table.name}
                    </p>
                    <span className="text-fg-subtle text-[11px]">
                        {table.columns.length} colonnes
                    </span>
                </div>
                <BrowseBar
                    search={browse.search}
                    onSearch={browse.setSearch}
                    placeholder="Rechercher dans la table…"
                    total={browse.total}
                    unit="lignes"
                    page={browse.page}
                    lastPage={browse.lastPage}
                    onPage={browse.setPage}
                    loading={browse.loading}
                    onReload={browse.reload}
                />
                {browse.error && (
                    <p className="border-line bg-danger-soft text-danger border-b px-4 py-2 text-xs">
                        {browse.error}
                    </p>
                )}
                <DataGrid
                    className={cn(
                        'max-h-[460px] transition-opacity',
                        browse.loading && 'opacity-60',
                    )}
                    columns={table.columns}
                    rows={browse.items}
                    onRowClick={setRowIndex}
                    selectedIndex={rowIndex}
                    empty={
                        browse.search
                            ? 'Aucune ligne ne correspond à la recherche.'
                            : 'Cette table est vide.'
                    }
                />
            </div>

            {row && (
                <RowSheet
                    key={`${table.name}-${rowIndex}-${JSON.stringify(row)}`}
                    open
                    onClose={() => setRowIndex(null)}
                    database={database}
                    table={table}
                    row={row}
                    onChanged={browse.reload}
                />
            )}
        </div>
    );
}

export function SqlWorkspace({ database }: { database: ProjectDatabase }) {
    const { flash } = usePage().props;
    const [mode, setMode] = useState<Mode>(
        flash?.database_query?.database_uuid === database.uuid
            ? 'sql'
            : 'table',
    );
    const [migrationsOpen, setMigrationsOpen] = useState(false);

    return (
        <>
            <div className="border-line flex items-center justify-between gap-3 border-b px-4 py-2.5">
                <Segmented
                    value={mode}
                    onChange={setMode}
                    options={[
                        {
                            value: 'table',
                            label: (
                                <>
                                    <TableIcon size={13} /> Tables
                                </>
                            ),
                        },
                        {
                            value: 'sql',
                            label: (
                                <>
                                    <TerminalIcon size={13} /> Éditeur SQL
                                </>
                            ),
                        },
                    ]}
                />
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setMigrationsOpen(true)}
                >
                    <CodeIcon size={14} /> Migrations
                    {(database.migrations?.length ?? 0) > 0 && (
                        <span className="bg-surface-3 text-fg-muted rounded px-1.5 text-[10px] tabular-nums">
                            {database.migrations?.length}
                        </span>
                    )}
                </Button>
            </div>

            {mode === 'table' ? (
                <TableEditor database={database} />
            ) : (
                <SqlEditor database={database} />
            )}

            <MigrationsSheet
                open={migrationsOpen}
                onClose={() => setMigrationsOpen(false)}
                database={database}
            />
        </>
    );
}
