import { PatternBackdrop } from '@/components/backdrop';
import { PageHeader } from '@/components/console/page-header';
import { ServiceDisabled } from '@/components/console/service-disabled';
import {
    AlertIcon,
    CheckCircleIcon,
    CodeIcon,
    KeyIcon,
    LockIcon,
    PlayIcon,
    PlusIcon,
    TrashIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CopyField } from '@/components/ui/copy-button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Segmented } from '@/components/ui/segmented';
import { TextField, inputClasses } from '@/components/ui/text-field';
import { ConsoleLayout } from '@/layouts/console-layout';
import { formatDateTime, formatRelative } from '@/lib/format';
import { SERVICES } from '@/lib/services';
import { cn } from '@/lib/utils';
import { Head, router, usePage } from '@inertiajs/react';
import { useState, type FormEvent, type KeyboardEvent } from 'react';

type Access = 'key' | 'user' | 'public';

type Run = {
    id: number;
    version: number;
    method: string;
    status: number;
    duration_ms: number;
    caller: string | null;
    error: string | null;
    logs: string | null;
    created_at: string;
};

type Fn = {
    id: number;
    name: string;
    code: string;
    access: Access;
    trigger: string | null;
    trigger_filter: string | null;
    timeout: number | null;
    version: number;
    deployed_at: string | null;
    next_run_at: string | null;
    runs: Run[];
};

type TestResult = {
    function: number;
    status: number;
    headers: Record<string, string>;
    body: string;
    logs: string;
    error: string | null;
    duration_ms: number;
};

type Draft = {
    id: number | null;
    name: string;
    code: string;
    access: Access;
    trigger: string; // '' : appel HTTP
    trigger_filter: string;
    timeout: string;
};

const ACCESS: Array<{ value: Access; label: string; hint: string }> = [
    {
        value: 'key',
        label: 'Clé projet',
        hint: 'Appelée depuis votre app (avec la session si connecté) ou un serveur.',
    },
    {
        value: 'user',
        label: 'Utilisateur connecté',
        hint: 'Refusée sans session : ctx.user est toujours rempli.',
    },
    {
        value: 'public',
        label: 'Publique (webhook)',
        hint: 'Aussi appelable sans clé par une URL dédiée : Stripe, GitHub…',
    },
];

function statusTone(status: number): 'success' | 'warning' | 'danger' {
    if (status >= 500) return 'danger';
    if (status >= 400) return 'warning';

    return 'success';
}

function pretty(body: string): string {
    try {
        return JSON.stringify(JSON.parse(body), null, 2);
    } catch {
        return body;
    }
}

function callerLabel(caller: string | null): string {
    if (!caller) return '—';
    if (caller.startsWith('user:'))
        return `utilisateur ${caller.slice(5, 13)}…`;
    if (caller === 'trigger:schedule') return 'planification';
    if (caller.startsWith('trigger:')) return 'événement';

    return (
        {
            key: 'clé projet',
            server: 'serveur',
            public: 'webhook',
            console: 'console',
        }[caller] ?? caller
    );
}

function CodeEditor({
    value,
    onChange,
    onSave,
    label,
    minRows = 16,
}: {
    value: string;
    onChange: (value: string) => void;
    onSave?: () => void;
    label: string;
    minRows?: number;
}) {
    const lines = value.split('\n').length;

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's') {
            event.preventDefault();
            onSave?.();
            return;
        }
        if (event.key !== 'Tab') return;
        event.preventDefault();
        const target = event.currentTarget;
        const { selectionStart: start, selectionEnd: end } = target;
        onChange(`${value.slice(0, start)}    ${value.slice(end)}`);
        requestAnimationFrame(() => {
            target.selectionStart = target.selectionEnd = start + 4;
        });
    };

    return (
        <div className="bg-surface-2/50 flex max-h-[520px] overflow-auto font-mono text-[12.5px] leading-[1.6]">
            <div
                aria-hidden
                className="text-fg-subtle border-line border-r px-3 py-3 text-right select-none"
            >
                {Array.from({ length: Math.max(lines, minRows) }, (_, i) => (
                    <div key={i}>{i + 1}</div>
                ))}
            </div>
            <textarea
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={onKeyDown}
                spellCheck={false}
                aria-label={label}
                rows={Math.max(lines, minRows)}
                className="text-fg min-w-0 flex-1 resize-none bg-transparent px-3 py-3 whitespace-pre outline-none"
            />
        </div>
    );
}

function RuntimeNotice({
    runtime,
    operator,
}: {
    runtime: { name: string; version: string } | null;
    operator: boolean;
}) {
    // Developers using Cloudbase never install anything: they only hear
    // about the runtime when functions are unavailable.
    if (!operator) {
        return runtime ? null : (
            <div className="border-warning/30 bg-warning-soft text-fg-muted mt-6 flex items-start gap-3 rounded-xl border p-4 text-[13px]">
                <AlertIcon className="text-warning mt-0.5 shrink-0" />
                <p>
                    Les fonctions ne sont pas disponibles sur cette instance
                    pour le moment. Vous pouvez les écrire et gérer vos secrets
                    ; elles s’exécuteront dès que l’hébergeur les aura activées.
                </p>
            </div>
        );
    }

    const tone = !runtime
        ? 'border-danger/30 bg-danger-soft'
        : runtime.name === 'deno'
          ? 'border-success/30 bg-success-soft'
          : 'border-line bg-surface-2/60';

    return (
        <div
            className={cn(
                'mt-6 flex items-start gap-3 rounded-xl border p-4 text-[13px]',
                tone,
            )}
        >
            {runtime?.name === 'deno' ? (
                <CheckCircleIcon className="text-success mt-0.5 shrink-0" />
            ) : (
                <AlertIcon
                    className={cn(
                        'mt-0.5 shrink-0',
                        runtime ? 'text-fg-subtle' : 'text-danger',
                    )}
                />
            )}
            <div className="text-fg-muted">
                <p className="text-fg font-medium">
                    Pour l’hébergeur de Cloudbase
                    <span className="text-fg-subtle font-normal">
                        {' '}
                        · les développeurs n’ont rien à installer
                    </span>
                </p>
                <p className="mt-1">
                    {!runtime &&
                        'Aucun moteur d’exécution sur ce serveur : installez Deno (curl -fsSL https://deno.land/install.sh | sh), ou Node 22.6+ en développement.'}
                    {runtime?.name === 'deno' &&
                        `Deno ${runtime.version} : chaque appel tourne isolé, sans accès aux fichiers, aux processus ni au réseau interne.`}
                    {runtime?.name === 'node' &&
                        `Node ${runtime.version} : parfait en local (fichiers et processus bloqués). Avant la mise en ligne, installez Deno sur le serveur : il bloque aussi le réseau interne. Il sera utilisé automatiquement.`}
                </p>
            </div>
        </div>
    );
}

export default function Functions({
    enabled,
    runtime,
    operator,
    functions,
    secrets,
    hookBase,
    apiBase,
    template,
    triggerTemplate,
    scheduleTemplate,
    events,
    timezone,
}: {
    enabled: boolean;
    runtime: { name: string; binary: string; version: string } | null;
    operator: boolean;
    functions: Fn[];
    secrets: Array<{ name: string; updated_at: string }>;
    hookBase: string;
    apiBase: string;
    template: string;
    triggerTemplate: string;
    scheduleTemplate: string;
    events: Record<string, string>;
    timezone: string;
}) {
    const page = usePage();
    const { errors, flash } = page.props as unknown as {
        errors: Record<string, string>;
        flash: { function_test?: TestResult | null };
    };
    // /dashboard/functions?tab=secrets opens the secrets directly (sidebar link).
    const [tab, setTab] = useState<'functions' | 'secrets'>(
        page.url.includes('tab=secrets') ? 'secrets' : 'functions',
    );
    const blank = (name: string): Draft => ({
        id: null,
        name,
        code: template,
        access: 'key',
        trigger: '',
        trigger_filter: '',
        timeout: '',
    });
    const [draft, setDraft] = useState<Draft>(() =>
        functions[0] ? fromFn(functions[0]) : blank('bonjour'),
    );
    const [busy, setBusy] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [test, setTest] = useState({
        method: 'POST',
        path: '',
        body: '{\n    "name": "Ada"\n}',
        event: '',
        as_user: '',
    });
    const current = functions.find((fn) => fn.id === draft.id) ?? null;
    const dirty =
        !current ||
        current.code !== draft.code ||
        current.name !== draft.name ||
        current.access !== draft.access ||
        (current.trigger ?? '') !== draft.trigger ||
        (current.trigger_filter ?? '') !== draft.trigger_filter ||
        String(current.timeout ?? '') !== draft.timeout;
    const result =
        flash.function_test && flash.function_test.function === draft.id
            ? flash.function_test
            : null;

    function fromFn(fn: Fn): Draft {
        return {
            id: fn.id,
            name: fn.name,
            code: fn.code,
            access: fn.access,
            trigger: fn.trigger ?? '',
            trigger_filter: fn.trigger_filter ?? '',
            timeout: fn.timeout ? String(fn.timeout) : '',
        };
    }

    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    };

    const deploy = () =>
        router.post(
            '/dashboard/functions',
            {
                id: draft.id,
                name: draft.name,
                code: draft.code,
                access: draft.access,
                trigger: draft.trigger || null,
                trigger_filter: draft.trigger_filter || null,
                timeout: draft.timeout ? Number(draft.timeout) : null,
            },
            {
                ...options,
                onSuccess: (page) => {
                    const saved = (page.props.functions as Fn[]).find(
                        (fn) => fn.name === draft.name,
                    );
                    if (saved) setDraft(fromFn(saved));
                },
            },
        );

    const run = () => {
        if (!draft.id) return;
        router.post(
            `/dashboard/functions/${draft.id}/test`,
            { ...test, body: triggered ? test.event : test.body },
            options,
        );
    };

    const triggered = draft.trigger !== '';
    const onDocuments = draft.trigger.startsWith('db.');
    const scheduled = draft.trigger === 'schedule';
    const starters = [template, triggerTemplate, scheduleTemplate];

    // The starting code follows the kind of function until it is edited.
    const setTrigger = (trigger: string) =>
        setDraft((d) => ({
            ...d,
            trigger,
            trigger_filter:
                trigger === 'schedule'
                    ? d.trigger === 'schedule'
                        ? d.trigger_filter
                        : '0 8 * * *'
                    : trigger.startsWith('db.') && d.trigger.startsWith('db.')
                      ? d.trigger_filter
                      : '',
            code: starters.includes(d.code)
                ? trigger === 'schedule'
                    ? scheduleTemplate
                    : trigger
                      ? triggerTemplate
                      : template
                : d.code,
        }));

    const url =
        draft.access === 'public'
            ? `${hookBase}/${draft.name}`
            : `${apiBase}/${draft.name}`;

    return (
        <ConsoleLayout breadcrumb="Fonctions">
            <Head title="Fonctions" />

            <PageHeader
                icon={<CodeIcon size={18} />}
                title="Fonctions"
                description="Votre code TypeScript exécuté côté serveur, pour tout ce qui ne doit pas vivre dans l’app : paiements, webhooks, appels à des API avec vos clés."
                actions={
                    tab === 'secrets' ? (
                        <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setTab('functions')}
                        >
                            <CodeIcon size={14} /> Fonctions
                        </Button>
                    ) : (
                        <>
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setTab('secrets')}
                            >
                                <LockIcon size={14} /> Secrets ({secrets.length}
                                )
                            </Button>
                            <Button
                                size="sm"
                                onClick={() =>
                                    setDraft(
                                        blank(
                                            `fonction-${functions.length + 1}`,
                                        ),
                                    )
                                }
                            >
                                <PlusIcon size={14} /> Nouvelle fonction
                            </Button>
                        </>
                    )
                }
            />

            {!enabled && (
                <div className="mt-8">
                    <ServiceDisabled service={SERVICES.functions} />
                </div>
            )}

            <RuntimeNotice runtime={runtime} operator={operator} />

            <div className="mt-8">
                <Segmented
                    value={tab}
                    onChange={setTab}
                    options={[
                        {
                            value: 'functions',
                            label: `Fonctions · ${functions.length}`,
                        },
                        {
                            value: 'secrets',
                            label: `Secrets · ${secrets.length}`,
                        },
                    ]}
                />
            </div>

            {tab === 'secrets' ? (
                <SecretsPanel secrets={secrets} errors={errors} />
            ) : (
                <div className="mt-6 grid items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
                    <aside className="flex flex-col gap-2">
                        {functions.length === 0 && (
                            <div className="border-line bg-surface relative overflow-hidden rounded-2xl border p-4">
                                <PatternBackdrop pattern="dots" fade="top" />
                                <p className="text-fg relative text-sm font-semibold">
                                    Aucune fonction
                                </p>
                                <p className="text-fg-muted relative mt-1 text-[13px]">
                                    Le modèle à droite répond « Bonjour » avec
                                    l’utilisateur connecté. Déployez-le, puis
                                    testez-le.
                                </p>
                            </div>
                        )}
                        {functions.map((fn) => {
                            const last = fn.runs[0];

                            return (
                                <button
                                    key={fn.id}
                                    type="button"
                                    onClick={() => setDraft(fromFn(fn))}
                                    className={cn(
                                        'bg-surface rounded-xl border px-3.5 py-3 text-left transition-colors',
                                        draft.id === fn.id
                                            ? 'border-brand ring-brand/10 ring-3'
                                            : 'border-line hover:border-line-strong',
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-fg truncate font-mono text-[13px] font-semibold">
                                            {fn.name}
                                        </span>
                                        {fn.trigger ? (
                                            <Badge tone="brand">
                                                {fn.trigger === 'schedule'
                                                    ? `cron ${fn.trigger_filter}`
                                                    : fn.trigger}
                                            </Badge>
                                        ) : (
                                            fn.access !== 'key' && (
                                                <Badge>
                                                    {fn.access === 'public'
                                                        ? 'webhook'
                                                        : 'connecté'}
                                                </Badge>
                                            )
                                        )}
                                    </div>
                                    <p className="text-fg-subtle mt-1 text-xs">
                                        v{fn.version} ·{' '}
                                        {last
                                            ? `${last.status} ${formatRelative(last.created_at)}`
                                            : 'jamais appelée'}
                                    </p>
                                </button>
                            );
                        })}
                    </aside>

                    <div className="flex min-w-0 flex-col gap-6">
                        <section className="border-line bg-surface overflow-hidden rounded-2xl border">
                            <div className="border-line grid gap-3 border-b p-4 sm:grid-cols-[1fr_190px_170px_100px] sm:items-end">
                                <TextField
                                    label="Nom"
                                    value={draft.name}
                                    onChange={(e) =>
                                        setDraft((d) => ({
                                            ...d,
                                            name: e.target.value,
                                        }))
                                    }
                                    error={errors.name}
                                    className="font-mono"
                                />
                                <label className="flex flex-col gap-1.5">
                                    <span className="text-fg-muted text-[13px] font-medium">
                                        Déclenchement
                                    </span>
                                    <select
                                        value={draft.trigger}
                                        onChange={(e) =>
                                            setTrigger(e.target.value)
                                        }
                                        className={inputClasses}
                                    >
                                        <option value="">Appel HTTP</option>
                                        <option value="schedule">
                                            Planifiée (cron)
                                        </option>
                                        <optgroup label="Événement">
                                            {Object.entries(events)
                                                .filter(
                                                    ([value]) =>
                                                        value !== 'schedule',
                                                )
                                                .map(([value, label]) => (
                                                    <option
                                                        key={value}
                                                        value={value}
                                                    >
                                                        {label}
                                                    </option>
                                                ))}
                                        </optgroup>
                                    </select>
                                </label>
                                {!triggered ? (
                                    <label className="flex flex-col gap-1.5">
                                        <span className="text-fg-muted text-[13px] font-medium">
                                            Accès
                                        </span>
                                        <select
                                            value={draft.access}
                                            onChange={(e) =>
                                                setDraft((d) => ({
                                                    ...d,
                                                    access: e.target
                                                        .value as Access,
                                                }))
                                            }
                                            className={inputClasses}
                                        >
                                            {ACCESS.map((a) => (
                                                <option
                                                    key={a.value}
                                                    value={a.value}
                                                >
                                                    {a.label}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                ) : scheduled ? (
                                    <TextField
                                        label={`Cron · ${timezone.replaceAll('_', ' ')}`}
                                        placeholder="0 8 * * *"
                                        value={draft.trigger_filter}
                                        error={errors.trigger_filter}
                                        onChange={(e) =>
                                            setDraft((d) => ({
                                                ...d,
                                                trigger_filter: e.target.value,
                                            }))
                                        }
                                        className="font-mono"
                                    />
                                ) : onDocuments ? (
                                    <TextField
                                        label="Collection"
                                        placeholder="toutes"
                                        value={draft.trigger_filter}
                                        error={errors.trigger_filter}
                                        onChange={(e) =>
                                            setDraft((d) => ({
                                                ...d,
                                                trigger_filter: e.target.value,
                                            }))
                                        }
                                        className="font-mono"
                                    />
                                ) : (
                                    <div className="hidden sm:block" />
                                )}
                                <TextField
                                    label="Délai (s)"
                                    type="number"
                                    min={1}
                                    max={60}
                                    placeholder="10"
                                    value={draft.timeout}
                                    onChange={(e) =>
                                        setDraft((d) => ({
                                            ...d,
                                            timeout: e.target.value,
                                        }))
                                    }
                                />
                            </div>
                            <div className="border-line flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center">
                                <p className="text-fg-subtle text-xs">
                                    {scheduled
                                        ? `Minute, heure, jour, mois, jour de semaine, à l’heure du projet (${timezone}, modifiable dans Paramètres du projet). Ex. « 0 8 * * * » chaque jour à 8 h, « */15 * * * * » toutes les 15 min, « 0 9 * * 1 » le lundi à 9 h, ou @hourly / @daily. ctx.admin écrit dans le projet.`
                                        : triggered
                                          ? `Lancée en arrière-plan à chaque « ${(events[draft.trigger] ?? draft.trigger).toLowerCase()} »${onDocuments ? (draft.trigger_filter ? ` dans ${draft.trigger_filter}` : ', toutes collections') : ''}. ctx.event décrit ce qui s’est passé, ctx.admin écrit dans le projet.`
                                          : `${ACCESS.find((a) => a.value === draft.access)?.hint} ctx.admin donne un accès complet aux données.`}
                                </p>
                                <div className="flex shrink-0 gap-2 sm:ml-auto">
                                    {current && (
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() =>
                                                setConfirmDelete(true)
                                            }
                                            title="Supprimer"
                                        >
                                            <TrashIcon size={13} />
                                        </Button>
                                    )}
                                    <Button
                                        size="sm"
                                        onClick={deploy}
                                        disabled={busy || !dirty}
                                    >
                                        {busy
                                            ? 'Déploiement…'
                                            : current
                                              ? 'Déployer'
                                              : 'Créer et déployer'}
                                    </Button>
                                </div>
                            </div>
                            <CodeEditor
                                value={draft.code}
                                onChange={(code) =>
                                    setDraft((d) => ({ ...d, code }))
                                }
                                onSave={deploy}
                                label="Code de la fonction (TypeScript)"
                            />
                            {errors.code && (
                                <p className="border-line bg-danger-soft text-danger border-t px-4 py-2 text-xs">
                                    {errors.code}
                                </p>
                            )}
                            <div className="border-line border-t p-4">
                                {scheduled ? (
                                    <p className="text-fg-subtle text-xs">
                                        Pas d’URL : lancée par le planificateur
                                        {current?.next_run_at &&
                                        current.trigger_filter ===
                                            draft.trigger_filter ? (
                                            <>
                                                {' '}
                                                · prochain passage le{' '}
                                                <span className="text-fg font-medium">
                                                    {formatDateTime(
                                                        current.next_run_at,
                                                    )}
                                                </span>
                                            </>
                                        ) : null}
                                        . Côté serveur :{' '}
                                        <code className="font-mono">
                                            php artisan schedule:work
                                        </code>{' '}
                                        (ou une ligne cron) et un worker de file
                                        d’attente.
                                    </p>
                                ) : triggered ? (
                                    <p className="text-fg-subtle text-xs">
                                        Pas d’URL : seul l’événement{' '}
                                        <code className="text-fg font-mono">
                                            {draft.trigger}
                                        </code>{' '}
                                        la lance, via la file d’attente (un
                                        worker doit tourner :{' '}
                                        <code className="font-mono">
                                            php artisan queue:work
                                        </code>
                                        ).
                                    </p>
                                ) : (
                                    <>
                                        <p className="text-fg-subtle mb-1.5 text-xs">
                                            {draft.access === 'public'
                                                ? 'URL du webhook (sans clé)'
                                                : 'URL (X-Project-Key requis)'}
                                        </p>
                                        <CopyField value={url} />
                                    </>
                                )}
                                {current && current.deployed_at && (
                                    <p className="text-fg-subtle mt-2 text-xs">
                                        Version {current.version} déployée le{' '}
                                        {formatDateTime(current.deployed_at)}
                                        {dirty &&
                                            ' · modifications non déployées'}
                                    </p>
                                )}
                            </div>
                        </section>

                        {current && (
                            <section className="border-line bg-surface overflow-hidden rounded-2xl border">
                                <div className="border-line flex flex-wrap items-end gap-3 border-b p-4">
                                    {triggered ? (
                                        <p className="text-fg-subtle min-w-40 flex-1 text-xs">
                                            Envoie un événement{' '}
                                            <code className="text-fg font-mono">
                                                {draft.trigger}
                                            </code>{' '}
                                            : celui écrit ci-dessous, ou un
                                            exemple s’il est vide. Les écritures
                                            via ctx.admin sont réelles.
                                        </p>
                                    ) : (
                                        <>
                                            <label className="flex flex-col gap-1.5">
                                                <span className="text-fg-muted text-[13px] font-medium">
                                                    Méthode
                                                </span>
                                                <select
                                                    value={test.method}
                                                    onChange={(e) =>
                                                        setTest((t) => ({
                                                            ...t,
                                                            method: e.target
                                                                .value,
                                                        }))
                                                    }
                                                    className={cn(
                                                        inputClasses,
                                                        'w-28',
                                                    )}
                                                >
                                                    {[
                                                        'GET',
                                                        'POST',
                                                        'PUT',
                                                        'PATCH',
                                                        'DELETE',
                                                    ].map((m) => (
                                                        <option key={m}>
                                                            {m}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                            <div className="min-w-40 flex-1">
                                                <TextField
                                                    label="En tant que (e-mail, facultatif)"
                                                    placeholder="visiteur"
                                                    value={test.as_user}
                                                    error={errors.as_user}
                                                    onChange={(e) =>
                                                        setTest((t) => ({
                                                            ...t,
                                                            as_user:
                                                                e.target.value,
                                                        }))
                                                    }
                                                />
                                            </div>
                                        </>
                                    )}
                                    <Button
                                        onClick={run}
                                        disabled={busy || dirty || !enabled}
                                        title={
                                            dirty
                                                ? 'Déployez d’abord vos modifications'
                                                : undefined
                                        }
                                    >
                                        <PlayIcon size={12} /> Tester
                                    </Button>
                                </div>
                                <div className="grid lg:grid-cols-2">
                                    <div className="border-line lg:border-r">
                                        <p className="text-fg-subtle px-4 pt-3 text-xs">
                                            {triggered
                                                ? 'Événement (JSON, facultatif)'
                                                : 'Corps de la requête'}
                                        </p>
                                        <CodeEditor
                                            value={
                                                triggered
                                                    ? test.event
                                                    : test.body
                                            }
                                            onChange={(value) =>
                                                setTest((t) =>
                                                    triggered
                                                        ? { ...t, event: value }
                                                        : { ...t, body: value },
                                                )
                                            }
                                            onSave={run}
                                            label={
                                                triggered
                                                    ? 'Événement de test'
                                                    : 'Corps de la requête'
                                            }
                                            minRows={8}
                                        />
                                    </div>
                                    <div className="border-line border-t lg:border-t-0">
                                        <div className="flex items-center justify-between px-4 pt-3 text-xs">
                                            <span className="text-fg-subtle">
                                                Réponse
                                            </span>
                                            {result && (
                                                <span className="flex items-center gap-2">
                                                    <Badge
                                                        tone={statusTone(
                                                            result.status,
                                                        )}
                                                    >
                                                        {result.status}
                                                    </Badge>
                                                    <span className="text-fg-subtle">
                                                        {result.duration_ms} ms
                                                    </span>
                                                </span>
                                            )}
                                        </div>
                                        <pre className="text-fg max-h-64 overflow-auto px-4 py-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap">
                                            {result
                                                ? pretty(result.body)
                                                : 'Lancez un test pour voir la réponse.'}
                                        </pre>
                                        {result?.logs && (
                                            <pre className="border-line text-fg-muted max-h-40 overflow-auto border-t px-4 py-3 font-mono text-[11.5px] whitespace-pre-wrap">
                                                {result.logs}
                                            </pre>
                                        )}
                                    </div>
                                </div>
                            </section>
                        )}

                        {current && <RunsTable runs={current.runs} />}
                    </div>
                </div>
            )}

            <ConfirmDialog
                open={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                onConfirm={() =>
                    current &&
                    router.delete(`/dashboard/functions/${current.id}`, {
                        ...options,
                        onSuccess: () => {
                            setConfirmDelete(false);
                            setDraft(blank('bonjour'));
                        },
                    })
                }
                processing={busy}
                title={`Supprimer « ${current?.name ?? ''} » ?`}
                description="Son URL cessera de répondre immédiatement. Ses journaux sont supprimés aussi."
                confirmLabel="Supprimer"
            />
        </ConsoleLayout>
    );
}

function RunsTable({ runs }: { runs: Run[] }) {
    const [open, setOpen] = useState<number | null>(null);

    return (
        <section className="border-line bg-surface overflow-hidden rounded-2xl border">
            <div className="border-line border-b px-4 py-3">
                <p className="text-fg text-sm font-semibold">Journaux</p>
                <p className="text-fg-muted text-xs">
                    Les 30 derniers appels, avec la sortie console.
                </p>
            </div>
            {runs.length === 0 ? (
                <p className="text-fg-subtle px-4 py-6 text-center text-[13px]">
                    Aucun appel pour l’instant.
                </p>
            ) : (
                <ul className="divide-line divide-y text-[13px]">
                    {runs.map((run) => (
                        <li key={run.id}>
                            <button
                                type="button"
                                onClick={() =>
                                    setOpen(open === run.id ? null : run.id)
                                }
                                className="hover:bg-surface-2/60 flex w-full items-center gap-3 px-4 py-2.5 text-left"
                            >
                                <Badge tone={statusTone(run.status)}>
                                    {run.status}
                                </Badge>
                                <span className="text-fg-muted w-14 font-mono text-xs">
                                    {run.method}
                                </span>
                                <span className="text-fg-muted min-w-0 flex-1 truncate">
                                    {run.error ?? callerLabel(run.caller)}
                                </span>
                                <span className="text-fg-subtle shrink-0 text-xs tabular-nums">
                                    {run.duration_ms} ms ·{' '}
                                    {formatRelative(run.created_at)}
                                </span>
                            </button>
                            {open === run.id && (
                                <pre className="bg-surface-2/50 text-fg-muted border-line max-h-60 overflow-auto border-t px-4 py-3 font-mono text-[11.5px] whitespace-pre-wrap">
                                    {[
                                        `v${run.version} · ${callerLabel(run.caller)}`,
                                        run.error,
                                        run.logs ?? '(aucune sortie console)',
                                    ]
                                        .filter(Boolean)
                                        .join('\n\n')}
                                </pre>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function SecretsPanel({
    secrets,
    errors,
}: {
    secrets: Array<{ name: string; updated_at: string }>;
    errors: Record<string, string>;
}) {
    const [name, setName] = useState('');
    const [value, setValue] = useState('');
    const [busy, setBusy] = useState(false);
    const [toDelete, setToDelete] = useState<string | null>(null);

    const save = (e: FormEvent) => {
        e.preventDefault();
        router.put(
            '/dashboard/functions/secrets',
            { name, value },
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onFinish: () => setBusy(false),
                onSuccess: () => {
                    setName('');
                    setValue('');
                },
            },
        );
    };

    return (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="border-line bg-surface overflow-hidden rounded-2xl border">
                <div className="border-line border-b px-5 py-4">
                    <p className="text-fg text-sm font-semibold">
                        Secrets du projet
                    </p>
                    <p className="text-fg-muted mt-0.5 text-[13px]">
                        Chiffrés, jamais réaffichés. Vos fonctions les lisent
                        comme des variables d’environnement.
                    </p>
                </div>
                <ul className="divide-line divide-y">
                    {secrets.length === 0 && (
                        <li className="text-fg-subtle px-5 py-6 text-center text-[13px]">
                            Aucun secret. Ajoutez par exemple STRIPE_SECRET_KEY
                            ou OPENAI_API_KEY.
                        </li>
                    )}
                    {secrets.map((secret) => (
                        <li
                            key={secret.name}
                            className="flex items-center gap-3 px-5 py-3"
                        >
                            <LockIcon
                                size={14}
                                className="text-fg-subtle shrink-0"
                            />
                            <span className="text-fg min-w-0 flex-1 truncate font-mono text-[13px] font-semibold">
                                {secret.name}
                            </span>
                            <span className="text-fg-subtle font-mono text-xs tracking-widest">
                                ••••••••
                            </span>
                            <span className="text-fg-subtle hidden text-xs sm:inline">
                                modifié {formatRelative(secret.updated_at)}
                            </span>
                            <button
                                type="button"
                                title="Supprimer"
                                onClick={() => setToDelete(secret.name)}
                                className="text-fg-subtle hover:bg-danger-soft hover:text-danger flex h-7 w-7 items-center justify-center rounded-md"
                            >
                                <TrashIcon size={13} />
                            </button>
                        </li>
                    ))}
                </ul>
                <form
                    onSubmit={save}
                    className="border-line bg-surface-2/40 grid gap-3 border-t p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                >
                    <TextField
                        label="Nom"
                        placeholder="STRIPE_SECRET_KEY"
                        value={name}
                        onChange={(e) => setName(e.target.value.toUpperCase())}
                        error={errors.name}
                        className="font-mono"
                    />
                    <TextField
                        label="Valeur"
                        type="password"
                        autoComplete="off"
                        placeholder="sk_live_…"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        error={errors.value}
                    />
                    <Button type="submit" disabled={busy || !name || !value}>
                        <KeyIcon size={13} /> Enregistrer
                    </Button>
                </form>
            </section>

            <aside className="border-line bg-surface rounded-2xl border p-5 text-[13px]">
                <p className="text-fg font-semibold">Dans une fonction</p>
                <pre className="border-code-line bg-code text-code-fg mt-3 overflow-x-auto rounded-xl border p-3 font-mono text-[11.5px] leading-relaxed">
                    {`const key = Deno.env.get('STRIPE_SECRET_KEY');

const res = await fetch('https://api.stripe.com/v1/…', {
    headers: { Authorization: \`Bearer \${key}\` },
});`}
                </pre>
                <p className="text-fg-muted mt-4 leading-relaxed">
                    Les secrets n’arrivent jamais dans l’app ni dans la console.
                    Une modification s’applique à l’appel suivant. Toujours
                    disponibles : <code>CLOUDBASE_URL</code> et{' '}
                    <code>CLOUDBASE_PROJECT_KEY</code>.
                </p>
            </aside>

            <ConfirmDialog
                open={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={() =>
                    toDelete &&
                    router.delete(
                        `/dashboard/functions/secrets/${encodeURIComponent(toDelete)}`,
                        {
                            preserveScroll: true,
                            onSuccess: () => setToDelete(null),
                        },
                    )
                }
                title={`Supprimer ${toDelete ?? ''} ?`}
                description="Les fonctions qui l’utilisent ne le trouveront plus dès l’appel suivant."
                confirmLabel="Supprimer"
            />
        </div>
    );
}
