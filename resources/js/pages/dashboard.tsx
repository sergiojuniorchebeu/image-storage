import { PatternBackdrop } from '@/components/backdrop';
import {
    BookIcon,
    CheckIcon,
    ChevronRightIcon,
    KeyIcon,
    PlugIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { CodeBlock } from '@/components/ui/code-block';
import { CopyField } from '@/components/ui/copy-button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Switch } from '@/components/ui/switch';
import { ConsoleLayout } from '@/layouts/console-layout';
import { useApiBase } from '@/lib/api';
import { formatBytes, percentOf } from '@/lib/format';
import { SERVICE_ORDER, SERVICES, TILE, type ServiceKey } from '@/lib/services';
import { cn } from '@/lib/utils';
import type { ProjectServiceRow } from '@/types/models';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { useState, type ReactNode } from 'react';

type Usage = {
    storage_used_bytes: number;
    storage_quota_bytes: number;
    files_count: number;
    databases_count: number;
    databases_limit: number;
    auth_users_count: number;
    functions_count: number;
    secrets_count: number;
};

function greeting() {
    const hour = new Date().getHours();

    return hour < 5 || hour >= 18 ? 'Bonsoir' : 'Bonjour';
}

/** What each service row shows as its usage, in one line. */
function usageFor(
    service: ServiceKey,
    usage: Usage,
): { label: string; percent?: number } | null {
    switch (service) {
        case 'storage':
            return {
                label: `${formatBytes(usage.storage_used_bytes)} / ${formatBytes(usage.storage_quota_bytes)} · ${usage.files_count} fichier(s)`,
                percent: percentOf(
                    usage.storage_used_bytes,
                    usage.storage_quota_bytes,
                ),
            };
        case 'database':
            return {
                label: `${usage.databases_count} / ${usage.databases_limit} bases`,
                percent: percentOf(
                    usage.databases_count,
                    usage.databases_limit,
                ),
            };
        case 'auth':
            return { label: `${usage.auth_users_count} utilisateur(s)` };
        case 'functions':
            return {
                label: `${usage.functions_count} fonction(s) · ${usage.secrets_count} secret(s)`,
            };
        default:
            return null;
    }
}

function ServiceRow({
    service,
    enabled,
    usage,
}: {
    service: ServiceKey;
    enabled: boolean;
    usage: Usage;
}) {
    const meta = SERVICES[service];
    const Icon = meta.icon;
    const stats = usageFor(service, usage);
    const [pending, setPending] = useState(false);

    const toggle = (next: boolean) => {
        router.patch(
            `/dashboard/services/${service}`,
            { enabled: next },
            {
                preserveScroll: true,
                onStart: () => setPending(true),
                onFinish: () => setPending(false),
            },
        );
    };

    return (
        <li className="group flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:gap-5">
            <div className="flex min-w-0 flex-1 items-center gap-4">
                <span
                    className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-opacity',
                        TILE,
                        !enabled && 'opacity-50',
                    )}
                >
                    <Icon size={18} />
                </span>
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <p className="text-fg text-sm font-semibold">
                            {meta.name}
                        </p>
                        {!meta.available && <Badge>Bientôt</Badge>}
                    </div>
                    <p className="text-fg-muted mt-0.5 truncate text-[13px]">
                        {meta.description}
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-5 pl-14 sm:pl-0">
                <div className="w-44">
                    {stats ? (
                        <>
                            <p className="text-fg-muted text-xs tabular-nums">
                                {stats.label}
                            </p>
                            {stats.percent !== undefined && (
                                <ProgressBar
                                    value={stats.percent}
                                    className="mt-2 h-1"
                                />
                            )}
                        </>
                    ) : (
                        <p className="text-fg-subtle text-xs">—</p>
                    )}
                </div>

                {meta.available ? (
                    <Switch
                        checked={enabled}
                        disabled={pending}
                        onChange={toggle}
                        label={`${enabled ? 'Désactiver' : 'Activer'} ${meta.name}`}
                    />
                ) : (
                    <span className="w-9" />
                )}

                {meta.href ? (
                    <Link
                        href={meta.href}
                        aria-label={`Ouvrir ${meta.name}`}
                        className="text-fg-subtle hover:bg-surface-2 hover:text-fg flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
                    >
                        <ChevronRightIcon />
                    </Link>
                ) : (
                    <span className="w-8" />
                )}
            </div>
        </li>
    );
}

function Onboarding({
    steps,
}: {
    steps: Array<{ title: string; done: boolean; action?: ReactNode }>;
}) {
    const done = steps.filter((step) => step.done).length;
    if (done === steps.length) return null;

    return (
        <Card className="mt-6">
            <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <p className="text-fg text-sm font-semibold">
                        Démarrage rapide
                    </p>
                    <p className="text-fg-muted mt-0.5 text-[13px]">
                        {done} sur {steps.length} étapes terminées
                    </p>
                </div>
                <ProgressBar
                    value={percentOf(done, steps.length)}
                    className="h-1 sm:w-48"
                />
            </div>
            <ol className="border-line grid border-t sm:grid-cols-3">
                {steps.map((step, index) => (
                    <li
                        key={step.title}
                        className={cn(
                            'flex items-center gap-3 px-5 py-4',
                            index > 0 &&
                                'border-line border-t sm:border-t-0 sm:border-l',
                        )}
                    >
                        <span
                            className={cn(
                                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                                step.done
                                    ? 'bg-brand text-brand-fg'
                                    : 'border-line-strong text-fg-subtle border',
                            )}
                        >
                            {step.done ? (
                                <CheckIcon size={12} strokeWidth={2.5} />
                            ) : (
                                index + 1
                            )}
                        </span>
                        <span
                            className={cn(
                                'flex-1 text-[13px]',
                                step.done
                                    ? 'text-fg-subtle line-through'
                                    : 'text-fg font-medium',
                            )}
                        >
                            {step.title}
                        </span>
                        {!step.done && step.action}
                    </li>
                ))}
            </ol>
        </Card>
    );
}

export default function Dashboard({
    services,
    usage,
    hasApiKeys,
    publicKey,
}: {
    services: ProjectServiceRow[];
    usage: Usage;
    hasApiKeys: boolean;
    publicKey: string | null;
}) {
    const { project, auth } = usePage().props;
    const base = useApiBase();
    const enabled = new Set(
        services.filter((s) => s.enabled_at).map((s) => s.service),
    );
    const firstName = auth.user?.name.split(' ')[0] ?? '';
    const hasFirstCall =
        usage.files_count > 0 ||
        usage.databases_count > 0 ||
        usage.auth_users_count > 0;

    return (
        <ConsoleLayout breadcrumb="Vue d’ensemble">
            <Head title="Vue d’ensemble" />

            {/* Welcome */}
            <section className="border-line bg-surface-2/60 relative overflow-hidden rounded-2xl border">
                <PatternBackdrop pattern="dots" fade="edges" />
                <div className="relative flex flex-col gap-8 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                        <p className="text-fg-muted text-[13px]">
                            {greeting()} {firstName}
                        </p>
                        <h1 className="text-fg mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                            {project?.name}
                        </h1>
                        <p className="text-fg-muted mt-2 flex items-center gap-2 text-[13px]">
                            Plan{' '}
                            {project?.plan === 'free'
                                ? 'gratuit'
                                : project?.plan}
                            <span className="text-line-strong">·</span>
                            {enabled.size} service{enabled.size > 1 ? 's' : ''}{' '}
                            actif{enabled.size > 1 ? 's' : ''}
                        </p>
                        <div className="mt-6 flex flex-wrap gap-2">
                            <ButtonLink href="/dashboard/api-keys" size="sm">
                                <KeyIcon size={14} /> Clé projet
                            </ButtonLink>
                            <ButtonLink
                                href="/docs"
                                variant="secondary"
                                size="sm"
                            >
                                <BookIcon size={14} /> Documentation
                            </ButtonLink>
                        </div>
                    </div>
                    <div className="grid w-full gap-3 sm:grid-cols-2 lg:w-[440px] lg:grid-cols-1">
                        <div>
                            <p className="text-fg-muted mb-1.5 text-xs font-medium">
                                URL de l’API
                            </p>
                            <CopyField
                                value={`${base}/api/v1`}
                                className="bg-surface"
                            />
                        </div>
                        <div>
                            <p className="text-fg-muted mb-1.5 text-xs font-medium">
                                Référence du projet
                            </p>
                            <CopyField
                                value={project?.uuid ?? ''}
                                className="bg-surface"
                            />
                        </div>
                    </div>
                </div>
            </section>

            <Onboarding
                steps={[
                    { title: 'Activer un service', done: enabled.size > 0 },
                    {
                        title: 'Générer les clés API',
                        done: hasApiKeys,
                        action: (
                            <ButtonLink
                                href="/dashboard/api-keys"
                                size="xs"
                                variant="secondary"
                            >
                                Générer
                            </ButtonLink>
                        ),
                    },
                    { title: 'Faire un premier appel', done: hasFirstCall },
                ]}
            />

            {/* Services */}
            <section className="mt-10">
                <div className="mb-4">
                    <h2 className="text-fg text-base font-semibold">
                        Services
                    </h2>
                    <p className="text-fg-muted mt-0.5 text-[13px]">
                        Activez uniquement ce dont votre application a besoin.
                    </p>
                </div>
                <Card>
                    <ul className="divide-line divide-y">
                        {SERVICE_ORDER.map((key) => (
                            <ServiceRow
                                key={key}
                                service={key}
                                enabled={enabled.has(key)}
                                usage={usage}
                            />
                        ))}
                    </ul>
                </Card>
            </section>

            {/* Connect + resources */}
            <section className="mt-10 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
                <Card>
                    <CardHeader
                        icon={<PlugIcon size={15} />}
                        title="Connecter votre app"
                        description="Exemples prêts à copier avec vos variables d’environnement."
                    />
                    <div className="p-5">
                        <CodeBlock
                            snippets={[
                                {
                                    label: '.env',
                                    code: `CLOUDBASE_URL=${base}
CLOUDBASE_PROJECT_KEY=${publicKey ?? 'pk_live_…'}`,
                                },
                                {
                                    label: 'Flutter',
                                    code: `final cloudbase = CloudbaseClient.fromEnvironment(); // URL + clé projet du .env

await cloudbase.signIn(email: 'ada@example.com', password: '••••••••'); // session gardée par le client

// Database : la collection est créée au premier ajout
await cloudbase.collection('notes').add({'text': 'Bonjour', 'done': false});

// Storage : images et PDF, URL publique en retour
final file = await cloudbase.storage.upload(bytes: bytes, filename: 'photo.png');`,
                                },
                                {
                                    label: 'cURL',
                                    code: `curl -X POST ${base}/api/v1/db/notes/documents \\
  -H "X-Project-Key: ${publicKey ?? '$CLOUDBASE_PROJECT_KEY'}" \\
  -H "Authorization: Bearer $ACCESS_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"data":{"text":"Bonjour"}}'`,
                                },
                            ]}
                        />
                    </div>
                </Card>

                <Card>
                    <CardHeader
                        icon={<BookIcon size={15} />}
                        title="Ressources"
                        description="Guides et références de l’API."
                    />
                    <ul className="p-2">
                        {[
                            ['Démarrage rapide', '/docs#quickstart'],
                            ['Clé projet', '/docs#cles'],
                            ['Référence Storage', '/docs#storage'],
                            ['Référence Database', '/docs#database'],
                            ['Authentication OTP', '/docs#auth'],
                            ['SDK Flutter et PHP', '/docs#sdk'],
                        ].map(([label, href]) => (
                            <li key={href}>
                                <Link
                                    href={href}
                                    className="group text-fg-muted hover:bg-surface-2 hover:text-fg flex items-center justify-between rounded-lg px-3 py-2.5 text-[13px] transition-colors"
                                >
                                    {label}
                                    <ChevronRightIcon
                                        size={14}
                                        className="text-fg-subtle transition-transform group-hover:translate-x-0.5"
                                    />
                                </Link>
                            </li>
                        ))}
                    </ul>
                </Card>
            </section>
        </ConsoleLayout>
    );
}
