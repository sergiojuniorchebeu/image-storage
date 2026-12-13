import { PageHeader } from '@/components/console/page-header';
import { AccessRulesCard } from '@/components/console/access-rules-card';
import { ServiceDisabled } from '@/components/console/service-disabled';
import { CollectionsExplorer } from '@/components/database/collections-explorer';
import { DatabaseMenu } from '@/components/database/database-menu';
import { SqlWorkspace } from '@/components/database/sql-workspace';
import {
    CheckIcon,
    CodeIcon,
    DatabaseIcon,
    FileIcon,
    PlusIcon,
    TableIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CodeBlock } from '@/components/ui/code-block';
import { CopyButton } from '@/components/ui/copy-button';
import { Dialog } from '@/components/ui/dialog';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Sheet } from '@/components/ui/sheet';
import { StatusDot } from '@/components/ui/status-dot';
import { inputClasses } from '@/components/ui/text-field';
import { ConsoleLayout } from '@/layouts/console-layout';
import { useApiBase } from '@/lib/api';
import { formatBytes, formatDate, percentOf } from '@/lib/format';
import { SERVICES, TILE } from '@/lib/services';
import { cn } from '@/lib/utils';
import type { ProjectDatabase, ServiceAccess } from '@/types/models';
import { Head, router } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';

type Engine = ProjectDatabase['engine'];

const ENGINES: Array<{
    value: Engine;
    title: string;
    tagline: string;
    points: string[];
    icon: typeof FileIcon;
}> = [
    {
        value: 'collections',
        title: 'Collections JSON',
        tagline: 'Documents sans schéma, comme Firestore.',
        points: [
            'Documents JSON libres',
            'Utilisable depuis l’app (documents JSON)',
            'API REST simple',
        ],
        icon: FileIcon,
    },
    {
        value: 'sqlite',
        title: 'SQLite relationnel',
        tagline: 'Tables et SQL, comme Postgres en plus léger.',
        points: [
            'Tables et colonnes typées',
            'Éditeur SQL intégré',
            'Utilisable depuis l’app : une table par collection',
        ],
        icon: TableIcon,
    },
];

function CreateDatabaseForm({
    onDone,
    compact,
}: {
    onDone?: () => void;
    compact?: boolean;
}) {
    const [name, setName] = useState('Production');
    const [engine, setEngine] = useState<Engine>('collections');
    const [processing, setProcessing] = useState(false);

    const submit = (e: FormEvent) => {
        e.preventDefault();
        router.post(
            '/dashboard/databases',
            { name, engine },
            {
                preserveScroll: true,
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
                onSuccess: () => onDone?.(),
            },
        );
    };

    return (
        <form onSubmit={submit}>
            <p className="text-fg-muted text-xs font-medium">Moteur</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {ENGINES.map((option) => {
                    const active = engine === option.value;

                    return (
                        <button
                            key={option.value}
                            type="button"
                            onClick={() => setEngine(option.value)}
                            className={cn(
                                'relative rounded-xl border p-4 text-left transition-all',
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
                            <span
                                className={cn(
                                    'flex h-9 w-9 items-center justify-center rounded-lg',
                                    TILE,
                                )}
                            >
                                <option.icon size={16} />
                            </span>
                            <p className="text-fg mt-3 text-sm font-semibold">
                                {option.title}
                            </p>
                            <p className="text-fg-muted mt-0.5 text-[12.5px]">
                                {option.tagline}
                            </p>
                            {!compact && (
                                <ul className="mt-3 flex flex-col gap-1.5">
                                    {option.points.map((point) => (
                                        <li
                                            key={point}
                                            className="text-fg-muted flex items-center gap-2 text-[12px]"
                                        >
                                            <CheckIcon
                                                size={11}
                                                className="text-tint-ink"
                                            />
                                            {point}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </button>
                    );
                })}
            </div>

            <label className="mt-5 block">
                <span className="text-fg-muted text-xs font-medium">
                    Nom de la base
                </span>
                <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={80}
                    className={cn(inputClasses, 'mt-1.5')}
                />
            </label>

            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-fg-subtle text-xs">
                    Le moteur ne peut plus être changé après la création.
                </p>
                <Button type="submit" disabled={processing || !name.trim()}>
                    {processing ? 'Création…' : 'Créer la base'}
                </Button>
            </div>
        </form>
    );
}

function ApiSheet({
    open,
    onClose,
    database,
}: {
    open: boolean;
    onClose: () => void;
    database?: ProjectDatabase;
}) {
    const base = useApiBase();
    const uuid = database?.uuid ?? 'UUID_BASE';

    return (
        <Sheet
            open={open}
            onClose={onClose}
            title="Utiliser l’API Database"
            className="max-w-xl"
        >
            <p className="text-fg-muted text-[13px]">
                Toutes les requêtes exigent la clé serveur{' '}
                <code className="text-fg font-mono">sk_live</code>, côté
                serveur.
            </p>
            <CodeBlock
                className="mt-4"
                snippets={[
                    {
                        label: 'Lister',
                        code: `curl ${base}/api/v1/databases/${uuid}/collections/ID/records \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY"`,
                    },
                    {
                        label: 'Insérer',
                        code: `curl -X POST ${base}/api/v1/databases/${uuid}/collections/ID/records \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"data":{"title":"Première tâche","done":false}}'`,
                    },
                    {
                        label: 'Collection',
                        code: `curl -X POST ${base}/api/v1/databases/${uuid}/collections \\
  -H "Authorization: Bearer $CLOUDBASE_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name":"tasks"}'`,
                    },
                ]}
            />
        </Sheet>
    );
}

export default function Databases({
    enabled,
    databases,
    limit,
    quotaBytes,
    access,
}: {
    enabled: boolean;
    databases: ProjectDatabase[];
    limit: number;
    quotaBytes: number;
    access: ServiceAccess;
}) {
    const [activeUuid, setActiveUuid] = useState(databases[0]?.uuid);
    const [creating, setCreating] = useState(false);
    const [apiOpen, setApiOpen] = useState(false);

    const database =
        databases.find((d) => d.uuid === activeUuid) ?? databases[0];
    const canCreate = enabled && databases.length < limit;

    return (
        <ConsoleLayout breadcrumb="Database">
            <Head title="Database" />

            <PageHeader
                icon={<DatabaseIcon size={18} />}
                title="Database"
                badge={
                    <span className="text-fg-subtle flex items-center gap-1.5 text-xs">
                        <StatusDot active={enabled} />
                        {enabled ? 'Actif' : 'Inactif'}
                    </span>
                }
                description={`${databases.length} / ${limit} base${limit > 1 ? 's' : ''} · ${formatBytes(quotaBytes)} par base`}
                actions={
                    <>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setApiOpen(true)}
                        >
                            <CodeIcon size={14} /> API
                        </Button>
                        {databases.length > 0 && canCreate && (
                            <Button size="sm" onClick={() => setCreating(true)}>
                                <PlusIcon size={14} /> Nouvelle base
                            </Button>
                        )}
                    </>
                }
            />

            {!enabled && (
                <div className="mt-8">
                    <ServiceDisabled service={SERVICES.database} />
                </div>
            )}

            {enabled && (
                <div className="mt-8">
                    <AccessRulesCard service="database" access={access} />
                </div>
            )}

            {databases.length === 0
                ? enabled && (
                      <div className="border-line bg-surface shadow-soft mx-auto mt-10 max-w-2xl rounded-2xl border p-6 sm:p-8">
                          <span
                              className={cn(
                                  'flex h-11 w-11 items-center justify-center rounded-xl',
                                  TILE,
                              )}
                          >
                              <DatabaseIcon size={20} />
                          </span>
                          <h2 className="text-fg mt-5 text-lg font-semibold tracking-tight">
                              Créer votre base de données
                          </h2>
                          <p className="text-fg-muted mt-1 text-[13px]">
                              Choisissez le modèle de données adapté à votre
                              application.
                          </p>
                          <div className="mt-6">
                              <CreateDatabaseForm />
                          </div>
                      </div>
                  )
                : database && (
                      <section className="border-line bg-surface mt-8 overflow-hidden rounded-2xl border">
                          {/* Database bar */}
                          <div className="border-line bg-surface-2/50 flex flex-col gap-3 border-b px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                              <div className="flex min-w-0 items-center gap-3">
                                  {databases.length > 1 ? (
                                      <select
                                          value={database.uuid}
                                          onChange={(e) =>
                                              setActiveUuid(e.target.value)
                                          }
                                          className="border-line-strong bg-surface text-fg h-8 rounded-md border px-2 text-[13px] font-medium"
                                          aria-label="Base de données"
                                      >
                                          {databases.map((d) => (
                                              <option
                                                  key={d.uuid}
                                                  value={d.uuid}
                                              >
                                                  {d.name}
                                              </option>
                                          ))}
                                      </select>
                                  ) : (
                                      <span className="text-fg truncate text-sm font-semibold">
                                          {database.name}
                                      </span>
                                  )}
                                  <Badge tone="brand">
                                      {database.engine === 'sqlite'
                                          ? 'SQLite'
                                          : 'Collections'}
                                  </Badge>
                                  <span className="text-fg-subtle hidden items-center gap-1 font-mono text-[11px] md:flex">
                                      {database.uuid}
                                      <CopyButton
                                          value={database.uuid}
                                          className="h-6 w-6 border-0 bg-transparent"
                                      />
                                  </span>
                              </div>
                              <div className="text-fg-subtle flex items-center gap-3 text-[11px]">
                                  <span className="tabular-nums">
                                      {formatBytes(database.used_bytes)} /{' '}
                                      {formatBytes(database.quota_bytes)}
                                  </span>
                                  <ProgressBar
                                      value={percentOf(
                                          database.used_bytes,
                                          database.quota_bytes,
                                      )}
                                      className="h-1 w-28"
                                  />
                                  <span className="hidden sm:inline">
                                      Créée le {formatDate(database.created_at)}
                                  </span>
                                  <DatabaseMenu
                                      key={database.uuid}
                                      database={database}
                                  />
                              </div>
                          </div>

                          {database.engine === 'sqlite' ? (
                              <SqlWorkspace
                                  key={database.uuid}
                                  database={database}
                              />
                          ) : (
                              <CollectionsExplorer
                                  key={database.uuid}
                                  database={database}
                              />
                          )}
                      </section>
                  )}

            <Dialog
                open={creating}
                onClose={() => setCreating(false)}
                title="Nouvelle base de données"
                className="max-w-2xl"
            >
                <div className="pb-5">
                    <CreateDatabaseForm
                        compact
                        onDone={() => setCreating(false)}
                    />
                </div>
            </Dialog>

            <ApiSheet
                open={apiOpen}
                onClose={() => setApiOpen(false)}
                database={database}
            />
        </ConsoleLayout>
    );
}
