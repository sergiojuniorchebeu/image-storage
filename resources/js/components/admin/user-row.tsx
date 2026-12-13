import {
    ChevronRightIcon,
    ExternalLinkIcon,
    KeyIcon,
    PauseIcon,
    RefreshIcon,
    TrashIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ProgressBar } from '@/components/ui/progress-bar';
import { formatBytes, formatDate, percentOf } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AdminUser } from '@/types/models';
import { router } from '@inertiajs/react';
import { useState } from 'react';

type Pending =
    | { kind: 'revoke' }
    | { kind: 'suspend' }
    | { kind: 'file'; id: number; name: string }
    | null;

export function UserRow({ user }: { user: AdminUser }) {
    const [expanded, setExpanded] = useState(false);
    const [quota, setQuota] = useState(user.storage_quota_mb);
    const [pending, setPending] = useState<Pending>(null);

    const percent = percentOf(
        user.used_bytes,
        user.storage_quota_mb * 1024 * 1024,
    );

    const saveQuota = () => {
        router.patch(
            `/admin/users/${user.id}`,
            { storage_quota_mb: quota },
            { preserveScroll: true },
        );
    };

    const confirm = () => {
        if (!pending) return;
        const options = {
            preserveScroll: true,
            onFinish: () => setPending(null),
        };

        if (pending.kind === 'revoke')
            router.post(`/admin/users/${user.id}/revoke-token`, {}, options);
        if (pending.kind === 'suspend')
            router.post(`/admin/users/${user.id}/toggle-suspend`, {}, options);
        if (pending.kind === 'file')
            router.delete(`/admin/files/${pending.id}`, options);
    };

    const dialog = {
        revoke: {
            title: 'Révoquer la clé API ?',
            description: `Les applications de ${user.name} ne pourront plus appeler l’API.`,
            label: 'Révoquer',
        },
        suspend: user.is_suspended
            ? {
                  title: 'Réactiver ce compte ?',
                  description: `${user.name} pourra à nouveau se connecter.`,
                  label: 'Réactiver',
              }
            : {
                  title: 'Suspendre ce compte ?',
                  description: `${user.name} ne pourra plus se connecter et sa clé API sera révoquée.`,
                  label: 'Suspendre',
              },
        file: {
            title: 'Supprimer ce fichier ?',
            description:
                pending?.kind === 'file'
                    ? `« ${pending.name} » sera supprimé définitivement.`
                    : '',
            label: 'Supprimer',
        },
    }[pending?.kind ?? 'revoke'];

    return (
        <>
            <tr
                className={cn(
                    'border-line border-b transition-colors',
                    expanded ? 'bg-surface-2/40' : 'hover:bg-surface-2/40',
                )}
            >
                <td className="px-4 py-3">
                    <button
                        type="button"
                        onClick={() => setExpanded((v) => !v)}
                        className="flex items-center gap-3 text-left"
                    >
                        <ChevronRightIcon
                            size={14}
                            className={cn(
                                'text-fg-subtle shrink-0 transition-transform',
                                expanded && 'rotate-90',
                            )}
                        />
                        <span className="bg-surface-3 text-fg-muted flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                            {user.name.charAt(0).toUpperCase()}
                        </span>
                        <span className="min-w-0">
                            <span className="flex items-center gap-2">
                                <span className="text-fg truncate font-medium">
                                    {user.name}
                                </span>
                                {user.role === 'admin' && (
                                    <Badge tone="brand">Admin</Badge>
                                )}
                            </span>
                            <span className="text-fg-subtle block truncate text-xs">
                                {user.email}
                            </span>
                        </span>
                    </button>
                </td>
                <td className="px-4 py-3">
                    <Badge tone={user.is_suspended ? 'danger' : 'success'} dot>
                        {user.is_suspended ? 'Suspendu' : 'Actif'}
                    </Badge>
                </td>
                <td className="w-56 px-4 py-3">
                    <ProgressBar value={percent} />
                    <p className="text-fg-subtle mt-1.5 text-xs tabular-nums">
                        {formatBytes(user.used_bytes)} · {user.files_count}{' '}
                        fichier(s)
                    </p>
                </td>
                <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                        <input
                            type="number"
                            min={1}
                            value={quota}
                            onChange={(e) => setQuota(Number(e.target.value))}
                            className="border-line-strong bg-surface-2 text-fg focus:border-brand h-7 w-16 rounded-md border px-2 text-xs outline-none"
                        />
                        <span className="text-fg-subtle text-xs">Mo</span>
                        {quota !== user.storage_quota_mb && (
                            <Button size="xs" onClick={saveQuota}>
                                OK
                            </Button>
                        )}
                    </div>
                </td>
                <td className="px-4 py-3">
                    <Badge tone={user.has_api_token ? 'success' : 'neutral'}>
                        {user.has_api_token ? 'Clé active' : 'Aucune'}
                    </Badge>
                </td>
                <td className="text-fg-muted px-4 py-3 text-xs">
                    {formatDate(user.created_at)}
                </td>
                <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1">
                        <Button
                            variant="ghost"
                            size="icon"
                            title="Révoquer la clé API"
                            disabled={!user.has_api_token}
                            onClick={() => setPending({ kind: 'revoke' })}
                        >
                            <KeyIcon size={14} />
                        </Button>
                        {user.role !== 'admin' && (
                            <Button
                                variant="ghost"
                                size="icon"
                                title={
                                    user.is_suspended
                                        ? 'Réactiver le compte'
                                        : 'Suspendre le compte'
                                }
                                className={cn(
                                    !user.is_suspended &&
                                        'hover:bg-danger-soft hover:text-danger',
                                )}
                                onClick={() => setPending({ kind: 'suspend' })}
                            >
                                {user.is_suspended ? (
                                    <RefreshIcon size={14} />
                                ) : (
                                    <PauseIcon size={14} />
                                )}
                            </Button>
                        )}
                    </div>
                </td>
            </tr>
            {expanded && (
                <tr className="border-line bg-surface-2/40 border-b">
                    <td colSpan={7} className="px-4 pt-0 pb-4">
                        {user.files.length === 0 ? (
                            <p className="border-line-strong text-fg-subtle rounded-lg border border-dashed px-4 py-4 text-center text-xs">
                                Aucun fichier.
                            </p>
                        ) : (
                            <ul className="divide-line border-line bg-surface divide-y overflow-hidden rounded-lg border">
                                {user.files.map((file) => (
                                    <li
                                        key={file.id}
                                        className="flex items-center gap-3 px-3 py-2 text-xs"
                                    >
                                        <Badge tone="neutral">
                                            {file.type === 'image'
                                                ? 'IMG'
                                                : 'PDF'}
                                        </Badge>
                                        <a
                                            href={file.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-fg hover:text-brand-ink flex min-w-0 flex-1 items-center gap-1.5 truncate"
                                        >
                                            <span className="truncate">
                                                {file.original_name}
                                            </span>
                                            <ExternalLinkIcon
                                                size={12}
                                                className="text-fg-subtle shrink-0"
                                            />
                                        </a>
                                        <span className="text-fg-subtle shrink-0 tabular-nums">
                                            {formatBytes(file.size)}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPending({
                                                    kind: 'file',
                                                    id: file.id,
                                                    name: file.original_name,
                                                })
                                            }
                                            className="text-fg-subtle hover:bg-danger-soft hover:text-danger flex h-6 w-6 shrink-0 items-center justify-center rounded"
                                            title="Supprimer"
                                        >
                                            <TrashIcon size={13} />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </td>
                </tr>
            )}
            <ConfirmDialog
                open={pending !== null}
                onClose={() => setPending(null)}
                onConfirm={confirm}
                title={dialog.title}
                description={dialog.description}
                confirmLabel={dialog.label}
                variant={
                    pending?.kind === 'suspend' && user.is_suspended
                        ? 'primary'
                        : 'danger'
                }
            />
        </>
    );
}
