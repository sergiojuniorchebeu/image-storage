import {
    CheckIcon,
    CodeIcon,
    LockIcon,
    RefreshIcon,
    UsersIcon,
    ZapIcon,
    type IconComponent,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ClientAccessMode, ServiceAccess } from '@/types/models';
import { router } from '@inertiajs/react';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';

type Service = 'storage' | 'database';

const MODES: Array<{
    value: ClientAccessMode;
    title: string;
    description: string;
    icon: IconComponent;
}> = [
    {
        value: 'test',
        title: 'Mode test',
        description:
            'Tout utilisateur connecté lit et écrit tout, pendant 30 jours.',
        icon: ZapIcon,
    },
    {
        value: 'owner',
        title: 'Chacun ses données',
        description:
            'Chaque utilisateur ne voit et ne modifie que ce qu’il a créé.',
        icon: UsersIcon,
    },
    {
        value: 'locked',
        title: 'Serveur uniquement',
        description:
            'Les apps sont refusées ; seule la clé serveur fonctionne.',
        icon: LockIcon,
    },
    {
        value: 'custom',
        title: 'Règles personnalisées',
        description: 'Écrivez vos règles, comme sur Firebase.',
        icon: CodeIcon,
    },
];

const TEMPLATES: Array<{
    key: keyof NonNullable<ServiceAccess['templates']>;
    label: string;
}> = [
    { key: 'test', label: 'Connectés' },
    { key: 'owner', label: 'Chacun ses données' },
    { key: 'public_read', label: 'Lecture publique' },
    { key: 'admin_write', label: 'Admins écrivent' },
    { key: 'locked', label: 'Tout refuser' },
];

const VARIABLES: Record<Service, Array<[string, string]>> = {
    database: [
        [
            'auth',
            'null si visiteur, sinon { uid, email, email_verified, name, roles }',
        ],
        ['resource', 'document stocké : { id, owner, data, created_at }'],
        ['request.data', 'document envoyé (après fusion pour un PATCH)'],
        ['now', 'heure actuelle, en secondes (timestamp Unix)'],
    ],
    storage: [
        [
            'auth',
            'null si visiteur, sinon { uid, email, email_verified, name, roles }',
        ],
        ['resource', 'fichier stocké : { id, owner, name, size, type }'],
        ['request', 'fichier envoyé : { name, size (octets), type (MIME) }'],
        ['now', 'heure actuelle, en secondes (timestamp Unix)'],
    ],
};

const OPERATORS = '== != < <= > >= && || ! in is string|number|bool|map|list';

function daysLeft(expiresAt: string | null): number | null {
    if (!expiresAt) return null;

    return Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
}

function jsonError(text: string): string | null {
    try {
        const value: unknown = JSON.parse(text);

        return value && typeof value === 'object' && !Array.isArray(value)
            ? null
            : 'Les règles doivent être un objet JSON.';
    } catch (error) {
        return `JSON invalide : ${(error as Error).message}`;
    }
}

/**
 * Firebase-style security rules for calls made with the project key (with
 * the user's session once signed in). The server key always has full access.
 */
export function AccessRulesCard({
    service,
    access,
}: {
    service: Service;
    access: ServiceAccess;
}) {
    const [saving, setSaving] = useState<ClientAccessMode | null>(null);
    const [editing, setEditing] = useState(access.client_access === 'custom');
    const [draft, setDraft] = useState(access.rules ?? '{}');
    const [serverErrors, setServerErrors] = useState<string[]>([]);
    const [published, setPublished] = useState(access.rules ?? '{}');
    const remaining =
        access.client_access === 'test'
            ? daysLeft(access.client_access_expires_at)
            : null;
    const expired = remaining !== null && remaining <= 0;
    const localError = useMemo(() => jsonError(draft), [draft]);
    const dirty = draft !== published || access.client_access !== 'custom';

    const save = (mode: ClientAccessMode) =>
        router.patch(
            `/dashboard/services/${service}/access`,
            mode === 'custom' ? { mode, rules: draft } : { mode },
            {
                preserveScroll: true,
                onStart: () => {
                    setSaving(mode);
                    setServerErrors([]);
                },
                onSuccess: () => {
                    if (mode === 'custom') setPublished(draft);
                    else setEditing(false);
                },
                onError: (errors) =>
                    setServerErrors(
                        (errors.rules ?? '').split('\n').filter(Boolean),
                    ),
                onFinish: () => setSaving(null),
            },
        );

    const choose = (mode: ClientAccessMode) => {
        if (mode === 'custom') {
            setEditing(true);

            return;
        }
        if (access.client_access !== mode) save(mode);
        else setEditing(false);
    };

    return (
        <section className="border-line bg-surface rounded-2xl border">
            <div className="border-line flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-fg text-sm font-semibold">
                        Règles de sécurité
                    </p>
                    <p className="text-fg-muted mt-0.5 text-[13px]">
                        Appliquées aux appels faits avec la clé projet. Vos
                        serveurs (clé serveur) gardent un accès complet.
                    </p>
                </div>
                {access.client_access === 'test' &&
                    (expired ? (
                        <Badge tone="danger" dot>
                            Mode test expiré
                        </Badge>
                    ) : (
                        <Badge
                            tone={
                                remaining !== null && remaining <= 7
                                    ? 'warning'
                                    : 'brand'
                            }
                            dot
                        >
                            Mode test · {remaining} jour
                            {remaining === 1 ? '' : 's'}
                        </Badge>
                    ))}
                {access.client_access === 'custom' && (
                    <Badge tone="success" dot>
                        Règles personnalisées
                    </Badge>
                )}
            </div>

            {access.client_access === 'test' && (
                <div
                    className={cn(
                        'border-line flex flex-col gap-3 border-b px-5 py-3 text-[13px] sm:flex-row sm:items-center sm:justify-between',
                        expired ? 'bg-danger-soft' : 'bg-warning-soft',
                    )}
                >
                    <p className="text-fg-muted">
                        {expired
                            ? 'Le mode test a expiré : vos apps sont refusées. Choisissez des règles ou prolongez le mode test.'
                            : `Accès ouvert à tous les utilisateurs connectés jusqu’au ${formatDateTime(access.client_access_expires_at)}. Choisissez des règles avant la mise en production.`}
                    </p>
                    <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => save('test')}
                        disabled={saving !== null}
                        className="shrink-0"
                    >
                        <RefreshIcon size={12} /> Prolonger de 30 jours
                    </Button>
                </div>
            )}

            <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
                {MODES.map((mode) => {
                    const active =
                        mode.value === 'custom'
                            ? editing || access.client_access === 'custom'
                            : !editing && access.client_access === mode.value;

                    return (
                        <button
                            key={mode.value}
                            type="button"
                            onClick={() => choose(mode.value)}
                            disabled={saving !== null}
                            className={cn(
                                'relative rounded-xl border p-4 text-left transition-all disabled:cursor-wait',
                                active
                                    ? 'border-brand bg-brand-soft/60 ring-brand/10 ring-3'
                                    : 'border-line hover:border-line-strong',
                            )}
                        >
                            <span
                                className={cn(
                                    'absolute top-4 right-4 flex h-4 w-4 items-center justify-center rounded-full border',
                                    active
                                        ? 'border-brand bg-brand text-brand-fg'
                                        : 'border-line-strong',
                                )}
                            >
                                {active && (
                                    <CheckIcon size={10} strokeWidth={3} />
                                )}
                            </span>
                            <mode.icon
                                size={16}
                                className={
                                    active ? 'text-brand-ink' : 'text-fg-subtle'
                                }
                            />
                            <p className="text-fg mt-3 text-[13px] font-semibold">
                                {mode.title}
                            </p>
                            <p className="text-fg-muted mt-1 text-xs leading-relaxed">
                                {mode.description}
                            </p>
                            {saving === mode.value && (
                                <p className="text-fg-subtle mt-2 text-[11px]">
                                    Enregistrement…
                                </p>
                            )}
                        </button>
                    );
                })}
            </div>

            {editing && (
                <RulesEditor
                    service={service}
                    access={access}
                    draft={draft}
                    onChange={setDraft}
                    errors={localError ? [localError] : serverErrors}
                    saving={saving === 'custom'}
                    dirty={dirty}
                    onPublish={() => !localError && save('custom')}
                    onReset={() => {
                        setDraft(published);
                        setServerErrors([]);
                        if (access.client_access !== 'custom')
                            setEditing(false);
                    }}
                />
            )}
        </section>
    );
}

function RulesEditor({
    service,
    access,
    draft,
    onChange,
    errors,
    saving,
    dirty,
    onPublish,
    onReset,
}: {
    service: Service;
    access: ServiceAccess;
    draft: string;
    onChange: (value: string) => void;
    errors: string[];
    saving: boolean;
    dirty: boolean;
    onPublish: () => void;
    onReset: () => void;
}) {
    const area = useRef<HTMLTextAreaElement>(null);
    const lines = draft.split('\n').length;

    const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's') {
            event.preventDefault();
            onPublish();

            return;
        }
        if (event.key !== 'Tab') return;

        event.preventDefault();
        const target = event.currentTarget;
        const { selectionStart: start, selectionEnd: end } = target;
        onChange(`${draft.slice(0, start)}    ${draft.slice(end)}`);
        requestAnimationFrame(() => {
            target.selectionStart = target.selectionEnd = start + 4;
        });
    };

    return (
        <div className="border-line border-t">
            <div className="border-line flex flex-wrap items-center gap-2 border-b px-5 py-3">
                <span className="text-fg-subtle mr-1 text-xs">Modèles</span>
                {TEMPLATES.map((template) => (
                    <button
                        key={template.key}
                        type="button"
                        onClick={() => {
                            const text = access.templates?.[template.key];
                            if (text) onChange(text);
                            area.current?.focus();
                        }}
                        className="border-line text-fg-muted hover:border-line-strong hover:text-fg rounded-md border px-2 py-1 text-xs transition-colors"
                    >
                        {template.label}
                    </button>
                ))}
                <div className="ml-auto flex items-center gap-2">
                    <Button
                        size="xs"
                        variant="ghost"
                        onClick={onReset}
                        disabled={saving}
                    >
                        Annuler
                    </Button>
                    <Button
                        size="xs"
                        onClick={onPublish}
                        disabled={saving || !dirty}
                    >
                        {saving ? 'Publication…' : 'Publier'}
                    </Button>
                </div>
            </div>

            <div className="bg-surface-2/50 flex font-mono text-[12.5px] leading-[1.6]">
                <div
                    aria-hidden
                    className="text-fg-subtle border-line border-r px-3 py-3 text-right select-none"
                >
                    {Array.from({ length: lines }, (_, index) => (
                        <div key={index}>{index + 1}</div>
                    ))}
                </div>
                <textarea
                    ref={area}
                    value={draft}
                    onChange={(event) => onChange(event.target.value)}
                    onKeyDown={onKeyDown}
                    spellCheck={false}
                    aria-label="Règles de sécurité (JSON)"
                    rows={Math.max(lines, 8)}
                    className="text-fg min-w-0 flex-1 resize-none overflow-x-auto bg-transparent px-3 py-3 whitespace-pre outline-none"
                />
            </div>

            {errors.length > 0 && (
                <ul className="border-line bg-danger-soft text-danger flex flex-col gap-1 border-t px-5 py-3 text-xs">
                    {errors.map((error) => (
                        <li key={error} className="font-mono">
                            {error}
                        </li>
                    ))}
                </ul>
            )}

            <div className="border-line grid gap-5 border-t px-5 py-4 text-xs md:grid-cols-2">
                <div>
                    <p className="text-fg mb-2 font-semibold">Structure</p>
                    <pre className="text-fg-muted font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap">
                        {service === 'database'
                            ? '{\n  "notes": { "read": "…", "write": "…" },\n  "*":     { "read": "false" }\n}'
                            : '{ "read": "…", "create": "…", "delete": "…" }'}
                    </pre>
                    <p className="text-fg-muted mt-2 leading-relaxed">
                        {service === 'database'
                            ? 'Une entrée par collection, « * » pour les autres. '
                            : ''}
                        Opérations : read,{' '}
                        {service === 'database'
                            ? 'create, update, delete'
                            : 'create, delete'}{' '}
                        ou write pour toutes les écritures. Ce qui n’est couvert
                        par aucune règle est refusé.
                    </p>
                </div>
                <div>
                    <p className="text-fg mb-2 font-semibold">Variables</p>
                    <dl className="flex flex-col gap-1.5">
                        {VARIABLES[service].map(([name, description]) => (
                            <div key={name} className="flex gap-2">
                                <dt className="text-brand-ink w-24 shrink-0 font-mono">
                                    {name}
                                </dt>
                                <dd className="text-fg-muted">{description}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="text-fg-subtle mt-2 font-mono text-[11px]">
                        {OPERATORS}
                    </p>
                </div>
            </div>
        </div>
    );
}
