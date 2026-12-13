import { PageHeader } from '@/components/console/page-header';
import {
    GlobeIcon,
    GridIcon,
    PlusIcon,
    SettingsIcon,
    XIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyField } from '@/components/ui/copy-button';
import { inputClasses } from '@/components/ui/text-field';
import { ConsoleLayout } from '@/layouts/console-layout';
import { formatDate } from '@/lib/format';
import { TILE } from '@/lib/services';
import { cn } from '@/lib/utils';
import { Head, router, usePage } from '@inertiajs/react';
import {
    useState,
    type FormEvent,
    type KeyboardEvent,
    type ReactNode,
} from 'react';

type Project = {
    uuid: string;
    name: string;
    slug: string;
    plan: string;
    allowed_origins: string[] | null;
    timezone: string;
    created_at: string;
};

/** Supabase-style settings block: label column on the left, fields on the right. */
function SettingsSection({
    title,
    description,
    children,
    footer,
}: {
    title: string;
    description: string;
    children: ReactNode;
    footer?: ReactNode;
}) {
    return (
        <section className="border-line bg-surface overflow-hidden rounded-2xl border">
            <div className="grid gap-6 p-6 lg:grid-cols-[260px_1fr] lg:gap-10">
                <div>
                    <h2 className="text-fg text-sm font-semibold">{title}</h2>
                    <p className="text-fg-muted mt-1 text-[13px] leading-relaxed">
                        {description}
                    </p>
                </div>
                <div className="flex min-w-0 flex-col gap-5">{children}</div>
            </div>
            {footer && (
                <div className="border-line bg-surface-2/50 flex items-center justify-end gap-2 border-t px-6 py-3">
                    {footer}
                </div>
            )}
        </section>
    );
}

function Field({
    label,
    hint,
    children,
}: {
    label: string;
    hint?: ReactNode;
    children: ReactNode;
}) {
    return (
        <label className="block">
            <span className="text-fg-muted text-[13px] font-medium">
                {label}
            </span>
            <div className="mt-1.5">{children}</div>
            {hint && (
                <span className="text-fg-subtle mt-1.5 block text-xs">
                    {hint}
                </span>
            )}
        </label>
    );
}

/** Origins as removable chips with an inline input, like a tag field. */
function OriginsInput({
    value,
    onChange,
}: {
    value: string[];
    onChange: (value: string[]) => void;
}) {
    const [draft, setDraft] = useState('');

    const add = () => {
        const origin = draft.trim().replace(/\/+$/, '');
        if (origin && !value.includes(origin)) onChange([...value, origin]);
        setDraft('');
    };

    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
        } else if (e.key === 'Backspace' && !draft && value.length) {
            onChange(value.slice(0, -1));
        }
    };

    return (
        <div className="border-line-strong bg-surface-2 focus-within:border-fg-subtle focus-within:ring-fg/5 rounded-lg border p-2 focus-within:ring-3">
            <div className="flex flex-wrap gap-1.5">
                {value.map((origin) => (
                    <span
                        key={origin}
                        className="border-line bg-surface text-fg flex h-7 items-center gap-1.5 rounded-md border pr-1 pl-2.5 font-mono text-[12px]"
                    >
                        <GlobeIcon size={12} className="text-tint-ink" />
                        {origin}
                        <button
                            type="button"
                            onClick={() =>
                                onChange(value.filter((o) => o !== origin))
                            }
                            className="text-fg-subtle hover:bg-surface-2 hover:text-fg rounded p-0.5"
                            aria-label={`Retirer ${origin}`}
                        >
                            <XIcon size={12} />
                        </button>
                    </span>
                ))}
                <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={onKeyDown}
                    onBlur={add}
                    placeholder={
                        value.length
                            ? 'Ajouter une origine…'
                            : 'https://monapp.com'
                    }
                    className="text-fg placeholder:text-fg-subtle h-7 min-w-48 flex-1 bg-transparent px-1.5 font-mono text-[12.5px] outline-none"
                />
            </div>
        </div>
    );
}

export default function ProjectSettings({
    project,
    timezones,
    projectLimit,
    projectsCount,
}: {
    project: Project;
    timezones: string[];
    projectLimit: number;
    projectsCount: number;
}) {
    const { projects } = usePage().props;
    const initialOrigins = project.allowed_origins ?? [];
    const [name, setName] = useState(project.name);
    const [slug, setSlug] = useState(project.slug);
    const [timezone, setTimezone] = useState(project.timezone);
    const [origins, setOrigins] = useState<string[]>(initialOrigins);
    const [saving, setSaving] = useState(false);

    const generalDirty =
        name !== project.name ||
        slug !== project.slug ||
        timezone !== project.timezone;
    const originsDirty = origins.join('\n') !== initialOrigins.join('\n');

    const save = (e?: FormEvent) => {
        e?.preventDefault();
        router.patch(
            `/dashboard/projects/${project.uuid}`,
            { name, slug, timezone, allowed_origins: origins.join('\n') },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
            },
        );
    };

    const resetGeneral = () => {
        setName(project.name);
        setSlug(project.slug);
        setTimezone(project.timezone);
    };

    return (
        <ConsoleLayout breadcrumb="Paramètres du projet">
            <Head title="Paramètres du projet" />

            <PageHeader
                icon={<SettingsIcon size={18} />}
                title="Paramètres du projet"
                description="Identité, accès navigateur et projets de votre compte."
            />

            <form onSubmit={save} className="mt-10 flex flex-col gap-6">
                <SettingsSection
                    title="Général"
                    description="Le nom s’affiche dans la console. L’identifiant sert à repérer le projet ; la référence ne change jamais."
                    footer={
                        <>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={resetGeneral}
                                disabled={!generalDirty || saving}
                            >
                                Annuler
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={!generalDirty || saving}
                            >
                                {saving ? 'Enregistrement…' : 'Enregistrer'}
                            </Button>
                        </>
                    }
                >
                    <Field label="Nom du projet">
                        <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            maxLength={80}
                            className={inputClasses}
                        />
                    </Field>
                    <Field
                        label="Identifiant"
                        hint="Lettres minuscules, chiffres et tirets."
                    >
                        <div className="flex">
                            <span className="border-line-strong bg-surface-3 text-fg-subtle flex items-center rounded-l-lg border border-r-0 px-3 font-mono text-[12.5px]">
                                cloudbase/
                            </span>
                            <input
                                value={slug}
                                onChange={(e) =>
                                    setSlug(
                                        e.target.value
                                            .toLowerCase()
                                            .replace(/[^a-z0-9_-]/g, '-'),
                                    )
                                }
                                required
                                maxLength={80}
                                className={cn(
                                    inputClasses,
                                    'rounded-l-none font-mono',
                                )}
                            />
                        </div>
                    </Field>
                    <Field
                        label="Fuseau horaire"
                        hint="Les fonctions planifiées lisent leur expression cron à cette heure-là, changements d’heure compris."
                    >
                        <select
                            value={timezone}
                            onChange={(e) => setTimezone(e.target.value)}
                            className={inputClasses}
                        >
                            {timezones.map((zone) => (
                                <option key={zone} value={zone}>
                                    {zone.replaceAll('_', ' ')}
                                </option>
                            ))}
                        </select>
                    </Field>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <Field label="Référence du projet">
                            <CopyField value={project.uuid} />
                        </Field>
                        <div>
                            <span className="text-fg-muted text-[13px] font-medium">
                                Offre
                            </span>
                            <div className="text-fg-muted mt-1.5 flex h-9 items-center gap-2 text-[13px]">
                                <Badge tone="brand">
                                    {project.plan === 'free'
                                        ? 'Gratuit'
                                        : project.plan}
                                </Badge>
                                créé le {formatDate(project.created_at)}
                            </div>
                        </div>
                    </div>
                </SettingsSection>

                <SettingsSection
                    title="Origines autorisées (CORS)"
                    description="Domaines autorisés à appeler l’API depuis un navigateur avec la clé projet. Laissez vide pour les apps mobiles."
                    footer={
                        <>
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setOrigins(initialOrigins)}
                                disabled={!originsDirty || saving}
                            >
                                Annuler
                            </Button>
                            <Button
                                type="submit"
                                size="sm"
                                disabled={!originsDirty || saving}
                            >
                                {saving ? 'Enregistrement…' : 'Enregistrer'}
                            </Button>
                        </>
                    }
                >
                    <Field
                        label="Origines"
                        hint="Entrée ou virgule pour ajouter. Exemple : http://localhost:3000"
                    >
                        <OriginsInput value={origins} onChange={setOrigins} />
                    </Field>
                </SettingsSection>
            </form>

            <div className="mt-6">
                <SettingsSection
                    title="Projets"
                    description={`${projectsCount} / ${projectLimit} projet${projectLimit > 1 ? 's' : ''} sur votre offre. Changer de projet change tout l’espace de travail.`}
                    footer={
                        <ButtonLink
                            href="/projects"
                            variant="secondary"
                            size="sm"
                        >
                            <GridIcon size={14} /> Tous les projets
                        </ButtonLink>
                    }
                >
                    <ul className="divide-line border-line divide-y overflow-hidden rounded-xl border">
                        {projects.map((item) => {
                            const current = item.uuid === project.uuid;

                            return (
                                <li
                                    key={item.uuid}
                                    className="flex items-center gap-3 px-4 py-3"
                                >
                                    <span
                                        className={cn(
                                            'flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold',
                                            TILE,
                                        )}
                                    >
                                        {item.name.charAt(0).toUpperCase()}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-fg truncate text-[13px] font-medium">
                                            {item.name}
                                        </p>
                                        <p className="text-fg-subtle truncate font-mono text-[11px]">
                                            {item.slug}
                                        </p>
                                    </div>
                                    {current ? (
                                        <Badge tone="success" dot>
                                            Actif
                                        </Badge>
                                    ) : (
                                        <Button
                                            size="xs"
                                            variant="secondary"
                                            onClick={() =>
                                                router.patch(
                                                    `/dashboard/projects/${item.uuid}/select`,
                                                )
                                            }
                                        >
                                            Ouvrir
                                        </Button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                    {projectsCount < projectLimit && (
                        <ButtonLink
                            href="/projects"
                            variant="ghost"
                            size="sm"
                            className="self-start"
                        >
                            <PlusIcon size={14} /> Nouveau projet
                        </ButtonLink>
                    )}
                </SettingsSection>
            </div>
        </ConsoleLayout>
    );
}
