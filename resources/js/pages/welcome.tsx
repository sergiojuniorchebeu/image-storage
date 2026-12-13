import { GridBackdrop, PatternBackdrop } from '@/components/backdrop';
import { ConsolePreview } from '@/components/console-preview';
import {
    CheckIcon,
    CodeIcon,
    CopyIcon,
    DatabaseIcon,
    FileIcon,
    GlobeIcon,
    ImageIcon,
    KeyIcon,
    LockIcon,
    PlusIcon,
    ShieldIcon,
    StorageIcon,
    UploadIcon,
} from '@/components/icons';
import { Reveal } from '@/components/reveal';
import { StackOrbit } from '@/components/stack-orbit';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { CodeBlock } from '@/components/ui/code-block';
import { useApiBase } from '@/lib/api';
import { MarketingLayout } from '@/layouts/marketing-layout';
import { TILE } from '@/lib/services';
import { cn } from '@/lib/utils';
import { Head, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/** The four steps; the snippets use this instance's real URL, as the docs do. */
function steps(base: string) {
    return [
        {
            title: 'Configurez votre projet',
            description:
                'Un projet gratuit est créé à l’inscription. Copiez l’URL et la clé projet depuis la console : deux lignes dans le .env de votre app.',
            snippet: {
                label: '.env',
                code: `CLOUDBASE_URL=${base}
CLOUDBASE_PROJECT_KEY=pk_live_…`,
            },
        },
        {
            title: 'Connectez vos utilisateurs',
            description:
                'E-mail et mot de passe, code par e-mail, Google, GitHub ou passkeys : activez les méthodes voulues, le SDK garde la session.',
            snippet: {
                label: 'main.dart',
                code: `final cloudbase = CloudbaseClient.fromEnvironment(); // URL + clé projet du .env

await cloudbase.requestOtp(email: 'ada@example.com');
final session = await cloudbase.verifyOtp(
  email: 'ada@example.com',
  code: '482913',
);`,
            },
        },
        {
            title: 'Stockez et écoutez vos données',
            description:
                'Envoyez un fichier, rangez son URL dans un document, et laissez l’écran se mettre à jour tout seul : les changements arrivent en temps réel.',
            snippet: {
                label: 'main.dart',
                code: `final photo = await cloudbase.storage.upload(bytes: bytes, filename: 'avatar.png');
await cloudbase.collection('profils').add({'avatar': photo['url']});

// La liste se met à jour à chaque changement, filtrée par les règles.
cloudbase.collection('messages').snapshots().listen(afficher);`,
            },
        },
        {
            title: 'Ajoutez votre logique serveur',
            description:
                'Une fonction TypeScript pour ce qui ne doit pas vivre dans l’app : paiements, e-mails, webhooks. Appelée en HTTP, sur un événement ou à heure fixe.',
            snippet: {
                label: 'bienvenue.ts · auth.user.created',
                code: `export default async (_req: Request, ctx: Context) => {
    const { user } = ctx.event;

    await ctx.admin.collection('profils').add({ plan: 'gratuit' }, { owner: user.uid });
    await envoyerBienvenue(user.email, Deno.env.get('RESEND_API_KEY'));
};`,
            },
        },
    ];
}

/** Runs `tick` on an interval, but only while the element is on screen. */
function useVisibleInterval(tick: () => void, ms: number) {
    const ref = useRef<HTMLDivElement>(null);
    const tickRef = useRef(tick);
    tickRef.current = tick;

    useEffect(() => {
        const el = ref.current;
        if (
            !el ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        )
            return;

        let timer: ReturnType<typeof setInterval> | undefined;
        const observer = new IntersectionObserver(([entry]) => {
            clearInterval(timer);
            if (entry.isIntersecting)
                timer = setInterval(() => tickRef.current(), ms);
        });
        observer.observe(el);

        return () => {
            clearInterval(timer);
            observer.disconnect();
        };
    }, [ms]);

    return ref;
}

function StorageVisual() {
    const [progress, setProgress] = useState(0);
    const ref = useVisibleInterval(
        () => setProgress((p) => (p >= 100 ? 0 : p + 4)),
        90,
    );
    const done = progress >= 100;

    return (
        <div
            ref={ref}
            className="flex h-full flex-col justify-center gap-2.5 p-5"
        >
            {[
                { name: 'hero.webp', size: '412 Ko', icon: ImageIcon },
                { name: 'facture-0042.pdf', size: '1,2 Mo', icon: FileIcon },
            ].map((file) => (
                <div
                    key={file.name}
                    className="border-line bg-surface shadow-soft flex items-center gap-3 rounded-xl border px-3 py-2.5"
                >
                    <span
                        className={cn(
                            'flex h-7 w-7 items-center justify-center rounded-lg',
                            TILE,
                        )}
                    >
                        <file.icon size={13} />
                    </span>
                    <span className="text-fg flex-1 truncate text-xs font-medium">
                        {file.name}
                    </span>
                    <span className="text-fg-subtle text-[11px]">
                        {file.size}
                    </span>
                    <CheckIcon size={13} className="text-success" />
                </div>
            ))}
            <div className="border-line-strong bg-surface/60 rounded-xl border border-dashed px-3 py-2.5">
                <div className="flex items-center gap-3">
                    <span
                        className={cn(
                            'flex h-7 w-7 items-center justify-center rounded-lg',
                            done ? TILE : 'bg-surface-3 text-fg-muted',
                        )}
                    >
                        {done ? (
                            <CheckIcon size={13} />
                        ) : (
                            <UploadIcon size={13} />
                        )}
                    </span>
                    <span className="text-fg flex-1 truncate text-xs font-medium">
                        avatar.png
                    </span>
                    <span className="text-fg-subtle font-mono text-[11px] tabular-nums">
                        {Math.min(progress, 100)}%
                    </span>
                </div>
                <div className="bg-surface-3 mt-2 h-1 overflow-hidden rounded-full">
                    <div
                        className="bg-fg h-full rounded-full transition-[width] duration-100"
                        style={{ width: `${progress}%` }}
                    />
                </div>
            </div>
        </div>
    );
}

function AuthVisual() {
    const code = '482913';
    const [typed, setTyped] = useState(0);
    const ref = useVisibleInterval(
        () => setTyped((t) => (t >= code.length + 4 ? 0 : t + 1)),
        380,
    );
    const verified = typed >= code.length;

    return (
        <div
            ref={ref}
            className="flex h-full flex-col items-center justify-center gap-4 p-5"
        >
            <div className="flex gap-1.5">
                {code.split('').map((digit, index) => (
                    <span
                        key={index}
                        className={cn(
                            'bg-surface flex h-11 w-9 items-center justify-center rounded-lg border font-mono text-base font-semibold transition-all duration-200',
                            index < typed
                                ? 'border-line-strong text-fg'
                                : 'border-line text-transparent',
                            index === typed &&
                                !verified &&
                                'border-fg/40 ring-fg/5 ring-3',
                        )}
                    >
                        {index < typed ? (
                            digit
                        ) : index === typed ? (
                            <span className="animate-caret bg-fg h-4 w-px" />
                        ) : (
                            '·'
                        )}
                    </span>
                ))}
            </div>
            <span
                className={cn(
                    'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all duration-300',
                    verified
                        ? 'translate-y-0 opacity-100'
                        : 'translate-y-1 opacity-0',
                    TILE,
                )}
            >
                <CheckIcon size={12} /> Session ouverte
            </span>
        </div>
    );
}

const records = [
    { title: 'Acheter du café', done: true },
    { title: 'Brancher Cloudbase', done: false },
    { title: 'Livrer le MVP', done: false },
    { title: 'Inviter les testeurs', done: false },
    { title: 'Fêter ça', done: false },
];

function DatabaseVisual() {
    const [head, setHead] = useState(3);
    const ref = useVisibleInterval(() => setHead((h) => h + 1), 1800);
    const visible = [0, 1, 2].map((offset) => ({
        key: head - offset,
        ...records[(head - offset + records.length * 10) % records.length],
    }));

    return (
        <div
            ref={ref}
            className="flex h-full flex-col justify-center gap-2 p-5 font-mono text-[11px]"
        >
            {visible.map((record, index) => (
                <div
                    key={record.key}
                    className={cn(
                        'border-line bg-surface shadow-soft flex items-center gap-2 rounded-lg border px-3 py-2',
                        index === 0 && 'animate-fade-in-up',
                    )}
                    style={{ opacity: 1 - index * 0.25 }}
                >
                    <span className="text-fg-subtle">{'{'}</span>
                    <span className="text-code-keyword">title</span>
                    <span className="text-code-string truncate">
                        “{record.title}”
                    </span>
                    <span className="text-code-number ml-auto">
                        {String(record.done)}
                    </span>
                    <span className="text-fg-subtle">{'}'}</span>
                </div>
            ))}
        </div>
    );
}

function KeysVisual() {
    return (
        <div className="flex h-full flex-col justify-center gap-2.5 p-5 font-mono text-[11px]">
            <div className="border-line bg-surface shadow-soft flex items-center gap-2.5 rounded-lg border px-3 py-2.5">
                <GlobeIcon size={13} className="text-tint-ink" />
                <span className="text-fg-muted flex-1">pk_live_8fK2mQ…</span>
                <CopyIcon size={12} className="text-fg-subtle" />
            </div>
            <div className="border-line bg-surface shadow-soft flex items-center gap-2.5 rounded-lg border px-3 py-2.5">
                <LockIcon size={13} className="text-tint-ink" />
                <span className="relative flex-1 overflow-hidden">
                    <span className="block transition-all duration-500 group-hover:-translate-y-full group-hover:opacity-0">
                        sk_live_••••••••••
                    </span>
                    <span className="text-fg-muted absolute inset-0 translate-y-full opacity-0 transition-all duration-500 group-hover:translate-y-0 group-hover:opacity-100">
                        database.read · back-office
                    </span>
                </span>
                <CopyIcon size={12} className="text-fg-subtle" />
            </div>
            <div className="border-line bg-surface shadow-soft flex items-center gap-2.5 rounded-lg border px-3 py-2.5">
                <ShieldIcon size={13} className="text-tint-ink" />
                <span className="text-fg-muted flex-1 truncate">
                    resource.owner == auth.uid
                </span>
            </div>
        </div>
    );
}

const triggers = [
    { when: 'POST /paiement', what: 'appel HTTP' },
    { when: 'auth.user.created', what: 'e-mail de bienvenue' },
    { when: 'storage.file.uploaded', what: 'miniature' },
    { when: 'cron 0 8 * * 1', what: 'rapport du lundi' },
];

function FunctionsVisual() {
    const [active, setActive] = useState(0);
    const ref = useVisibleInterval(
        () => setActive((a) => (a + 1) % triggers.length),
        1600,
    );

    return (
        <div
            ref={ref}
            className="flex h-full flex-col justify-center gap-2 p-5 font-mono text-[11px]"
        >
            {triggers.map((trigger, index) => (
                <div
                    key={trigger.when}
                    className={cn(
                        'border-line bg-surface flex items-center gap-2 rounded-lg border px-3 py-2 transition-all duration-300',
                        index === active
                            ? 'border-line-strong shadow-soft'
                            : 'opacity-50',
                    )}
                >
                    <span
                        className={cn(
                            'h-1.5 w-1.5 shrink-0 rounded-full transition-colors',
                            index === active ? 'bg-success' : 'bg-line-strong',
                        )}
                    />
                    <span className="text-fg truncate">{trigger.when}</span>
                    <span className="text-fg-subtle ml-auto shrink-0 truncate">
                        {trigger.what}
                    </span>
                </div>
            ))}
        </div>
    );
}

function FeatureCard({
    icon,
    title,
    description,
    visual,
    badge,
    className,
    delay = 0,
}: {
    icon: ReactNode;
    title: string;
    description: string;
    visual: ReactNode;
    badge?: ReactNode;
    className?: string;
    delay?: number;
}) {
    return (
        <Reveal delay={delay} className={className}>
            <div className="group hover-lift border-line bg-surface flex h-full flex-col rounded-3xl border p-2">
                <div className="bg-surface-2 relative h-52 overflow-hidden rounded-[18px]">
                    <div
                        aria-hidden="true"
                        className="bg-grid mask-fade-center absolute inset-0 opacity-70"
                    />
                    <div className="relative h-full">{visual}</div>
                </div>
                <div className="flex flex-1 flex-col px-4 pt-5 pb-4">
                    <div className="flex items-center gap-2.5">
                        <span
                            className={cn(
                                'flex h-7 w-7 items-center justify-center rounded-lg',
                                TILE,
                            )}
                        >
                            {icon}
                        </span>
                        <h3 className="text-fg text-[15px] font-semibold">
                            {title}
                        </h3>
                        {badge}
                    </div>
                    <p className="text-fg-muted mt-2.5 text-sm leading-relaxed">
                        {description}
                    </p>
                </div>
            </div>
        </Reveal>
    );
}

function SectionHeading({
    eyebrow,
    title,
    description,
    center,
}: {
    eyebrow: string;
    title: string;
    description?: string;
    center?: boolean;
}) {
    return (
        <Reveal className={cn('max-w-2xl', center && 'mx-auto text-center')}>
            <p className="text-fg-subtle inline-flex items-center gap-2 text-[13px] font-medium">
                <span className="bg-line-strong h-px w-6" />
                {eyebrow}
            </p>
            <h2 className="text-fg mt-4 text-3xl font-semibold tracking-[-0.025em] sm:text-[2.6rem] sm:leading-[1.1]">
                {title}
            </h2>
            {description && (
                <p className="text-fg-muted mt-4 text-base leading-relaxed">
                    {description}
                </p>
            )}
        </Reveal>
    );
}

const STEP_DURATION = 7000;

function Workflow() {
    const base = useApiBase();
    const items = steps(base);
    const [active, setActive] = useState(0);
    const [paused, setPaused] = useState(false);

    useEffect(() => {
        if (
            paused ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        )
            return;
        const timer = setTimeout(
            () => setActive((a) => (a + 1) % items.length),
            STEP_DURATION,
        );

        return () => clearTimeout(timer);
    }, [active, paused]);

    return (
        <div
            className="mt-14 grid items-start gap-8 lg:grid-cols-[0.9fr_1.1fr]"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
        >
            <ol className="flex flex-col gap-2">
                {items.map((step, index) => {
                    const isActive = index === active;

                    return (
                        <li key={step.title}>
                            <button
                                type="button"
                                onClick={() => setActive(index)}
                                className={cn(
                                    'relative w-full overflow-hidden rounded-2xl border p-5 text-left transition-all duration-300',
                                    isActive
                                        ? 'border-line-strong bg-surface shadow-soft'
                                        : 'hover:bg-surface/60 border-transparent',
                                )}
                            >
                                <div className="flex items-start gap-4">
                                    <span
                                        className={cn(
                                            'w-10 shrink-0 font-mono text-2xl leading-none font-semibold tracking-tight tabular-nums transition-colors',
                                            isActive
                                                ? 'text-brand'
                                                : 'text-line-strong',
                                        )}
                                    >
                                        {String(index + 1).padStart(2, '0')}
                                    </span>
                                    <div>
                                        <h3
                                            className={cn(
                                                'font-semibold transition-colors',
                                                isActive
                                                    ? 'text-fg'
                                                    : 'text-fg-muted',
                                            )}
                                        >
                                            {step.title}
                                        </h3>
                                        <div
                                            className={cn(
                                                'grid transition-all duration-300',
                                                isActive
                                                    ? 'mt-1.5 grid-rows-[1fr] opacity-100'
                                                    : 'grid-rows-[0fr] opacity-0',
                                            )}
                                        >
                                            <p className="text-fg-muted overflow-hidden text-sm leading-relaxed">
                                                {step.description}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                {isActive && (
                                    <span className="bg-line absolute inset-x-5 bottom-0 h-0.5 overflow-hidden rounded-full">
                                        <span
                                            key={`${active}-${paused}`}
                                            className="bg-fg/50 block h-full origin-left"
                                            style={{
                                                animation: paused
                                                    ? 'none'
                                                    : `step-progress ${STEP_DURATION}ms linear forwards`,
                                                transform: paused
                                                    ? 'scaleX(1)'
                                                    : undefined,
                                            }}
                                        />
                                    </span>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ol>
            <div key={active} className="animate-fade-in-up">
                <CodeBlock
                    className="shadow-elevated"
                    snippets={[items[active].snippet]}
                />
            </div>
        </div>
    );
}

export default function Welcome() {
    const { auth } = usePage().props;
    const primaryHref = auth.user
        ? auth.user.role === 'admin'
            ? '/admin'
            : '/dashboard'
        : '/register';

    return (
        <MarketingLayout>
            <Head title="Le backend de votre app, sans le serveur" />

            {/* Hero */}
            <section className="relative -mt-20 overflow-hidden pt-20">
                <GridBackdrop spotlight />
                <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-20 text-center sm:px-6 sm:pt-24">
                    <h1 className="text-fg mx-auto max-w-4xl text-4xl font-semibold tracking-[-0.035em] sm:text-6xl lg:text-7xl">
                        Le backend de votre app,
                        <br />
                        <span className="text-fg-subtle">sans le serveur.</span>
                    </h1>
                    <p className="text-fg-muted mx-auto mt-6 max-w-2xl text-base leading-relaxed sm:text-lg">
                        Authentication, base de données en temps réel, Storage et
                        Fonctions dans un seul projet. Une clé dans le .env de
                        votre app, des règles de sécurité pour le reste. Lancez
                        votre MVP aujourd’hui.
                    </p>

                    <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                        <ButtonLink
                            href={primaryHref}
                            size="lg"
                            className="w-full sm:w-auto"
                        >
                            {auth.user
                                ? 'Ouvrir la console'
                                : 'Commencer gratuitement'}
                        </ButtonLink>
                        <ButtonLink
                            href="/docs"
                            variant="secondary"
                            size="lg"
                            className="w-full sm:w-auto"
                        >
                            Lire la documentation
                        </ButtonLink>
                    </div>

                    <ConsolePreview />
                </div>
            </section>

            {/* Stacks */}
            <section className="relative overflow-hidden">
                <PatternBackdrop
                    pattern="dots"
                    fade="center"
                    className="lg:left-1/2"
                />
                <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
                    <div className="grid items-center gap-12 lg:grid-cols-2">
                        <div>
                            <SectionHeading
                                eyebrow="Intégrations"
                                title="Branchez la stack que vous aimez déjà."
                                description="Un SDK Flutter complet, un client PHP pour l’authentification, et une API REST que n’importe quel langage peut appeler en quelques lignes."
                            />
                            <Reveal delay={100}>
                                <ul className="text-fg-muted mt-8 flex flex-col gap-3 text-sm">
                                    {[
                                        'SDK Flutter cloudbase_sdk : auth, base temps réel, storage, fonctions',
                                        'Client PHP / Laravel pour l’authentification',
                                        'API REST JSON et flux temps réel (SSE) pour tout le reste',
                                    ].map((item) => (
                                        <li
                                            key={item}
                                            className="flex items-center gap-3"
                                        >
                                            <span
                                                className={cn(
                                                    'flex h-5 w-5 items-center justify-center rounded-full',
                                                    TILE,
                                                )}
                                            >
                                                <CheckIcon
                                                    size={11}
                                                    strokeWidth={2.5}
                                                />
                                            </span>
                                            {item}
                                        </li>
                                    ))}
                                </ul>
                            </Reveal>
                        </div>
                        <Reveal delay={150}>
                            <StackOrbit />
                        </Reveal>
                    </div>
                </div>
            </section>

            {/* Product */}
            <section
                id="produit"
                className="relative scroll-mt-24 overflow-hidden"
            >
                <PatternBackdrop pattern="grid" fade="top" />
                <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
                    <SectionHeading
                        eyebrow="Produit"
                        title="Tout ce dont votre app a besoin. Rien de plus."
                        description="Chaque service s’active à la demande dans le projet, obéit aux mêmes règles de sécurité et se pilote depuis une seule console."
                    />

                    <div className="mt-14 grid gap-4 md:grid-cols-6">
                        <FeatureCard
                            className="md:col-span-3"
                            icon={<StorageIcon size={14} />}
                            title="Storage"
                            description="Envoyez images et PDF, recevez une URL publique prête pour Image.network() ou une balise <img>. Chaque fichier appartient à son auteur."
                            visual={<StorageVisual />}
                        />
                        <FeatureCard
                            className="md:col-span-3"
                            delay={80}
                            icon={<ShieldIcon size={14} />}
                            title="Authentication"
                            description="E-mail et mot de passe, code par e-mail, Google, GitHub et passkeys. Des rôles pour chaque utilisateur, lus par vos règles."
                            visual={<AuthVisual />}
                        />
                        <FeatureCard
                            className="md:col-span-2"
                            icon={<DatabaseIcon size={14} />}
                            title="Database"
                            description="Collections JSON ou vraies tables SQL, au choix. Les changements arrivent en temps réel dans l’app."
                            visual={<DatabaseVisual />}
                        />
                        <FeatureCard
                            className="md:col-span-2"
                            delay={80}
                            icon={<KeyIcon size={14} />}
                            title="Règles et clés"
                            description="Une clé projet dans l’app, des règles de sécurité pour le reste, des clés serveur aux droits limités pour vos back-ends."
                            visual={<KeysVisual />}
                        />
                        <FeatureCard
                            className="md:col-span-2"
                            delay={160}
                            icon={<CodeIcon size={14} />}
                            title="Fonctions"
                            description="Du TypeScript côté serveur, appelé en HTTP, sur un événement ou à heure fixe, avec vos secrets."
                            visual={<FunctionsVisual />}
                        />
                    </div>
                </div>
            </section>

            {/* Workflow */}
            <section
                id="workflow"
                className="border-line bg-surface-2/50 relative scroll-mt-24 overflow-hidden border-y"
            >
                <PatternBackdrop pattern="hatch" fade="edges" />
                <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
                    <SectionHeading
                        eyebrow="Workflow"
                        title="De zéro à la production en quatre étapes."
                        description="Le même parcours que les grands BaaS, sans la complexité : un projet, des services, des clés."
                    />
                    <Workflow />
                </div>
            </section>

            {/* Pricing */}
            <section
                id="tarifs"
                className="relative scroll-mt-24 overflow-hidden"
            >
                <PatternBackdrop pattern="grid" fade="bottom" />
                <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
                    <SectionHeading
                        center
                        eyebrow="Tarifs"
                        title="Commencez gratuitement."
                        description="Un projet complet pour prototyper et lancer, sans carte bancaire."
                    />

                    <div className="mx-auto mt-14 grid max-w-4xl gap-4 md:grid-cols-[1.15fr_1fr]">
                        <Reveal>
                            <div className="hover-lift border-line-strong bg-surface shadow-soft relative h-full rounded-3xl border p-8">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-fg font-semibold">
                                        Gratuit
                                    </h3>
                                    <Badge tone="success" dot>
                                        Disponible
                                    </Badge>
                                </div>
                                <p className="mt-6 flex items-baseline gap-1.5">
                                    <span className="text-fg text-5xl font-semibold tracking-tight">
                                        0 €
                                    </span>
                                    <span className="text-fg-subtle text-sm">
                                        / mois
                                    </span>
                                </p>
                                <ul className="text-fg-muted mt-8 flex flex-col gap-3.5 text-sm">
                                    {[
                                        '1 projet',
                                        '5 Mo de stockage (images et PDF)',
                                        '1 base de 1 Mo, collections ou SQL, en temps réel',
                                        'Authentication : e-mail, code, Google, GitHub, passkeys',
                                        '10 fonctions, déclencheurs et cron',
                                        'Règles de sécurité, rôles et clés serveur',
                                    ].map((item) => (
                                        <li
                                            key={item}
                                            className="flex items-center gap-3"
                                        >
                                            <span
                                                className={cn(
                                                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                                                    TILE,
                                                )}
                                            >
                                                <CheckIcon
                                                    size={11}
                                                    strokeWidth={2.5}
                                                />
                                            </span>
                                            {item}
                                        </li>
                                    ))}
                                </ul>
                                <ButtonLink
                                    href={primaryHref}
                                    size="lg"
                                    className="mt-10 w-full"
                                >
                                    {auth.user
                                        ? 'Ouvrir la console'
                                        : 'Créer un compte'}
                                </ButtonLink>
                            </div>
                        </Reveal>
                        <Reveal delay={100}>
                            <div className="border-line-strong relative h-full overflow-hidden rounded-3xl border border-dashed p-8">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-fg-muted font-semibold">
                                        Pro
                                    </h3>
                                    <Badge>Bientôt</Badge>
                                </div>
                                <p className="text-fg-subtle/50 mt-6 text-5xl font-semibold tracking-tight">
                                    —
                                </p>
                                <ul className="text-fg-subtle mt-8 flex flex-col gap-3.5 text-sm">
                                    {[
                                        'Quotas étendus',
                                        'Projets multiples',
                                        'Notifications push',
                                        'Support prioritaire',
                                    ].map((item) => (
                                        <li
                                            key={item}
                                            className="flex items-center gap-3"
                                        >
                                            <span className="border-line-strong flex h-5 w-5 shrink-0 items-center justify-center rounded-full border">
                                                <PlusIcon size={10} />
                                            </span>
                                            {item}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </Reveal>
                    </div>
                </div>
            </section>
        </MarketingLayout>
    );
}
