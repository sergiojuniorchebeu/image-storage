import {
    ChevronRightIcon,
    CodeIcon,
    FileIcon,
    ListIcon,
    PencilIcon,
    PlusIcon,
    TableIcon,
    TrashIcon,
} from '@/components/icons';
import { TypeBadge, Value, valueType } from '@/components/console/value';
import { BrowseBar } from '@/components/database/browse-bar';
import { DataGrid } from '@/components/database/data-grid';
import { useRemotePage } from '@/components/database/use-remote-page';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { Sheet } from '@/components/ui/sheet';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ProjectDatabase } from '@/types/models';
import { router } from '@inertiajs/react';
import { useMemo, useState, type FormEvent } from 'react';

type Collection = ProjectDatabase['collections'][number];
type DocumentRecord = Collection['records'][number];
type FieldDraft = {
    key: string;
    type: 'string' | 'number' | 'boolean' | 'null';
    value: string;
};

const paneTitle =
    'flex h-10 items-center justify-between gap-2 border-b border-line px-3 text-[12px] font-medium text-fg-muted';

/** First readable string of a document, used as a list preview. */
function preview(record: DocumentRecord): string {
    const first = Object.values(record.data).find((v) => typeof v === 'string');

    return typeof first === 'string'
        ? first
        : `${Object.keys(record.data).length} champ(s)`;
}

/** Firestore-like field row; maps and arrays expand into indented children. */
function FieldRow({
    name,
    value,
    depth = 0,
}: {
    name: string;
    value: unknown;
    depth?: number;
}) {
    const type = valueType(value);
    const nested = type === 'map' || type === 'array';
    const [open, setOpen] = useState(
        depth === 0 && nested && Object.keys(value as object).length <= 4,
    );

    return (
        <>
            <div
                className={cn(
                    'border-line flex min-h-9 items-center gap-2 border-b pr-4 text-[13px]',
                    nested && 'hover:bg-surface-2/60 cursor-pointer',
                )}
                style={{ paddingLeft: 16 + depth * 18 }}
                onClick={nested ? () => setOpen((v) => !v) : undefined}
            >
                <span className="text-fg-subtle flex w-3 shrink-0 justify-center">
                    {nested && (
                        <ChevronRightIcon
                            size={12}
                            className={cn(
                                'transition-transform',
                                open && 'rotate-90',
                            )}
                        />
                    )}
                </span>
                <span className="text-fg w-40 shrink-0 truncate font-mono text-[12px]">
                    {name}
                </span>
                <span className="min-w-0 flex-1">
                    {nested && open ? (
                        <span className="text-fg-subtle text-[11px]">
                            {type === 'array'
                                ? `${(value as unknown[]).length} élément(s)`
                                : `${Object.keys(value as object).length} champ(s)`}
                        </span>
                    ) : (
                        <Value value={value} className="block" />
                    )}
                </span>
                <TypeBadge type={type} />
            </div>
            {nested &&
                open &&
                Object.entries(value as Record<string, unknown>).map(
                    ([key, child]) => (
                        <FieldRow
                            key={key}
                            name={key}
                            value={child}
                            depth={depth + 1}
                        />
                    ),
                )}
        </>
    );
}

function parseField(field: FieldDraft): unknown {
    if (field.type === 'number') return Number(field.value);
    if (field.type === 'boolean') return field.value === 'true';
    if (field.type === 'null') return null;

    return field.value;
}

/** Flat documents can be edited field by field; nested ones open in JSON. */
function toDrafts(data: Record<string, unknown>): FieldDraft[] | null {
    const drafts: FieldDraft[] = [];
    for (const [key, value] of Object.entries(data)) {
        const type = valueType(value);
        if (type === 'map' || type === 'array') return null;
        drafts.push({
            key,
            type: type as FieldDraft['type'],
            value:
                value === null
                    ? ''
                    : String(value as string | number | boolean),
        });
    }

    return drafts.length ? drafts : [{ key: '', type: 'string', value: '' }];
}

function DocumentSheet({
    onClose,
    database,
    collection,
    record,
    onSaved,
}: {
    onClose: () => void;
    database: ProjectDatabase;
    collection: Collection;
    record: DocumentRecord | null;
    onSaved: () => void;
}) {
    const initialDrafts = record
        ? toDrafts(record.data)
        : [{ key: 'title', type: 'string' as const, value: '' }];
    const [mode, setMode] = useState<'fields' | 'json'>(
        initialDrafts ? 'fields' : 'json',
    );
    const [fields, setFields] = useState<FieldDraft[]>(initialDrafts ?? []);
    const [json, setJson] = useState(() =>
        JSON.stringify(record?.data ?? { title: 'Première donnée' }, null, 2),
    );
    const [saving, setSaving] = useState(false);

    const update = (index: number, patch: Partial<FieldDraft>) =>
        setFields((current) =>
            current.map((field, i) =>
                i === index ? { ...field, ...patch } : field,
            ),
        );

    const switchMode = (next: 'fields' | 'json') => {
        if (next === 'json') {
            setJson(
                JSON.stringify(
                    Object.fromEntries(
                        fields
                            .filter((f) => f.key.trim())
                            .map((f) => [f.key.trim(), parseField(f)]),
                    ),
                    null,
                    2,
                ),
            );
        } else {
            try {
                const drafts = toDrafts(
                    JSON.parse(json) as Record<string, unknown>,
                );
                if (!drafts) return;
                setFields(drafts);
            } catch {
                return;
            }
        }
        setMode(next);
    };

    const submit = () => {
        const document =
            mode === 'json'
                ? json
                : JSON.stringify(
                      Object.fromEntries(
                          fields
                              .filter((f) => f.key.trim())
                              .map((f) => [f.key.trim(), parseField(f)]),
                      ),
                  );
        const base = `/dashboard/databases/${database.uuid}/collections/${collection.id}/documents`;
        const options = {
            preserveScroll: true,
            preserveState: true,
            onStart: () => setSaving(true),
            onFinish: () => setSaving(false),
            onSuccess: () => {
                onSaved();
                onClose();
            },
        };

        if (record) router.patch(`${base}/${record.id}`, { document }, options);
        else router.post(base, { document }, options);
    };

    const inputClass =
        'h-8 min-w-0 rounded-md border border-line-strong bg-surface-2 px-2.5 text-[13px] text-fg outline-none focus:border-fg-subtle';

    return (
        <Sheet
            open
            onClose={onClose}
            title={
                record
                    ? `Modifier · ${record.id}`
                    : `Nouveau document · ${collection.name}`
            }
            footer={
                <>
                    <Button variant="ghost" onClick={onClose}>
                        Annuler
                    </Button>
                    <Button
                        className="flex-1"
                        onClick={submit}
                        disabled={saving}
                    >
                        {saving ? 'Enregistrement…' : 'Enregistrer'}
                    </Button>
                </>
            }
        >
            <div className="flex items-center justify-between gap-3">
                <p className="text-fg-muted text-[13px]">
                    {record
                        ? 'Les champs retirés seront supprimés du document.'
                        : 'L’identifiant est généré automatiquement.'}
                </p>
                <Segmented
                    value={mode}
                    onChange={switchMode}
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
                <div className="mt-5 flex flex-col gap-2">
                    <div className="text-fg-subtle grid grid-cols-[1fr_92px_1fr_28px] gap-2 px-0.5 text-[11px] font-medium">
                        <span>Champ</span>
                        <span>Type</span>
                        <span>Valeur</span>
                        <span />
                    </div>
                    {fields.map((field, index) => (
                        <div
                            key={index}
                            className="grid grid-cols-[1fr_92px_1fr_28px] items-center gap-2"
                        >
                            <input
                                value={field.key}
                                onChange={(e) =>
                                    update(index, { key: e.target.value })
                                }
                                placeholder="nom"
                                className={cn(inputClass, 'font-mono')}
                            />
                            <select
                                value={field.type}
                                onChange={(e) =>
                                    update(index, {
                                        type: e.target
                                            .value as FieldDraft['type'],
                                        value: '',
                                    })
                                }
                                className={inputClass}
                            >
                                <option value="string">string</option>
                                <option value="number">number</option>
                                <option value="boolean">boolean</option>
                                <option value="null">null</option>
                            </select>
                            {field.type === 'boolean' ? (
                                <select
                                    value={field.value || 'false'}
                                    onChange={(e) =>
                                        update(index, { value: e.target.value })
                                    }
                                    className={inputClass}
                                >
                                    <option value="true">true</option>
                                    <option value="false">false</option>
                                </select>
                            ) : (
                                <input
                                    value={field.value}
                                    onChange={(e) =>
                                        update(index, { value: e.target.value })
                                    }
                                    disabled={field.type === 'null'}
                                    type={
                                        field.type === 'number'
                                            ? 'number'
                                            : 'text'
                                    }
                                    placeholder={
                                        field.type === 'null'
                                            ? 'null'
                                            : 'valeur'
                                    }
                                    className={cn(
                                        inputClass,
                                        'disabled:opacity-50',
                                    )}
                                />
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    setFields((current) =>
                                        current.filter((_, i) => i !== index),
                                    )
                                }
                                disabled={fields.length === 1}
                                className="text-fg-subtle hover:bg-danger-soft hover:text-danger flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-30"
                                aria-label="Retirer le champ"
                            >
                                <TrashIcon size={13} />
                            </button>
                        </div>
                    ))}
                    <button
                        type="button"
                        onClick={() =>
                            setFields((current) => [
                                ...current,
                                { key: '', type: 'string', value: '' },
                            ])
                        }
                        className="border-line-strong text-fg-muted hover:text-fg mt-1 flex h-8 items-center justify-center gap-1.5 rounded-md border border-dashed text-[12px]"
                    >
                        <PlusIcon size={13} /> Ajouter un champ
                    </button>
                </div>
            ) : (
                <>
                    {record && !toDrafts(record.data) && (
                        <p className="border-line bg-surface-2 text-fg-muted mt-4 rounded-lg border px-3 py-2 text-xs">
                            Ce document contient des objets imbriqués : il
                            s’édite en JSON.
                        </p>
                    )}
                    <textarea
                        value={json}
                        onChange={(e) => setJson(e.target.value)}
                        spellCheck={false}
                        rows={16}
                        className="border-code-line bg-code text-code-fg mt-4 w-full resize-y rounded-xl border p-3 font-mono text-[12px] leading-5 outline-none"
                        aria-label="Document JSON"
                    />
                </>
            )}
        </Sheet>
    );
}

export function CollectionsExplorer({
    database,
}: {
    database: ProjectDatabase;
}) {
    const [collectionId, setCollectionId] = useState(
        database.collections[0]?.id ?? 0,
    );
    const [documentId, setDocumentId] = useState<string | null>(null);
    const [view, setView] = useState<'documents' | 'table'>('documents');
    const [newCollection, setNewCollection] = useState<string | null>(null);
    const [editor, setEditor] = useState<{
        record: DocumentRecord | null;
    } | null>(null);
    const [toDelete, setToDelete] = useState<DocumentRecord | null>(null);

    const collection =
        database.collections.find((c) => c.id === collectionId) ??
        database.collections[0];

    const browse = useRemotePage<DocumentRecord>(
        collection
            ? `/dashboard/databases/${database.uuid}/collections/${collection.id}/documents`
            : null,
        (payload) => {
            const p = payload as {
                data: DocumentRecord[];
                meta: { total: number; last_page: number };
            };

            return {
                items: p.data,
                total: p.meta.total,
                lastPage: p.meta.last_page,
            };
        },
        collection?.records ?? [],
    );

    const records = browse.items;
    const record =
        records.find((r) => r.id === documentId) ?? records[0] ?? null;

    const tableColumns = useMemo(() => {
        const keys = new Set<string>();
        records.forEach((r) => Object.keys(r.data).forEach((k) => keys.add(k)));

        return [
            { name: 'id', primary: true },
            ...[...keys].slice(0, 12).map((name) => ({ name })),
        ];
    }, [records]);

    const createCollection = (e: FormEvent) => {
        e.preventDefault();
        if (!newCollection?.trim()) return;
        router.post(
            `/dashboard/databases/${database.uuid}/collections`,
            { name: newCollection },
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => setNewCollection(null),
            },
        );
    };

    const destroy = () => {
        if (!collection || !toDelete) return;
        router.delete(
            `/dashboard/databases/${database.uuid}/collections/${collection.id}/documents/${toDelete.id}`,
            {
                preserveScroll: true,
                preserveState: true,
                onSuccess: () => {
                    if (documentId === toDelete.id) setDocumentId(null);
                    setToDelete(null);
                    browse.reload();
                },
            },
        );
    };

    return (
        <>
            <div className="border-line flex items-center justify-between gap-3 border-b px-4 py-2.5">
                <Segmented
                    value={view}
                    onChange={setView}
                    options={[
                        {
                            value: 'documents',
                            label: (
                                <>
                                    <FileIcon size={13} /> Documents
                                </>
                            ),
                        },
                        {
                            value: 'table',
                            label: (
                                <>
                                    <TableIcon size={13} /> Tableau
                                </>
                            ),
                        },
                    ]}
                />
                {collection && (
                    <Button
                        size="sm"
                        onClick={() => setEditor({ record: null })}
                    >
                        <PlusIcon size={14} /> Document
                    </Button>
                )}
            </div>

            <div
                className={cn(
                    'grid min-h-[480px]',
                    collection
                        ? 'lg:grid-cols-[200px_1fr]'
                        : 'lg:grid-cols-[200px_1fr]',
                )}
            >
                {/* Collections */}
                <div className="border-line border-b lg:border-r lg:border-b-0">
                    <div className={paneTitle}>
                        Collections
                        <button
                            type="button"
                            onClick={() => setNewCollection('')}
                            className="text-fg-subtle hover:bg-surface-2 hover:text-fg flex h-6 w-6 items-center justify-center rounded-md"
                            aria-label="Nouvelle collection"
                        >
                            <PlusIcon size={13} />
                        </button>
                    </div>
                    {newCollection !== null && (
                        <form
                            onSubmit={createCollection}
                            className="border-line border-b p-2"
                        >
                            <input
                                autoFocus
                                value={newCollection}
                                onChange={(e) =>
                                    setNewCollection(e.target.value)
                                }
                                onBlur={() =>
                                    !newCollection.trim() &&
                                    setNewCollection(null)
                                }
                                placeholder="nom_collection"
                                className="border-line-strong bg-surface-2 text-fg focus:border-fg-subtle h-8 w-full rounded-md border px-2.5 font-mono text-[12px] outline-none"
                            />
                        </form>
                    )}
                    <div className="p-1.5">
                        {database.collections.map((c) => (
                            <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                    setCollectionId(c.id);
                                    setDocumentId(null);
                                }}
                                className={cn(
                                    'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors',
                                    collection?.id === c.id
                                        ? 'bg-surface-2 text-fg font-medium'
                                        : 'text-fg-muted hover:bg-surface-2/60',
                                )}
                            >
                                <span className="flex-1 truncate font-mono text-[12px]">
                                    {c.name}
                                </span>
                                <span className="text-fg-subtle text-[11px] tabular-nums">
                                    {c.count ?? ''}
                                </span>
                            </button>
                        ))}
                        {database.collections.length === 0 &&
                            newCollection === null && (
                                <button
                                    type="button"
                                    onClick={() => setNewCollection('')}
                                    className="text-fg-subtle hover:text-fg w-full rounded-md px-2.5 py-6 text-center text-[12px]"
                                >
                                    Créer une première collection
                                </button>
                            )}
                    </div>
                </div>

                {!collection ? (
                    <div className="text-fg-subtle flex items-center justify-center px-6 py-16 text-center text-[13px]">
                        Une collection regroupe des documents JSON, comme une
                        table sans schéma.
                    </div>
                ) : (
                    <div className="flex min-w-0 flex-col">
                        <BrowseBar
                            search={browse.search}
                            onSearch={browse.setSearch}
                            placeholder="Rechercher dans les documents…"
                            total={browse.total}
                            unit="documents"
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

                        {view === 'table' ? (
                            <DataGrid
                                className={cn(
                                    'max-h-[440px] transition-opacity',
                                    browse.loading && 'opacity-60',
                                )}
                                columns={tableColumns}
                                rows={records.map((r) => ({
                                    id: r.id,
                                    ...r.data,
                                }))}
                                onRowClick={(index) => {
                                    setDocumentId(records[index].id);
                                    setView('documents');
                                }}
                                empty={
                                    browse.search
                                        ? 'Aucun document ne correspond à la recherche.'
                                        : 'Aucun document dans cette collection.'
                                }
                            />
                        ) : (
                            <div
                                className={cn(
                                    'grid flex-1 transition-opacity lg:grid-cols-[240px_1fr]',
                                    browse.loading && 'opacity-60',
                                )}
                            >
                                {/* Documents */}
                                <div className="border-line border-b lg:border-r lg:border-b-0">
                                    <div className="max-h-[440px] overflow-y-auto p-1.5">
                                        {records.map((r) => (
                                            <button
                                                key={r.id}
                                                type="button"
                                                onClick={() =>
                                                    setDocumentId(r.id)
                                                }
                                                className={cn(
                                                    'w-full rounded-md px-2.5 py-1.5 text-left transition-colors',
                                                    record?.id === r.id
                                                        ? 'bg-brand-soft'
                                                        : 'hover:bg-surface-2/60',
                                                )}
                                            >
                                                <span className="text-fg block truncate font-mono text-[11.5px]">
                                                    {r.id}
                                                </span>
                                                <span className="text-fg-subtle block truncate text-[11px]">
                                                    {preview(r)}
                                                </span>
                                            </button>
                                        ))}
                                        {records.length === 0 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setEditor({ record: null })
                                                }
                                                className="text-fg-subtle hover:text-fg w-full rounded-md px-2.5 py-6 text-center text-[12px]"
                                            >
                                                {browse.search
                                                    ? 'Aucun résultat.'
                                                    : 'Ajouter un premier document'}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* Fields */}
                                <div className="min-w-0">
                                    {record ? (
                                        <>
                                            <div className={paneTitle}>
                                                <span className="flex min-w-0 items-center gap-1.5">
                                                    <span className="text-fg truncate font-mono">
                                                        {record.id}
                                                    </span>
                                                    <CopyButton
                                                        value={record.id}
                                                        className="h-6 w-6 border-0 bg-transparent"
                                                    />
                                                </span>
                                                <span className="flex shrink-0 items-center gap-1">
                                                    <span className="text-fg-subtle mr-2 hidden text-[11px] font-normal xl:inline">
                                                        {formatDateTime(
                                                            record.created_at,
                                                        )}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setEditor({
                                                                record,
                                                            })
                                                        }
                                                        title="Modifier"
                                                        className="text-fg-subtle hover:bg-surface-2 hover:text-fg flex h-7 w-7 items-center justify-center rounded-md"
                                                    >
                                                        <PencilIcon size={13} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setToDelete(record)
                                                        }
                                                        title="Supprimer"
                                                        className="text-fg-subtle hover:bg-danger-soft hover:text-danger flex h-7 w-7 items-center justify-center rounded-md"
                                                    >
                                                        <TrashIcon size={13} />
                                                    </button>
                                                </span>
                                            </div>
                                            <div className="max-h-[400px] overflow-y-auto">
                                                {Object.entries(
                                                    record.data,
                                                ).map(([key, value]) => (
                                                    <FieldRow
                                                        key={key}
                                                        name={key}
                                                        value={value}
                                                    />
                                                ))}
                                            </div>
                                        </>
                                    ) : (
                                        <div className="text-fg-subtle flex h-full items-center justify-center px-6 py-16 text-[13px]">
                                            Sélectionnez un document.
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {collection && editor && (
                <DocumentSheet
                    key={editor.record?.id ?? 'new'}
                    onClose={() => setEditor(null)}
                    database={database}
                    collection={collection}
                    record={editor.record}
                    onSaved={browse.reload}
                />
            )}

            <ConfirmDialog
                open={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={destroy}
                title="Supprimer ce document ?"
                description={`Le document ${toDelete?.id ?? ''} sera supprimé définitivement de « ${collection?.name ?? ''} ».`}
                confirmLabel="Supprimer"
            />
        </>
    );
}
