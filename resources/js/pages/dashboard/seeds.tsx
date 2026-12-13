import { PatternBackdrop } from '@/components/backdrop';
import { PageHeader } from '@/components/console/page-header';
import {
    AlertIcon,
    DownloadIcon,
    PlayIcon,
    PlusIcon,
    RefreshIcon,
    SeedIcon,
    TrashIcon,
    UsersIcon,
    FileIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { TextField } from '@/components/ui/text-field';
import { ConsoleLayout } from '@/layouts/console-layout';
import { formatRelative } from '@/lib/format';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { useMemo, useState, type KeyboardEvent } from 'react';

type Seed = {
    id: number;
    name: string;
    content: string;
    last_run_at: string | null;
    last_result: Record<string, number | boolean> | null;
    users_count: number;
    documents_count: number;
};

type Draft = { id: number | null; name: string; content: string };

type Pending = { kind: 'reset' | 'rerun' | 'delete'; seed: Seed } | null;

function jsonError(text: string): string | null {
    try {
        JSON.parse(text);

        return null;
    } catch (error) {
        return `JSON invalide : ${(error as Error).message}`;
    }
}

function summary(seed: Seed): string {
    const result = seed.last_result;
    if (!result) return 'Jamais exécuté';
    if (result.reset) return `Vidé ${formatRelative(seed.last_run_at)}`;

    return `Exécuté ${formatRelative(seed.last_run_at)}`;
}

export default function Seeds({
    seeds,
    realUsers,
    databaseEnabled,
    roles,
    template,
}: {
    seeds: Seed[];
    realUsers: number;
    databaseEnabled: boolean;
    roles: string[];
    template: string;
}) {
    const { errors } = usePage().props as { errors: Record<string, string> };
    const [draft, setDraft] = useState<Draft>(() =>
        seeds[0]
            ? {
                  id: seeds[0].id,
                  name: seeds[0].name,
                  content: seeds[0].content,
              }
            : { id: null, name: 'demo', content: template },
    );
    const [busy, setBusy] = useState(false);
    const [pending, setPending] = useState<Pending>(null);
    const current = seeds.find((seed) => seed.id === draft.id) ?? null;
    const dirty =
        !current ||
        current.name !== draft.name ||
        current.content !== draft.content;
    const localError = useMemo(() => jsonError(draft.content), [draft.content]);
    const serverErrors = (errors.content ?? '').split('\n').filter(Boolean);
    const lines = draft.content.split('\n').length;

    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    };

    const save = (then?: (id: number) => void) =>
        router.post(
            '/dashboard/seeds',
            { id: draft.id, name: draft.name, content: draft.content },
            {
                ...options,
                onSuccess: (page) => {
                    const saved = (page.props.seeds as Seed[]).find(
                        (seed) => seed.name === draft.name,
                    );
                    if (saved) {
                        setDraft({
                            id: saved.id,
                            name: saved.name,
                            content: saved.content,
                        });
                        then?.(saved.id);
                    }
                },
            },
        );

    const run = (id: number, reset = false) =>
        router.post(`/dashboard/seeds/${id}/run`, { reset }, options);

    const runDraft = () => {
        if (localError) return;
        if (dirty) save((id) => run(id));
        else if (draft.id) run(draft.id);
    };

    const confirm = () => {
        if (!pending) return;
        const url = `/dashboard/seeds/${pending.seed.id}`;
        const done = { ...options, onSuccess: () => setPending(null) };

        if (pending.kind === 'reset') router.post(`${url}/reset`, {}, done);
        else if (pending.kind === 'rerun')
            router.post(`${url}/run`, { reset: true }, done);
        else
            router.delete(url, {
                ...done,
                onSuccess: () => {
                    setPending(null);
                    setDraft({ id: null, name: 'demo', content: template });
                },
            });
    };

    const importProject = async () => {
        try {
            const response = await fetch('/dashboard/seeds/export', {
                headers: { Accept: 'application/json' },
            });
            const json = await response.json();
            setDraft((d) => ({
                ...d,
                content: JSON.stringify(json, null, 4),
            }));
            toast.success(
                'Projet importé dans l’éditeur. Ajoutez des mots de passe si besoin, puis enregistrez.',
            );
        } catch {
            toast.error('Impossible d’exporter le projet.');
        }
    };

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's') {
            event.preventDefault();
            if (!localError) save();
            return;
        }
        if (event.key !== 'Tab') return;
        event.preventDefault();
        const target = event.currentTarget;
        const { selectionStart: start, selectionEnd: end } = target;
        setDraft((d) => ({
            ...d,
            content: `${d.content.slice(0, start)}    ${d.content.slice(end)}`,
        }));
        requestAnimationFrame(() => {
            target.selectionStart = target.selectionEnd = start + 4;
        });
    };

    return (
        <ConsoleLayout breadcrumb="Seeders">
            <Head title="Seeders" />

            <PageHeader
                icon={<SeedIcon size={18} />}
                title="Seeders"
                description="Des utilisateurs, leurs rôles et leurs documents, décrits en JSON et créés en un clic."
                actions={
                    <>
                        <a
                            href="/dashboard/seeds/export?download=1"
                            className="border-line-strong bg-surface-2 text-fg hover:bg-surface-3 flex h-8 items-center gap-1.5 rounded-md border px-3 text-[13px]"
                        >
                            <DownloadIcon size={14} /> Exporter le projet
                        </a>
                        <Button
                            size="sm"
                            onClick={() =>
                                setDraft({
                                    id: null,
                                    name: `seed-${seeds.length + 1}`,
                                    content: template,
                                })
                            }
                        >
                            <PlusIcon size={14} /> Nouveau seed
                        </Button>
                    </>
                }
            />

            {!databaseEnabled && (
                <div className="border-warning/30 bg-warning-soft text-fg-muted mt-6 flex items-start gap-3 rounded-xl border p-4 text-[13px]">
                    <AlertIcon className="text-warning mt-0.5 shrink-0" />
                    <p>
                        Database est désactivé : les seeds peuvent créer des
                        utilisateurs, mais pas de documents.{' '}
                        <Link href="/dashboard" className="text-brand-ink">
                            Activer Database
                        </Link>
                    </p>
                </div>
            )}

            <div className="mt-8 grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
                {/* Seeds */}
                <aside className="flex flex-col gap-3">
                    {seeds.length === 0 && (
                        <div className="border-line bg-surface relative overflow-hidden rounded-2xl border p-5">
                            <PatternBackdrop pattern="dots" fade="top" />
                            <p className="text-fg relative text-sm font-semibold">
                                Aucun seed
                            </p>
                            <p className="text-fg-muted relative mt-1 text-[13px]">
                                Le modèle à droite crée deux utilisateurs
                                (admin, éditeur) et leurs articles. Enregistrez
                                puis exécutez.
                            </p>
                        </div>
                    )}
                    {seeds.map((seed) => (
                        <button
                            key={seed.id}
                            type="button"
                            onClick={() =>
                                setDraft({
                                    id: seed.id,
                                    name: seed.name,
                                    content: seed.content,
                                })
                            }
                            className={cn(
                                'bg-surface rounded-2xl border p-4 text-left transition-colors',
                                draft.id === seed.id
                                    ? 'border-brand ring-brand/10 ring-3'
                                    : 'border-line hover:border-line-strong',
                            )}
                        >
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-fg truncate font-mono text-[13px] font-semibold">
                                    {seed.name}
                                </p>
                                {seed.users_count + seed.documents_count > 0 ? (
                                    <Badge tone="success" dot>
                                        Appliqué
                                    </Badge>
                                ) : (
                                    <Badge>Prêt</Badge>
                                )}
                            </div>
                            <p className="text-fg-subtle mt-1 text-xs">
                                {summary(seed)}
                            </p>
                            <div className="text-fg-muted mt-3 flex gap-4 text-xs">
                                <span className="flex items-center gap-1.5">
                                    <UsersIcon size={12} /> {seed.users_count}
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <FileIcon size={12} />{' '}
                                    {seed.documents_count}
                                </span>
                            </div>
                        </button>
                    ))}

                    <div className="border-line bg-surface rounded-2xl border p-4 text-xs">
                        <p className="text-fg font-semibold">
                            Sans risque pour vos données
                        </p>
                        <ul className="text-fg-muted mt-2 flex flex-col gap-1.5 leading-relaxed">
                            <li>
                                Relancer un seed ne crée pas de doublons : ses
                                documents sont remplacés.
                            </li>
                            <li>
                                Un compte réel de même e-mail n’est jamais
                                modifié.
                            </li>
                            <li>
                                « Vider » ne supprime que ce que le seed a créé.
                                {realUsers > 0 &&
                                    ` Vos ${realUsers} utilisateur(s) réel(s) ne sont pas touchés.`}
                            </li>
                        </ul>
                    </div>
                </aside>

                {/* Editor */}
                <section className="border-line bg-surface overflow-hidden rounded-2xl border">
                    <div className="border-line flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-end">
                        <div className="flex-1">
                            <TextField
                                label="Nom du seed"
                                value={draft.name}
                                onChange={(e) =>
                                    setDraft((d) => ({
                                        ...d,
                                        name: e.target.value,
                                    }))
                                }
                                error={errors.name}
                            />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => save()}
                                disabled={busy || !!localError || !dirty}
                            >
                                Enregistrer
                            </Button>
                            <Button
                                size="sm"
                                onClick={runDraft}
                                disabled={busy || !!localError}
                            >
                                <PlayIcon size={12} />
                                {dirty ? 'Enregistrer et exécuter' : 'Exécuter'}
                            </Button>
                        </div>
                    </div>

                    <div className="border-line flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
                        <span className="text-fg-subtle mr-1 text-xs">
                            Partir de
                        </span>
                        <button
                            type="button"
                            onClick={() =>
                                setDraft((d) => ({ ...d, content: template }))
                            }
                            className="border-line text-fg-muted hover:border-line-strong hover:text-fg rounded-md border px-2 py-1 text-xs"
                        >
                            Modèle
                        </button>
                        <button
                            type="button"
                            onClick={importProject}
                            className="border-line text-fg-muted hover:border-line-strong hover:text-fg rounded-md border px-2 py-1 text-xs"
                        >
                            Données actuelles du projet
                        </button>
                        {current && (
                            <div className="ml-auto flex gap-1.5">
                                <Button
                                    size="xs"
                                    variant="ghost"
                                    onClick={() =>
                                        setPending({
                                            kind: 'rerun',
                                            seed: current,
                                        })
                                    }
                                    disabled={busy}
                                >
                                    <RefreshIcon size={12} /> Vider puis
                                    exécuter
                                </Button>
                                <Button
                                    size="xs"
                                    variant="ghost"
                                    onClick={() =>
                                        setPending({
                                            kind: 'reset',
                                            seed: current,
                                        })
                                    }
                                    disabled={
                                        busy ||
                                        current.users_count +
                                            current.documents_count ===
                                            0
                                    }
                                >
                                    Vider
                                </Button>
                                <Button
                                    size="xs"
                                    variant="ghost"
                                    onClick={() =>
                                        setPending({
                                            kind: 'delete',
                                            seed: current,
                                        })
                                    }
                                    disabled={busy}
                                    title="Supprimer le seed"
                                >
                                    <TrashIcon size={12} />
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className="bg-surface-2/50 flex max-h-[560px] overflow-auto font-mono text-[12.5px] leading-[1.6]">
                        <div
                            aria-hidden
                            className="text-fg-subtle border-line border-r px-3 py-3 text-right select-none"
                        >
                            {Array.from({ length: lines }, (_, index) => (
                                <div key={index}>{index + 1}</div>
                            ))}
                        </div>
                        <textarea
                            value={draft.content}
                            onChange={(e) =>
                                setDraft((d) => ({
                                    ...d,
                                    content: e.target.value,
                                }))
                            }
                            onKeyDown={onKeyDown}
                            spellCheck={false}
                            aria-label="Contenu du seed (JSON)"
                            rows={Math.max(lines, 14)}
                            className="text-fg min-w-0 flex-1 resize-none bg-transparent px-3 py-3 whitespace-pre outline-none"
                        />
                    </div>

                    {(localError || serverErrors.length > 0) && (
                        <ul className="border-line bg-danger-soft text-danger flex flex-col gap-1 border-t px-4 py-3 font-mono text-xs">
                            {(localError ? [localError] : serverErrors).map(
                                (error) => (
                                    <li key={error}>{error}</li>
                                ),
                            )}
                        </ul>
                    )}

                    <div className="border-line text-fg-muted grid gap-5 border-t px-4 py-4 text-xs md:grid-cols-3">
                        <div>
                            <p className="text-fg mb-1.5 font-semibold">
                                users
                            </p>
                            <p className="leading-relaxed">
                                <code className="text-fg">email</code> requis ;{' '}
                                <code className="text-fg">ref</code>,{' '}
                                <code className="text-fg">password</code>,{' '}
                                <code className="text-fg">name</code>,{' '}
                                <code className="text-fg">roles</code>,{' '}
                                <code className="text-fg">verified</code> (true
                                par défaut),{' '}
                                <code className="text-fg">disabled</code>.
                            </p>
                        </div>
                        <div>
                            <p className="text-fg mb-1.5 font-semibold">
                                collections
                            </p>
                            <p className="leading-relaxed">
                                <code className="text-fg">
                                    {'{ "owner": "@ref", "data": {…} }'}
                                </code>{' '}
                                ou directement les données. Toute valeur{' '}
                                <code className="text-fg">"@ref"</code> devient
                                l’uuid de l’utilisateur.
                            </p>
                        </div>
                        <div>
                            <p className="text-fg mb-1.5 font-semibold">
                                roles
                            </p>
                            <p className="leading-relaxed">
                                Ajoutés au projet s’ils n’existent pas. Rôles
                                actuels :{' '}
                                {roles.map((role) => (
                                    <code key={role} className="text-fg mr-1">
                                        {role}
                                    </code>
                                ))}
                            </p>
                        </div>
                    </div>
                </section>
            </div>

            <ConfirmDialog
                open={pending !== null}
                onClose={() => setPending(null)}
                onConfirm={confirm}
                processing={busy}
                title={
                    pending?.kind === 'delete'
                        ? 'Supprimer ce seed ?'
                        : pending?.kind === 'rerun'
                          ? 'Vider puis exécuter ?'
                          : 'Vider ce seed ?'
                }
                description={
                    pending?.kind === 'delete'
                        ? 'Le seed est supprimé, mais les utilisateurs et documents qu’il a créés restent dans le projet.'
                        : `${pending?.seed.users_count ?? 0} utilisateur(s) et ${pending?.seed.documents_count ?? 0} document(s) créés par « ${pending?.seed.name ?? ''} » seront supprimés${pending?.kind === 'rerun' ? ', puis recréés à partir du JSON' : ''}. Les autres données du projet ne sont pas touchées.`
                }
                confirmLabel={
                    pending?.kind === 'delete'
                        ? 'Supprimer'
                        : pending?.kind === 'rerun'
                          ? 'Vider et exécuter'
                          : 'Vider'
                }
            />
        </ConsoleLayout>
    );
}
