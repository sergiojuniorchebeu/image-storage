import {
    AlertIcon,
    ChevronRightIcon,
    PlusIcon,
    ServerIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { CopyField } from '@/components/ui/copy-button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { inputClasses, TextField } from '@/components/ui/text-field';
import { formatDateTime, formatRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { router, usePage } from '@inertiajs/react';
import { useState } from 'react';

export type ServerKey = {
    id: number;
    name: string;
    key_prefix: string;
    scopes: string[] | null;
    last_used_at: string | null;
    expires_at: string | null;
    revoked_at: string | null;
    created_at: string;
    calls_today: number;
    logs: Array<{
        id: number;
        method: string;
        path: string;
        status: number;
        ip: string | null;
        created_at: string;
    }>;
};

const EXPIRY = [
    { value: '', label: 'Jamais' },
    { value: '7', label: '7 jours' },
    { value: '30', label: '30 jours' },
    { value: '90', label: '90 jours' },
    { value: '365', label: '1 an' },
];

function status(key: ServerKey): {
    label: string;
    tone: 'success' | 'neutral' | 'warning';
} {
    if (key.revoked_at) return { label: 'Révoquée', tone: 'neutral' };
    if (key.expires_at && new Date(key.expires_at) < new Date())
        return { label: 'Expirée', tone: 'warning' };

    return { label: 'Active', tone: 'success' };
}

/**
 * Named server keys (one per back-end or script), each with only the rights
 * it needs, an optional expiry and the journal of its calls.
 */
export function ServerKeysCard({
    keys,
    scopes,
}: {
    keys: ServerKey[];
    scopes: Record<string, string>;
}) {
    const { flash, errors } = usePage().props as unknown as {
        flash: { new_server_key?: string | null };
        errors: Record<string, string>;
    };
    const [creating, setCreating] = useState(false);
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState<number | null>(null);
    const [revoking, setRevoking] = useState<ServerKey | null>(null);
    const [form, setForm] = useState({
        name: '',
        full_access: false,
        scopes: [] as string[],
        expires_in_days: '',
    });

    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
    };

    const create = () =>
        router.post(
            '/dashboard/api-keys/server',
            {
                ...form,
                expires_in_days: form.expires_in_days
                    ? Number(form.expires_in_days)
                    : null,
            },
            {
                ...options,
                onSuccess: () => {
                    setCreating(false);
                    setForm({
                        name: '',
                        full_access: false,
                        scopes: [],
                        expires_in_days: '',
                    });
                },
            },
        );

    const toggleScope = (scope: string) =>
        setForm((f) => ({
            ...f,
            scopes: f.scopes.includes(scope)
                ? f.scopes.filter((s) => s !== scope)
                : [...f.scopes, scope],
        }));

    return (
        <Card className="mt-4">
            <CardHeader
                title="Clés serveur nommées"
                description="Une clé par back-end ou script, avec seulement les droits utiles. Révoquez-en une sans toucher aux autres."
                actions={
                    <Button size="sm" onClick={() => setCreating(true)}>
                        <PlusIcon size={14} /> Nouvelle clé
                    </Button>
                }
            />

            {flash.new_server_key && (
                <div className="border-line bg-brand-soft/40 border-t px-5 py-4">
                    <p className="text-fg mb-2 flex items-center gap-2 text-[13px] font-medium">
                        <AlertIcon size={14} /> Copiez cette clé maintenant :
                        elle ne sera plus jamais affichée.
                    </p>
                    <CopyField value={flash.new_server_key} />
                </div>
            )}

            {keys.length === 0 ? (
                <p className="border-line text-fg-subtle border-t px-5 py-6 text-[13px]">
                    Aucune clé nommée. La clé serveur par défaut (ci-dessus) a
                    un accès complet ; créez-en une par usage pour limiter les
                    risques.
                </p>
            ) : (
                <ul className="border-line border-t">
                    {keys.map((key) => {
                        const state = status(key);
                        const expanded = open === key.id;

                        return (
                            <li
                                key={key.id}
                                className="border-line border-b last:border-0"
                            >
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setOpen(expanded ? null : key.id)
                                        }
                                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                    >
                                        <ChevronRightIcon
                                            size={14}
                                            className={cn(
                                                'text-fg-subtle shrink-0 transition-transform',
                                                expanded && 'rotate-90',
                                            )}
                                        />
                                        <ServerIcon
                                            size={15}
                                            className="text-fg-subtle shrink-0"
                                        />
                                        <span className="min-w-0">
                                            <span className="text-fg block truncate text-sm font-semibold">
                                                {key.name}
                                            </span>
                                            <span className="text-fg-subtle block font-mono text-xs">
                                                {key.key_prefix}… ·{' '}
                                                {key.last_used_at
                                                    ? `utilisée ${formatRelative(key.last_used_at)}`
                                                    : 'jamais utilisée'}
                                                {key.calls_today > 0 &&
                                                    ` · ${key.calls_today} appel(s) aujourd’hui`}
                                            </span>
                                        </span>
                                    </button>
                                    <div className="flex flex-wrap gap-1">
                                        {key.scopes === null ? (
                                            <Badge tone="warning">
                                                accès complet
                                            </Badge>
                                        ) : (
                                            key.scopes.map((scope) => (
                                                <Badge key={scope}>
                                                    {scope}
                                                </Badge>
                                            ))
                                        )}
                                    </div>
                                    <Badge tone={state.tone} dot>
                                        {state.label}
                                    </Badge>
                                    {!key.revoked_at && (
                                        <Button
                                            size="xs"
                                            variant="ghost"
                                            onClick={() => setRevoking(key)}
                                        >
                                            Révoquer
                                        </Button>
                                    )}
                                </div>
                                {expanded && (
                                    <div className="bg-surface-2/40 border-line border-t px-5 py-3">
                                        <p className="text-fg-subtle mb-2 text-xs">
                                            Créée le{' '}
                                            {formatDateTime(key.created_at)}
                                            {key.expires_at &&
                                                ` · expire le ${formatDateTime(key.expires_at)}`}
                                            {key.revoked_at &&
                                                ` · révoquée le ${formatDateTime(key.revoked_at)}`}
                                        </p>
                                        {key.logs.length === 0 ? (
                                            <p className="text-fg-subtle text-xs">
                                                Aucun appel enregistré.
                                            </p>
                                        ) : (
                                            <div className="overflow-x-auto">
                                                <table className="w-full min-w-[520px] text-left font-mono text-[12px]">
                                                    <tbody>
                                                        {key.logs.map((log) => (
                                                            <tr
                                                                key={log.id}
                                                                className="border-line border-b last:border-0"
                                                            >
                                                                <td className="text-fg-subtle py-1.5 pr-3 whitespace-nowrap">
                                                                    {formatDateTime(
                                                                        log.created_at,
                                                                    )}
                                                                </td>
                                                                <td className="text-fg py-1.5 pr-3">
                                                                    {log.method}
                                                                </td>
                                                                <td className="text-fg-muted max-w-80 truncate py-1.5 pr-3">
                                                                    {log.path}
                                                                </td>
                                                                <td className="py-1.5 pr-3">
                                                                    <Badge
                                                                        tone={
                                                                            log.status >=
                                                                            500
                                                                                ? 'danger'
                                                                                : log.status >=
                                                                                    400
                                                                                  ? 'warning'
                                                                                  : 'success'
                                                                        }
                                                                    >
                                                                        {
                                                                            log.status
                                                                        }
                                                                    </Badge>
                                                                </td>
                                                                <td className="text-fg-subtle py-1.5">
                                                                    {log.ip}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <Dialog
                open={creating}
                onClose={() => setCreating(false)}
                title="Nouvelle clé serveur"
                description="Pour un back-end, un script ou un outil : jamais dans une app."
                footer={
                    <>
                        <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCreating(false)}
                        >
                            Annuler
                        </Button>
                        <Button
                            size="sm"
                            onClick={create}
                            disabled={busy || !form.name.trim()}
                        >
                            Créer la clé
                        </Button>
                    </>
                }
            >
                <div className="flex flex-col gap-4">
                    <TextField
                        label="Nom"
                        placeholder="Back-office, export nocturne…"
                        value={form.name}
                        error={errors.name}
                        onChange={(e) =>
                            setForm((f) => ({ ...f, name: e.target.value }))
                        }
                        autoFocus
                    />
                    <div>
                        <p className="text-fg-muted mb-2 text-[13px] font-medium">
                            Droits
                        </p>
                        <label className="border-line mb-2 flex items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px]">
                            <input
                                type="checkbox"
                                checked={form.full_access}
                                onChange={(e) =>
                                    setForm((f) => ({
                                        ...f,
                                        full_access: e.target.checked,
                                    }))
                                }
                            />
                            <span className="text-fg font-medium">
                                Accès complet
                            </span>
                            <span className="text-fg-subtle">
                                tout, sans règles
                            </span>
                        </label>
                        <div
                            className={cn(
                                'grid gap-1.5 sm:grid-cols-2',
                                form.full_access &&
                                    'pointer-events-none opacity-40',
                            )}
                        >
                            {Object.entries(scopes).map(([scope, label]) => (
                                <label
                                    key={scope}
                                    className="flex items-start gap-2.5 rounded-lg px-1 py-1 text-[13px]"
                                >
                                    <input
                                        type="checkbox"
                                        className="mt-0.5"
                                        checked={form.scopes.includes(scope)}
                                        onChange={() => toggleScope(scope)}
                                    />
                                    <span>
                                        <span className="text-fg block">
                                            {label}
                                        </span>
                                        <span className="text-fg-subtle font-mono text-[11px]">
                                            {scope}
                                        </span>
                                    </span>
                                </label>
                            ))}
                        </div>
                        {errors.scopes && (
                            <p className="text-danger mt-1 text-xs">
                                {errors.scopes}
                            </p>
                        )}
                    </div>
                    <label className="flex flex-col gap-1.5">
                        <span className="text-fg-muted text-[13px] font-medium">
                            Expiration
                        </span>
                        <select
                            value={form.expires_in_days}
                            onChange={(e) =>
                                setForm((f) => ({
                                    ...f,
                                    expires_in_days: e.target.value,
                                }))
                            }
                            className={inputClasses}
                        >
                            {EXPIRY.map((e) => (
                                <option key={e.value} value={e.value}>
                                    {e.label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            </Dialog>

            <ConfirmDialog
                open={revoking !== null}
                onClose={() => setRevoking(null)}
                onConfirm={() =>
                    revoking &&
                    router.delete(`/dashboard/api-keys/server/${revoking.id}`, {
                        ...options,
                        onSuccess: () => setRevoking(null),
                    })
                }
                processing={busy}
                title={`Révoquer « ${revoking?.name ?? ''} » ?`}
                description="Les appels faits avec cette clé seront refusés immédiatement. Les autres clés ne changent pas."
                confirmLabel="Révoquer"
            />
        </Card>
    );
}
