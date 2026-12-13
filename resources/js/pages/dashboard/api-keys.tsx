import { PageHeader } from '@/components/console/page-header';
import {
    ServerKeysCard,
    type ServerKey,
} from '@/components/console/server-keys-card';
import {
    AlertIcon,
    ChevronRightIcon,
    CopyIcon,
    EyeIcon,
    KeyIcon,
    LockIcon,
    RefreshIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { CopyButton, useCopy } from '@/components/ui/copy-button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { StatusDot } from '@/components/ui/status-dot';
import { ConsoleLayout } from '@/layouts/console-layout';
import { useApiBase } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { SERVICE_ORDER, SERVICES } from '@/lib/services';
import { cn } from '@/lib/utils';
import type { ApiKeyRow } from '@/types/models';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';

const KEY_TYPES = {
    public: { title: 'Clé projet', tag: 'pk_live', tone: 'brand' as const },
    secret: { title: 'Clé serveur', tag: 'sk_live', tone: 'neutral' as const },
};

function EnvLine({
    name,
    value,
    hint,
    copyable = true,
}: {
    name: string;
    value: string;
    hint: string;
    copyable?: boolean;
}) {
    return (
        <div className="border-code-line flex items-center gap-3 border-b px-4 py-3 last:border-0">
            <span className="text-code-keyword shrink-0">{name}</span>
            <span className="text-code-muted">=</span>
            <span className="text-code-fg min-w-0 flex-1 truncate">
                {value}
            </span>
            <span className="text-code-comment hidden shrink-0 text-[11px] sm:inline">
                # {hint}
            </span>
            {copyable && (
                <CopyButton value={value} className="border-0 bg-transparent" />
            )}
        </div>
    );
}

/**
 * Firebase-like: one project key and the URL go in the app's .env, and the
 * app uses whichever services are switched on. The server key is optional.
 */
export default function ApiKeys({
    keys,
    publicKey,
    secretRetrievable,
    serverKeys,
    scopes,
}: {
    keys: ApiKeyRow[];
    publicKey: string | null;
    secretRetrievable: boolean;
    serverKeys: ServerKey[];
    scopes: Record<string, string>;
}) {
    const { flash, project, enabledServices } = usePage().props;
    const base = useApiBase();
    const [confirming, setConfirming] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [revealing, setRevealing] = useState(false);
    const [serverOpen, setServerOpen] = useState(false);
    const { copied: envCopied, copy } = useCopy();
    const projectKey = flash?.public_api_key ?? publicKey;
    const revealedSecret = flash?.revealed_secret ?? flash?.api_token ?? null;
    const activeSecret = keys.find(
        (key) => key.type === 'secret' && !key.revoked_at,
    );
    const hasKeys = keys.some((key) => !key.revoked_at);

    const reveal = () =>
        router.post(
            '/dashboard/api-keys/reveal',
            {},
            {
                preserveScroll: true,
                onStart: () => setRevealing(true),
                onFinish: () => {
                    setRevealing(false);
                    setServerOpen(true);
                },
            },
        );

    const generate = () => {
        router.post(
            '/dashboard/token',
            {},
            {
                preserveScroll: true,
                onStart: () => setProcessing(true),
                onFinish: () => {
                    setProcessing(false);
                    setConfirming(false);
                },
            },
        );
    };

    return (
        <ConsoleLayout breadcrumb="Clé projet">
            <Head title="Clé projet" />

            <PageHeader
                icon={<KeyIcon size={18} />}
                title="Clé projet"
                description="Deux lignes dans votre .env, et votre app utilise les services actifs du projet."
                actions={
                    <Button
                        size="sm"
                        variant={hasKeys ? 'secondary' : 'primary'}
                        onClick={() =>
                            hasKeys ? setConfirming(true) : generate()
                        }
                        disabled={processing}
                    >
                        <RefreshIcon size={14} />
                        {hasKeys ? 'Régénérer la clé' : 'Générer la clé'}
                    </Button>
                }
            />

            <Card className="mt-8">
                <CardHeader
                    title=".env de votre app"
                    description="Flutter, web ou mobile : c’est tout ce qu’il faut. La clé projet peut être embarquée dans l’app ; les règles de sécurité décident du reste."
                    actions={
                        <Button
                            size="sm"
                            onClick={() =>
                                void copy(
                                    `CLOUDBASE_URL=${base}\nCLOUDBASE_PROJECT_KEY=${projectKey ?? ''}`,
                                )
                            }
                            disabled={!projectKey}
                        >
                            <CopyIcon size={14} />{' '}
                            {envCopied ? 'Copié' : 'Copier le .env'}
                        </Button>
                    }
                />
                <div className="p-5">
                    <div className="border-code-line bg-code overflow-hidden rounded-xl border font-mono text-[12.5px]">
                        <EnvLine
                            name="CLOUDBASE_URL"
                            value={base}
                            hint="URL de l’API"
                        />
                        <EnvLine
                            name="CLOUDBASE_PROJECT_KEY"
                            value={
                                projectKey ?? 'régénérez la clé pour l’afficher'
                            }
                            copyable={Boolean(projectKey)}
                            hint="Clé projet"
                        />
                    </div>

                    <div className="mt-5">
                        <p className="text-fg-subtle text-xs font-medium">
                            Utilisables avec cette clé
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                            {SERVICE_ORDER.filter(
                                (key) => SERVICES[key].available,
                            ).map((key) => {
                                const on = enabledServices.includes(key);
                                const service = SERVICES[key];

                                return (
                                    <Link
                                        key={key}
                                        href={service.href ?? '/dashboard'}
                                        className="border-line hover:border-line-strong group flex items-center gap-2.5 rounded-lg border px-3 py-2.5 transition-colors"
                                    >
                                        <service.icon
                                            size={15}
                                            className={
                                                on
                                                    ? 'text-brand-ink'
                                                    : 'text-fg-subtle'
                                            }
                                        />
                                        <span className="text-fg flex-1 text-[13px] font-medium">
                                            {service.name}
                                        </span>
                                        {on ? (
                                            <span className="text-fg-muted flex items-center gap-1.5 text-xs">
                                                <StatusDot active /> Actif
                                            </span>
                                        ) : (
                                            <span className="text-fg-subtle group-hover:text-brand-ink text-xs">
                                                Activer
                                            </span>
                                        )}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </Card>

            <Card className="mt-4">
                <button
                    type="button"
                    onClick={() => setServerOpen((open) => !open)}
                    className="flex w-full items-center gap-3 px-5 py-4 text-left"
                >
                    <LockIcon size={15} className="text-fg-subtle shrink-0" />
                    <span className="min-w-0 flex-1">
                        <span className="text-fg block text-sm font-semibold">
                            Clé serveur par défaut{' '}
                            <span className="text-fg-subtle font-normal">
                                · facultatif
                            </span>
                        </span>
                        <span className="text-fg-muted mt-0.5 block text-[13px]">
                            Pour un back-end à vous : accès complet, sans
                            règles. Jamais dans une app.
                        </span>
                    </span>
                    <ChevronRightIcon
                        size={16}
                        className={cn(
                            'text-fg-subtle shrink-0 transition-transform',
                            serverOpen && 'rotate-90',
                        )}
                    />
                </button>
                {serverOpen && (
                    <div className="border-line border-t p-5">
                        <div className="border-code-line bg-code flex items-center gap-3 overflow-hidden rounded-xl border px-4 py-3 font-mono text-[12.5px]">
                            <span className="text-code-keyword shrink-0">
                                CLOUDBASE_SECRET_KEY
                            </span>
                            <span className="text-code-muted">=</span>
                            <span className="text-code-fg min-w-0 flex-1 truncate">
                                {revealedSecret ??
                                    (activeSecret
                                        ? `${activeSecret.key_prefix}${'•'.repeat(24)}`
                                        : 'aucune clé')}
                            </span>
                            {revealedSecret ? (
                                <CopyButton
                                    value={revealedSecret}
                                    className="border-0 bg-transparent"
                                />
                            ) : (
                                <Button
                                    size="xs"
                                    variant="ghost"
                                    onClick={reveal}
                                    disabled={!secretRetrievable || revealing}
                                >
                                    <EyeIcon size={12} /> Afficher
                                </Button>
                            )}
                        </div>
                        <p className="text-fg-subtle mt-3 flex items-start gap-2 text-xs">
                            <AlertIcon size={13} className="mt-px shrink-0" />
                            <span>
                                À utiliser en en-tête{' '}
                                <code className="text-fg font-mono">
                                    Authorization: Bearer sk_live_…
                                </code>{' '}
                                depuis un serveur uniquement. Référence du
                                projet :{' '}
                                <code className="text-fg font-mono">
                                    {project?.uuid}
                                </code>
                            </span>
                        </p>
                    </div>
                )}
            </Card>

            <ServerKeysCard keys={serverKeys} scopes={scopes} />

            <Card className="mt-8">
                <CardHeader
                    title="Historique"
                    description="Les 20 dernières clés émises pour ce projet."
                />
                {keys.length === 0 ? (
                    <p className="text-fg-subtle px-5 py-6 text-[13px]">
                        Aucune clé n’a encore été générée.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-left text-[13px]">
                            <thead>
                                <tr className="border-line bg-surface-2/50 text-fg-subtle border-b text-xs">
                                    <th className="px-5 py-2.5 font-medium">
                                        Préfixe
                                    </th>
                                    <th className="px-5 py-2.5 font-medium">
                                        Type
                                    </th>
                                    <th className="px-5 py-2.5 font-medium">
                                        Créée
                                    </th>
                                    <th className="px-5 py-2.5 font-medium">
                                        Dernière utilisation
                                    </th>
                                    <th className="px-5 py-2.5 font-medium">
                                        Statut
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {keys.map((key) => (
                                    <tr
                                        key={key.id}
                                        className={cn(
                                            'border-line border-b last:border-0',
                                            key.revoked_at && 'text-fg-subtle',
                                        )}
                                    >
                                        <td className="px-5 py-2.5 font-mono text-xs">
                                            {key.key_prefix}…
                                        </td>
                                        <td className="px-5 py-2.5">
                                            <Badge
                                                tone={KEY_TYPES[key.type].tone}
                                            >
                                                {KEY_TYPES[key.type].tag}
                                            </Badge>
                                        </td>
                                        <td className="text-fg-muted px-5 py-2.5">
                                            {formatDateTime(key.created_at)}
                                        </td>
                                        <td className="text-fg-muted px-5 py-2.5">
                                            {key.last_used_at
                                                ? formatDateTime(
                                                      key.last_used_at,
                                                  )
                                                : '—'}
                                        </td>
                                        <td className="px-5 py-2.5">
                                            <Badge
                                                tone={
                                                    key.revoked_at
                                                        ? 'neutral'
                                                        : 'success'
                                                }
                                                dot
                                            >
                                                {key.revoked_at
                                                    ? 'Révoquée'
                                                    : 'Active'}
                                            </Badge>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            <ConfirmDialog
                open={confirming}
                onClose={() => setConfirming(false)}
                onConfirm={generate}
                processing={processing}
                title="Régénérer la clé projet ?"
                description="La clé projet et la clé serveur par défaut seront révoquées immédiatement (les clés serveur nommées restent valides). Les apps qui les utilisent cesseront de fonctionner jusqu’à la mise à jour de leur .env."
                confirmLabel="Régénérer"
            />
        </ConsoleLayout>
    );
}
