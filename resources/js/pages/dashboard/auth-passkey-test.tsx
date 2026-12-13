import { PageHeader } from '@/components/console/page-header';
import {
    AlertIcon,
    ChevronRightIcon,
    CheckIcon,
    FingerprintIcon,
    KeyIcon,
    PlusIcon,
    UsersIcon,
    XIcon,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyField } from '@/components/ui/copy-button';
import { Segmented } from '@/components/ui/segmented';
import { inputClasses } from '@/components/ui/text-field';
import { ConsoleLayout } from '@/layouts/console-layout';
import { formatDateTime } from '@/lib/format';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import {
    credentialToJson,
    toCreationOptions,
    toRequestOptions,
} from '@/lib/webauthn';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { useEffect, useState, type ReactNode } from 'react';

type Settings = {
    rp_id: string | null;
    origins: string[];
    allow_signup: boolean;
    require_email_verification: boolean;
};
type Flow = 'signup' | 'login' | 'add';
type LogEntry = { id: number; ok: boolean; label: string; detail?: string };
type Session = {
    access_token: string;
    expires_at?: string;
    user: { email: string; uuid: string };
};
type Json = Record<string, unknown>;

class ApiError extends Error {
    constructor(
        message: string,
        public code?: string,
    ) {
        super(message);
    }
}

function Check({
    ok,
    label,
    children,
}: {
    ok: boolean;
    label: string;
    children?: ReactNode;
}) {
    return (
        <li className="flex gap-3 py-2.5">
            <span
                className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                    ok
                        ? 'bg-success-soft text-success'
                        : 'bg-warning-soft text-warning',
                )}
            >
                {ok ? (
                    <CheckIcon size={11} strokeWidth={2.5} />
                ) : (
                    <AlertIcon size={11} />
                )}
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-fg text-[13px]">{label}</p>
                {!ok && children && (
                    <div className="text-fg-muted mt-1 text-xs">{children}</div>
                )}
            </div>
        </li>
    );
}

export default function PasskeyTest({
    serviceEnabled,
    passkeyEnabled,
    settings,
    allowedOrigins,
    debugCodes,
}: {
    serviceEnabled: boolean;
    passkeyEnabled: boolean;
    settings: Settings;
    allowedOrigins: string[];
    debugCodes: boolean;
}) {
    const { project } = usePage().props;
    const storageKey = `cloudbase-passkey-test-key:${project?.uuid ?? ''}`;

    const [env, setEnv] = useState({ host: '', origin: '', supported: false });
    const [publicKey, setPublicKey] = useState('');
    const [flow, setFlow] = useState<Flow>(
        settings.allow_signup ? 'signup' : 'login',
    );
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [pendingSignup, setPendingSignup] = useState<{
        challenge_id: string;
        options: Json;
        verification_required: boolean;
    } | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [busy, setBusy] = useState(false);
    const [log, setLog] = useState<LogEntry[]>([]);
    const [fixing, setFixing] = useState(false);

    useEffect(() => {
        setEnv({
            host: window.location.hostname,
            origin: window.location.origin,
            supported: typeof window.PublicKeyCredential !== 'undefined',
        });
        try {
            setPublicKey(sessionStorage.getItem(storageKey) ?? '');
        } catch {
            // Storage blocked: the key just has to be pasted again.
        }
    }, [storageKey]);

    const rememberKey = (value: string) => {
        setPublicKey(value);
        try {
            sessionStorage.setItem(storageKey, value);
        } catch {
            // Ignore.
        }
    };

    const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(env.host);
    const domainOk =
        !!settings.rp_id &&
        (env.host === settings.rp_id ||
            env.host.endsWith(`.${settings.rp_id}`));
    const originOk = allowedOrigins.includes(env.origin);
    const keyOk = publicKey.startsWith('pk_live_');
    const ready =
        serviceEnabled &&
        passkeyEnabled &&
        domainOk &&
        originOk &&
        env.supported &&
        keyOk;

    const push = (ok: boolean, label: string, detail?: unknown) =>
        setLog((current) => [
            {
                id: Date.now() + Math.random(),
                ok,
                label,
                detail:
                    detail === undefined
                        ? undefined
                        : JSON.stringify(detail, null, 2),
            },
            ...current,
        ]);

    const api = async (
        path: string,
        body?: Json,
        token?: string,
    ): Promise<Json> => {
        const response = await fetch(`/api/v1/auth/${path}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
                'X-Project-Key': publicKey,
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(body ?? {}),
        });
        const payload = (await response.json().catch(() => ({}))) as Json;
        if (!response.ok)
            throw new ApiError(
                typeof payload.message === 'string'
                    ? payload.message
                    : `Erreur ${response.status}`,
                payload.code as string | undefined,
            );

        return payload;
    };

    const run = async (label: string, task: () => Promise<void>) => {
        setBusy(true);
        try {
            await task();
        } catch (error) {
            const message =
                error instanceof DOMException
                    ? `Navigateur : ${error.name} — ${error.message}`
                    : error instanceof ApiError
                      ? `${error.message}${error.code ? ` (${error.code})` : ''}`
                      : String(error);
            push(false, `${label} : échec`, message);
            toast.error(`${label} : échec`, { description: message });
        } finally {
            setBusy(false);
        }
    };

    const startSignup = () =>
        run('Inscription', async () => {
            const payload = await api('passkeys/signup/options', { email });
            const data = payload.data as {
                challenge_id: string;
                options: Json;
                verification_required: boolean;
            };
            push(true, 'Options d’inscription reçues', data.options);
            setPendingSignup(data);
            const debugCode =
                typeof payload.debug_code === 'string'
                    ? payload.debug_code
                    : null;
            if (debugCode) {
                setCode(debugCode);
                push(true, `Code de vérification (local) : ${debugCode}`);
            } else if (data.verification_required) {
                push(true, `Code envoyé à ${email}`);
            }
        });

    const finishSignup = () =>
        run('Inscription', async () => {
            if (!pendingSignup) return;
            const credential = (await navigator.credentials.create({
                publicKey: toCreationOptions(pendingSignup.options),
            })) as PublicKeyCredential;
            push(
                true,
                'Passkey créée par l’appareil',
                credentialToJson(credential),
            );
            const payload = await api('passkeys/signup', {
                challenge_id: pendingSignup.challenge_id,
                credential: credentialToJson(credential),
                code: pendingSignup.verification_required ? code : undefined,
                name: 'Passkey de test',
            });
            setSession(payload.data as Session);
            setPendingSignup(null);
            push(true, 'Compte créé et session ouverte', payload.data);
            toast.success('Inscription par passkey réussie');
        });

    const login = () =>
        run('Connexion', async () => {
            const payload = await api(
                'passkeys/login/options',
                email ? { email } : {},
            );
            const data = payload.data as {
                challenge_id: string;
                options: Json;
            };
            push(true, 'Options de connexion reçues', data.options);
            const credential = (await navigator.credentials.get({
                publicKey: toRequestOptions(data.options),
            })) as PublicKeyCredential;
            const result = await api('passkeys/login', {
                challenge_id: data.challenge_id,
                credential: credentialToJson(credential),
            });
            setSession(result.data as Session);
            push(true, 'Connecté avec la passkey', result.data);
            toast.success('Connexion par passkey réussie');
        });

    const addToSession = () =>
        run('Ajout', async () => {
            if (!session) return;
            const payload = await api(
                'passkeys/register/options',
                {},
                session.access_token,
            );
            const data = payload.data as {
                challenge_id: string;
                options: Json;
            };
            const credential = (await navigator.credentials.create({
                publicKey: toCreationOptions(data.options),
            })) as PublicKeyCredential;
            const result = await api(
                'passkeys/register',
                {
                    challenge_id: data.challenge_id,
                    credential: credentialToJson(credential),
                    name: 'Passkey ajoutée (test)',
                },
                session.access_token,
            );
            push(true, 'Passkey ajoutée au compte', result.data);
            toast.success('Passkey ajoutée');
        });

    const configureForBrowser = () => {
        setFixing(true);
        const origins = settings.origins.includes(env.origin)
            ? settings.origins
            : [...settings.origins, env.origin];
        router.patch(
            '/dashboard/auth/providers/passkey',
            { settings: { rp_id: env.host, origins } },
            {
                preserveScroll: true,
                onSuccess: () => {
                    if (!passkeyEnabled) {
                        router.patch(
                            '/dashboard/auth/providers/passkey',
                            { enabled: true },
                            {
                                preserveScroll: true,
                                onFinish: () => setFixing(false),
                            },
                        );
                    } else {
                        setFixing(false);
                    }
                },
                onError: () => setFixing(false),
            },
        );
    };

    return (
        <ConsoleLayout breadcrumb="Tester les passkeys">
            <Head title="Tester les passkeys" />

            <Link
                href="/dashboard/auth"
                className="text-fg-muted hover:text-fg mb-4 inline-flex items-center gap-1 text-[13px]"
            >
                <ChevronRightIcon size={13} className="rotate-180" />{' '}
                Authentication
            </Link>
            <PageHeader
                icon={<FingerprintIcon size={18} />}
                title="Tester les passkeys"
                description="Essayez l’inscription et la connexion par passkey directement depuis ce navigateur, sur ce projet."
            />

            <div className="mt-8 grid items-start gap-5 lg:grid-cols-[1fr_1.25fr]">
                {/* Prerequisites */}
                <div className="flex flex-col gap-5">
                    <section className="border-line bg-surface rounded-2xl border p-5">
                        <p className="text-fg text-sm font-semibold">
                            Prérequis
                        </p>
                        <ul className="divide-line mt-2 divide-y">
                            <Check
                                ok={serviceEnabled}
                                label="Service Authentication activé"
                            >
                                Activez-le dans la vue d’ensemble du projet.
                            </Check>
                            <Check
                                ok={env.supported}
                                label="Navigateur compatible WebAuthn"
                            >
                                Utilisez un Chrome, Safari, Edge ou Firefox
                                récent.
                            </Check>
                            <Check
                                ok={!isIp && domainOk}
                                label={`Domaine des passkeys : ${settings.rp_id ?? 'non défini'}`}
                            >
                                {isIp ? (
                                    <>
                                        Les passkeys refusent les adresses IP :
                                        ouvrez cette page via{' '}
                                        <code className="font-mono">
                                            http://localhost
                                            {env.origin.replace(
                                                /^https?:\/\/[^:]+/,
                                                '',
                                            )}
                                        </code>
                                        .
                                    </>
                                ) : (
                                    <>
                                        Le domaine doit correspondre à cette
                                        page ({env.host}).
                                    </>
                                )}
                            </Check>
                            <Check
                                ok={originOk}
                                label={`Origine acceptée : ${env.origin || '…'}`}
                            >
                                Ajoutez {env.origin} aux origines web des
                                passkeys.
                            </Check>
                            <Check
                                ok={passkeyEnabled}
                                label="Passkeys activées"
                            >
                                Activez la méthode Passkeys pour ce projet.
                            </Check>
                        </ul>
                        {!isIp &&
                            (!domainOk || !originOk || !passkeyEnabled) &&
                            env.host && (
                                <div className="border-line bg-surface-2/60 mt-3 rounded-xl border p-3">
                                    <p className="text-fg-muted text-xs">
                                        Configure le domaine{' '}
                                        <code className="text-fg font-mono">
                                            {env.host}
                                        </code>
                                        , ajoute{' '}
                                        <code className="text-fg font-mono">
                                            {env.origin}
                                        </code>{' '}
                                        et active les passkeys.
                                        {env.host !== settings.rp_id &&
                                            settings.rp_id &&
                                            ' Le domaine actuel sera remplacé.'}
                                    </p>
                                    <Button
                                        size="sm"
                                        className="mt-3"
                                        onClick={configureForBrowser}
                                        disabled={fixing || !serviceEnabled}
                                    >
                                        {fixing
                                            ? 'Configuration…'
                                            : 'Configurer pour ce navigateur'}
                                    </Button>
                                </div>
                            )}
                    </section>

                    <section className="border-line bg-surface rounded-2xl border p-5">
                        <div className="flex items-center justify-between">
                            <p className="text-fg flex items-center gap-2 text-sm font-semibold">
                                <KeyIcon size={14} /> Clé projet du projet
                            </p>
                            <ButtonLink
                                href="/dashboard/api-keys"
                                variant="ghost"
                                size="xs"
                            >
                                Clé projet
                            </ButtonLink>
                        </div>
                        <p className="text-fg-muted mt-1 text-xs">
                            Elle n’est affichée qu’à sa création : collez-la
                            ici. Elle reste dans cet onglet uniquement.
                        </p>
                        <input
                            value={publicKey}
                            onChange={(e) => rememberKey(e.target.value.trim())}
                            placeholder="pk_live_…"
                            className={cn(
                                inputClasses,
                                'mt-3 h-9 font-mono text-[12.5px]',
                                publicKey && !keyOk && 'border-danger/60',
                            )}
                            autoComplete="off"
                        />
                    </section>
                </div>

                {/* Flows */}
                <div className="flex flex-col gap-5">
                    <section
                        className={cn(
                            'border-line bg-surface rounded-2xl border',
                            !ready && 'opacity-60',
                        )}
                    >
                        <div className="border-line flex items-center justify-between gap-3 border-b px-5 py-3">
                            <Segmented
                                value={flow}
                                onChange={setFlow}
                                options={[
                                    {
                                        value: 'signup',
                                        label: (
                                            <>
                                                <UsersIcon size={13} />{' '}
                                                Inscription
                                            </>
                                        ),
                                    },
                                    {
                                        value: 'login',
                                        label: (
                                            <>
                                                <FingerprintIcon size={13} />{' '}
                                                Connexion
                                            </>
                                        ),
                                    },
                                    {
                                        value: 'add',
                                        label: (
                                            <>
                                                <PlusIcon size={13} /> Ajouter
                                            </>
                                        ),
                                    },
                                ]}
                            />
                            {!ready && (
                                <Badge tone="warning">
                                    Prérequis manquants
                                </Badge>
                            )}
                        </div>
                        <div className="p-5">
                            {flow === 'signup' &&
                                (!settings.allow_signup ? (
                                    <p className="text-fg-muted text-[13px]">
                                        L’inscription par passkey est désactivée
                                        dans les réglages de la méthode
                                        Passkeys.
                                    </p>
                                ) : !pendingSignup ? (
                                    <div className="flex flex-col gap-3">
                                        <p className="text-fg-muted text-[13px]">
                                            Créez un compte avec une passkey
                                            uniquement.{' '}
                                            {settings.require_email_verification &&
                                                'Un code de vérification est envoyé à l’adresse.'}
                                        </p>
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) =>
                                                setEmail(e.target.value)
                                            }
                                            placeholder="nouvel-utilisateur@example.com"
                                            className={cn(inputClasses, 'h-9')}
                                        />
                                        <Button
                                            onClick={startSignup}
                                            disabled={
                                                !ready ||
                                                busy ||
                                                !email.includes('@')
                                            }
                                        >
                                            Continuer
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="flex flex-col gap-3">
                                        {pendingSignup.verification_required && (
                                            <label className="block">
                                                <span className="text-fg-muted mb-1.5 block text-xs font-medium">
                                                    Code reçu par e-mail{' '}
                                                    {debugCodes &&
                                                        '(prérempli en local)'}
                                                </span>
                                                <input
                                                    value={code}
                                                    onChange={(e) =>
                                                        setCode(
                                                            e.target.value
                                                                .replace(
                                                                    /\D/g,
                                                                    '',
                                                                )
                                                                .slice(0, 6),
                                                        )
                                                    }
                                                    inputMode="numeric"
                                                    placeholder="123456"
                                                    className={cn(
                                                        inputClasses,
                                                        'h-10 text-center font-mono text-lg tracking-[0.4em]',
                                                    )}
                                                />
                                            </label>
                                        )}
                                        <Button
                                            onClick={finishSignup}
                                            disabled={
                                                busy ||
                                                (pendingSignup.verification_required &&
                                                    code.length !== 6)
                                            }
                                        >
                                            <FingerprintIcon size={15} /> Créer
                                            la passkey et le compte
                                        </Button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPendingSignup(null)
                                            }
                                            className="text-fg-subtle hover:text-fg text-xs"
                                        >
                                            Recommencer
                                        </button>
                                    </div>
                                ))}

                            {flow === 'login' && (
                                <div className="flex flex-col gap-3">
                                    <p className="text-fg-muted text-[13px]">
                                        Laissez l’e-mail vide pour que
                                        l’appareil propose ses passkeys
                                        (connexion « découvrable »).
                                    </p>
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) =>
                                            setEmail(e.target.value)
                                        }
                                        placeholder="E-mail (facultatif)"
                                        className={cn(inputClasses, 'h-9')}
                                    />
                                    <Button
                                        onClick={login}
                                        disabled={!ready || busy}
                                    >
                                        <FingerprintIcon size={15} /> Se
                                        connecter avec une passkey
                                    </Button>
                                </div>
                            )}

                            {flow === 'add' && (
                                <div className="flex flex-col gap-3">
                                    <p className="text-fg-muted text-[13px]">
                                        Ajoute une passkey au compte de la
                                        session ouverte sur cette page (après
                                        une inscription ou une connexion).
                                    </p>
                                    <Button
                                        onClick={addToSession}
                                        disabled={!ready || busy || !session}
                                    >
                                        <PlusIcon size={15} /> Ajouter une
                                        passkey à{' '}
                                        {session?.user.email ?? 'la session'}
                                    </Button>
                                </div>
                            )}
                        </div>
                    </section>

                    {session && (
                        <section className="border-success/30 bg-success-soft rounded-2xl border p-5">
                            <div className="flex items-center justify-between">
                                <p className="text-fg flex items-center gap-2 text-sm font-semibold">
                                    <CheckIcon
                                        size={14}
                                        className="text-success"
                                    />{' '}
                                    Session ouverte
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setSession(null)}
                                    className="text-fg-subtle hover:text-fg rounded p-1"
                                    aria-label="Oublier la session"
                                >
                                    <XIcon size={13} />
                                </button>
                            </div>
                            <p className="text-fg-muted mt-1 text-[13px]">
                                {session.user.email}
                                {session.expires_at &&
                                    ` · expire le ${formatDateTime(session.expires_at)}`}
                            </p>
                            <CopyField
                                value={session.access_token}
                                className="bg-surface mt-3"
                            />
                        </section>
                    )}

                    <section className="border-line bg-surface rounded-2xl border">
                        <div className="border-line flex items-center justify-between border-b px-5 py-3">
                            <p className="text-fg text-sm font-semibold">
                                Journal
                            </p>
                            {log.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setLog([])}
                                    className="text-fg-subtle hover:text-fg text-xs"
                                >
                                    Effacer
                                </button>
                            )}
                        </div>
                        {log.length === 0 ? (
                            <p className="text-fg-subtle px-5 py-8 text-center text-[13px]">
                                Les étapes et réponses de l’API s’afficheront
                                ici.
                            </p>
                        ) : (
                            <ol className="divide-line max-h-[420px] divide-y overflow-y-auto">
                                {log.map((entry) => (
                                    <li key={entry.id} className="px-5 py-3">
                                        <p
                                            className={cn(
                                                'flex items-center gap-2 text-[13px]',
                                                entry.ok
                                                    ? 'text-fg'
                                                    : 'text-danger',
                                            )}
                                        >
                                            {entry.ok ? (
                                                <CheckIcon
                                                    size={12}
                                                    className="text-success"
                                                />
                                            ) : (
                                                <AlertIcon size={12} />
                                            )}
                                            {entry.label}
                                        </p>
                                        {entry.detail && (
                                            <details className="mt-1.5">
                                                <summary className="text-fg-subtle cursor-pointer text-[11px]">
                                                    Détails
                                                </summary>
                                                <pre className="bg-code text-code-fg mt-1.5 max-h-48 overflow-auto rounded-lg p-2.5 font-mono text-[11px]">
                                                    {entry.detail}
                                                </pre>
                                            </details>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        )}
                    </section>
                </div>
            </div>
        </ConsoleLayout>
    );
}
