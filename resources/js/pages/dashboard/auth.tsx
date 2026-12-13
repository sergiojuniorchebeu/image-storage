import { PageHeader } from '@/components/console/page-header';
import { ServiceDisabled } from '@/components/console/service-disabled';
import {
    CheckCircleIcon,
    CheckIcon,
    ChevronRightIcon,
    ExternalLinkIcon,
    FingerprintIcon,
    GlobeIcon,
    KeyIcon,
    LockIcon,
    PlusIcon,
    LogOutIcon,
    PauseIcon,
    MailIcon,
    SearchIcon,
    ShieldIcon,
    UsersIcon,
    UserXIcon,
    XIcon,
    type IconComponent,
} from '@/components/icons';
import { BRAND_MARKS, STACK_LOGOS, StackMark } from '@/components/stack-logos';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { CodeBlock } from '@/components/ui/code-block';
import { CopyButton, CopyField } from '@/components/ui/copy-button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Segmented } from '@/components/ui/segmented';
import { Sheet } from '@/components/ui/sheet';
import { StatusDot } from '@/components/ui/status-dot';
import { Switch } from '@/components/ui/switch';
import { TextField, inputClasses } from '@/components/ui/text-field';
import { ConsoleLayout } from '@/layouts/console-layout';
import { useApiBase } from '@/lib/api';
import { formatDateTime, formatRelative, percentOf } from '@/lib/format';
import { SERVICES, TILE } from '@/lib/services';
import { cn } from '@/lib/utils';
import { Head, router, useForm } from '@inertiajs/react';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';

type Provider = {
    key: 'email_password' | 'email_otp' | 'google' | 'github' | 'passkey';
    label: string;
    available: boolean;
    enabled: boolean;
    settings: Record<string, unknown>;
    oauth: { callback_url: string; has_secret: boolean } | null;
    passkey: {
        allowed_origins: string[];
        association: {
            apple: Record<string, unknown> | null;
            android: Array<Record<string, unknown>> | null;
        };
        count: number;
    } | null;
};

type UserPasskey = {
    uuid: string;
    name: string | null;
    backed_up: boolean;
    last_used_at: string | null;
    created_at: string;
};

type AuthUser = {
    uuid: string;
    email: string;
    name: string | null;
    email_verified_at: string | null;
    last_sign_in_at: string | null;
    last_sign_in_provider: string | null;
    disabled_at: string | null;
    created_at: string;
    roles: string[];
    has_password: boolean;
    sessions_count: number;
    providers: string[];
    passkeys: UserPasskey[];
};

type Tab = 'users' | 'roles' | 'providers' | 'integration';

const PROVIDER_META: Record<
    Provider['key'],
    { description: string; icon: ReactNode; stage?: string }
> = {
    email_password: {
        description:
            'Inscription, connexion, vérification de l’e-mail et réinitialisation par code.',
        icon: <MailIcon size={16} />,
    },
    email_otp: {
        description:
            'Connexion sans mot de passe : un code à 6 chiffres envoyé par e-mail.',
        icon: <KeyIcon size={16} />,
    },
    google: {
        description:
            'Connexion avec un compte Google, via votre propre client OAuth.',
        icon: <StackMark path={BRAND_MARKS.google} size={15} />,
    },
    github: {
        description:
            'Connexion avec un compte GitHub, via votre propre application OAuth.',
        icon: <StackMark path={BRAND_MARKS.github} size={15} />,
    },
    passkey: {
        description:
            'Face ID, Touch ID, Android : passkeys WebAuthn, aucune biométrie stockée.',
        icon: <FingerprintIcon size={16} />,
    },
};

function providerLabel(key: string | null, providers: Provider[]): string {
    if (!key) return '—';

    return providers.find((p) => p.key === key)?.label ?? key;
}

function Stat({
    label,
    value,
    hint,
}: {
    label: string;
    value: ReactNode;
    hint?: string;
}) {
    return (
        <div className="px-5 py-4">
            <p className="text-fg-subtle text-[12px]">{label}</p>
            <p className="text-fg mt-1 text-xl font-semibold tracking-tight tabular-nums">
                {value}
            </p>
            {hint && (
                <p className="text-fg-subtle mt-0.5 text-[11px]">{hint}</p>
            )}
        </div>
    );
}

function Tabs({
    value,
    onChange,
    tabs,
}: {
    value: Tab;
    onChange: (tab: Tab) => void;
    tabs: Array<{
        value: Tab;
        label: string;
        icon: IconComponent;
        count?: number;
    }>;
}) {
    return (
        <div className="border-line flex gap-6 border-b">
            {tabs.map((tab) => (
                <button
                    key={tab.value}
                    type="button"
                    onClick={() => onChange(tab.value)}
                    className={cn(
                        'relative flex items-center gap-2 pb-3 text-[13px] font-medium transition-colors',
                        value === tab.value
                            ? 'text-fg after:bg-fg after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full'
                            : 'text-fg-subtle hover:text-fg-muted',
                    )}
                >
                    <tab.icon size={14} />
                    {tab.label}
                    {tab.count !== undefined && (
                        <span className="bg-surface-2 text-fg-muted rounded-md px-1.5 text-[11px] tabular-nums">
                            {tab.count}
                        </span>
                    )}
                </button>
            ))}
        </div>
    );
}

/* ------------------------------------------------------------------ Users */

function UserSheet({
    user,
    providers,
    onClose,
    onRevoke,
    onDelete,
    onToggle,
    onReset,
    roles,
}: {
    user: AuthUser;
    roles: string[];
    providers: Provider[];
    onClose: () => void;
    onRevoke: () => void;
    onDelete: () => void;
    onToggle: () => void;
    onReset: () => void;
}) {
    const rows: Array<[string, ReactNode]> = [
        ['E-mail', user.email],
        ['Nom', user.name ?? '—'],
        [
            'Statut',
            user.disabled_at ? (
                <span className="text-danger">
                    Désactivé le {formatDateTime(user.disabled_at)}
                </span>
            ) : user.email_verified_at ? (
                `Vérifié le ${formatDateTime(user.email_verified_at)}`
            ) : (
                'E-mail non vérifié'
            ),
        ],
        ['Mot de passe', user.has_password ? 'Défini' : 'Aucun'],
        [
            'Comptes liés',
            user.providers.length
                ? user.providers
                      .map((key) => providerLabel(key, providers))
                      .join(', ')
                : 'Aucun',
        ],
        [
            'Dernière connexion',
            user.last_sign_in_at
                ? `${formatDateTime(user.last_sign_in_at)} · ${providerLabel(user.last_sign_in_provider, providers)}`
                : 'Jamais',
        ],
        ['Sessions actives', user.sessions_count],
        ['Créé le', formatDateTime(user.created_at)],
    ];

    return (
        <Sheet
            open
            onClose={onClose}
            title={user.email}
            footer={
                <>
                    <Button
                        variant="secondary"
                        onClick={onRevoke}
                        disabled={user.sessions_count === 0}
                    >
                        <LogOutIcon size={14} /> Fermer les sessions
                    </Button>
                    <Button
                        variant="danger-soft"
                        onClick={onDelete}
                        className="ml-auto"
                    >
                        <UserXIcon size={14} /> Supprimer
                    </Button>
                </>
            }
        >
            <div className="flex items-center gap-3">
                <span
                    className={cn(
                        'flex h-12 w-12 items-center justify-center rounded-full text-lg font-semibold',
                        TILE,
                    )}
                >
                    {(user.name ?? user.email).charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                    <p className="text-fg truncate font-medium">
                        {user.name ?? user.email}
                    </p>
                    <p className="text-fg-subtle flex items-center gap-1 font-mono text-[11px]">
                        {user.uuid}
                        <CopyButton
                            value={user.uuid}
                            className="h-6 w-6 border-0 bg-transparent"
                        />
                    </p>
                </div>
            </div>
            <dl className="divide-line border-line mt-6 divide-y rounded-xl border text-[13px]">
                {rows.map(([label, value]) => (
                    <div
                        key={label}
                        className="flex justify-between gap-4 px-4 py-2.5"
                    >
                        <dt className="text-fg-subtle">{label}</dt>
                        <dd className="text-fg text-right">{value}</dd>
                    </div>
                ))}
            </dl>
            <section className="mt-6">
                <h3 className="text-fg-muted mb-2 text-xs font-medium">
                    Rôles
                </h3>
                <RoleChips
                    roles={roles}
                    selected={user.roles}
                    onChange={(next) =>
                        router.put(
                            `/dashboard/auth/users/${user.uuid}/roles`,
                            { roles: next },
                            { preserveScroll: true, preserveState: true },
                        )
                    }
                />
            </section>
            <section className="mt-6">
                <h3 className="text-fg-muted mb-2 text-xs font-medium">
                    Actions
                </h3>
                <div className="divide-line border-line divide-y rounded-xl border">
                    <SheetAction
                        icon={<MailIcon size={14} />}
                        title="Envoyer une réinitialisation"
                        description="Un code par e-mail pour choisir un nouveau mot de passe."
                        onClick={onReset}
                        disabled={!!user.disabled_at}
                    />
                    <SheetAction
                        icon={
                            user.disabled_at ? (
                                <CheckCircleIcon size={14} />
                            ) : (
                                <PauseIcon size={14} />
                            )
                        }
                        title={
                            user.disabled_at
                                ? 'Réactiver le compte'
                                : 'Désactiver le compte'
                        }
                        description={
                            user.disabled_at
                                ? 'L’utilisateur pourra de nouveau se connecter.'
                                : 'Connexion refusée et sessions fermées, sans rien supprimer.'
                        }
                        onClick={onToggle}
                        danger={!user.disabled_at}
                    />
                </div>
            </section>
            <UserPasskeys passkeys={user.passkeys} />
        </Sheet>
    );
}

function SheetAction({
    icon,
    title,
    description,
    onClick,
    disabled,
    danger,
}: {
    icon: ReactNode;
    title: string;
    description: string;
    onClick: () => void;
    disabled?: boolean;
    danger?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="hover:bg-surface-2/60 flex w-full items-center gap-3 px-4 py-3 text-left transition-colors first:rounded-t-xl last:rounded-b-xl disabled:pointer-events-none disabled:opacity-50"
        >
            <span
                className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                    danger ? 'bg-danger-soft text-danger' : TILE,
                )}
            >
                {icon}
            </span>
            <span className="min-w-0 flex-1">
                <span
                    className={cn(
                        'block text-[13px] font-medium',
                        danger ? 'text-danger' : 'text-fg',
                    )}
                >
                    {title}
                </span>
                <span className="text-fg-subtle block text-[11.5px]">
                    {description}
                </span>
            </span>
            <ChevronRightIcon size={14} className="text-fg-subtle" />
        </button>
    );
}

function UserPasskeys({ passkeys }: { passkeys: UserPasskey[] }) {
    const [toDelete, setToDelete] = useState<UserPasskey | null>(null);
    const [processing, setProcessing] = useState(false);

    const destroy = () => {
        if (!toDelete) return;
        router.delete(`/dashboard/auth/passkeys/${toDelete.uuid}`, {
            preserveScroll: true,
            preserveState: true,
            onStart: () => setProcessing(true),
            onFinish: () => setProcessing(false),
            onSuccess: () => setToDelete(null),
        });
    };

    return (
        <section className="mt-6">
            <h3 className="text-fg-muted mb-2 text-xs font-medium">
                Passkeys · {passkeys.length}
            </h3>
            {passkeys.length === 0 ? (
                <p className="border-line-strong text-fg-subtle rounded-xl border border-dashed px-4 py-4 text-center text-[12.5px]">
                    Aucune passkey enregistrée.
                </p>
            ) : (
                <ul className="divide-line border-line divide-y rounded-xl border">
                    {passkeys.map((passkey) => (
                        <li
                            key={passkey.uuid}
                            className="flex items-center gap-3 px-4 py-2.5"
                        >
                            <span
                                className={cn(
                                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                    TILE,
                                )}
                            >
                                <FingerprintIcon size={13} />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="text-fg truncate text-[13px] font-medium">
                                    {passkey.name ?? 'Passkey'}
                                </p>
                                <p className="text-fg-subtle text-[11px]">
                                    {passkey.backed_up
                                        ? 'Synchronisée'
                                        : 'Sur cet appareil'}{' '}
                                    · utilisée{' '}
                                    {passkey.last_used_at
                                        ? formatRelative(passkey.last_used_at)
                                        : 'jamais'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setToDelete(passkey)}
                                title="Supprimer"
                                className="text-fg-subtle hover:bg-danger-soft hover:text-danger flex h-7 w-7 items-center justify-center rounded-md"
                            >
                                <XIcon size={13} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <ConfirmDialog
                open={toDelete !== null}
                onClose={() => setToDelete(null)}
                onConfirm={destroy}
                processing={processing}
                title="Supprimer cette passkey ?"
                description={`« ${toDelete?.name ?? 'Passkey'} » ne permettra plus de se connecter. L’utilisateur pourra en créer une nouvelle.`}
                confirmLabel="Supprimer"
            />
        </section>
    );
}

function CreateUserDialog({
    open,
    onClose,
    minLength,
    roles,
    defaultRoles,
}: {
    open: boolean;
    onClose: () => void;
    minLength: number;
    roles: string[];
    defaultRoles: string[];
}) {
    const form = useForm({
        email: '',
        name: '',
        password: '',
        email_verified: true,
        roles: defaultRoles,
    });

    const close = () => {
        form.reset();
        form.clearErrors();
        onClose();
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();
        form.post('/dashboard/auth/users', {
            preserveScroll: true,
            onSuccess: close,
        });
    };

    return (
        <Dialog
            open={open}
            onClose={close}
            title="Ajouter un utilisateur"
            description="Le compte est créé dans ce projet, comme s’il s’était inscrit depuis votre application."
            footer={
                <>
                    <Button variant="ghost" size="sm" onClick={close}>
                        Annuler
                    </Button>
                    <Button
                        size="sm"
                        type="submit"
                        form="create-auth-user"
                        disabled={form.processing || !form.data.email}
                    >
                        {form.processing ? 'Création…' : 'Créer l’utilisateur'}
                    </Button>
                </>
            }
        >
            <form
                id="create-auth-user"
                onSubmit={submit}
                className="flex flex-col gap-4"
            >
                <TextField
                    label="E-mail"
                    type="email"
                    name="email"
                    autoFocus
                    required
                    placeholder="ada@example.com"
                    value={form.data.email}
                    error={form.errors.email}
                    onChange={(e) => form.setData('email', e.target.value)}
                />
                <TextField
                    label="Nom (facultatif)"
                    name="name"
                    placeholder="Ada Lovelace"
                    value={form.data.name}
                    error={form.errors.name}
                    onChange={(e) => form.setData('name', e.target.value)}
                />
                <TextField
                    label="Mot de passe (facultatif)"
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    placeholder={`${minLength} caractères minimum`}
                    hint="Sans mot de passe, l’utilisateur se connecte par code e-mail, passkey ou « mot de passe oublié »."
                    value={form.data.password}
                    error={form.errors.password}
                    onChange={(e) => form.setData('password', e.target.value)}
                />
                {roles.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                        <span className="text-fg-muted text-[13px] font-medium">
                            Rôles
                        </span>
                        <RoleChips
                            roles={roles}
                            selected={form.data.roles}
                            onChange={(next) => form.setData('roles', next)}
                        />
                        {form.errors.roles && (
                            <p className="text-danger text-xs">
                                {form.errors.roles}
                            </p>
                        )}
                    </div>
                )}
                <label className="border-line bg-surface-2/50 flex items-start justify-between gap-4 rounded-xl border p-3">
                    <span>
                        <span className="text-fg block text-[13px] font-medium">
                            Marquer l’e-mail comme vérifié
                        </span>
                        <span className="text-fg-muted mt-0.5 block text-xs">
                            L’utilisateur peut se connecter tout de suite, sans
                            saisir de code.
                        </span>
                    </span>
                    <Switch
                        checked={form.data.email_verified}
                        onChange={(value) =>
                            form.setData('email_verified', value)
                        }
                        label="E-mail vérifié"
                    />
                </label>
            </form>
        </Dialog>
    );
}

/** Toggleable role chips; `onToggle` receives the new list. */
function RoleChips({
    roles,
    selected,
    onChange,
    disabled,
}: {
    roles: string[];
    selected: string[];
    onChange: (next: string[]) => void;
    disabled?: boolean;
}) {
    if (roles.length === 0) {
        return (
            <p className="text-fg-subtle text-xs">
                Aucun rôle défini : créez-en dans l’onglet Rôles.
            </p>
        );
    }

    return (
        <div className="flex flex-wrap gap-1.5">
            {roles.map((role) => {
                const on = selected.includes(role);

                return (
                    <button
                        key={role}
                        type="button"
                        disabled={disabled}
                        aria-pressed={on}
                        onClick={() =>
                            onChange(
                                on
                                    ? selected.filter((r) => r !== role)
                                    : [...selected, role],
                            )
                        }
                        className={cn(
                            'flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[12px] transition-colors disabled:opacity-50',
                            on
                                ? 'border-brand bg-brand-soft text-brand-ink'
                                : 'border-line text-fg-muted hover:border-line-strong hover:text-fg',
                        )}
                    >
                        {on && <CheckIcon size={11} strokeWidth={3} />}
                        {role}
                    </button>
                );
            })}
        </div>
    );
}

function RolesTab({
    roles,
    defaultRoles,
    roleCounts,
}: {
    roles: string[];
    defaultRoles: string[];
    roleCounts: Record<string, number>;
}) {
    const [list, setList] = useState(roles);
    const [defaults, setDefaults] = useState(defaultRoles);
    const [name, setName] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const dirty =
        JSON.stringify(list) !== JSON.stringify(roles) ||
        JSON.stringify([...defaults].sort()) !==
            JSON.stringify([...defaultRoles].sort());
    const removedWithUsers = roles.filter(
        (role) => !list.includes(role) && (roleCounts[role] ?? 0) > 0,
    );

    const add = (e: FormEvent) => {
        e.preventDefault();
        const role = name.trim().toLowerCase();
        if (!role || list.includes(role)) return;
        if (!/^[a-z][a-z0-9_-]{0,31}$/.test(role)) {
            setError(
                'Minuscules, chiffres, - et _, en commençant par une lettre.',
            );
            return;
        }
        setError(null);
        setList([...list, role]);
        setName('');
    };

    const save = () =>
        router.put(
            '/dashboard/auth/roles',
            { roles: list, default_roles: defaults },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
                onError: (errors) =>
                    setError(errors.roles ?? errors.default_roles ?? null),
            },
        );

    return (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="border-line bg-surface overflow-hidden rounded-2xl border">
                <div className="border-line flex items-center justify-between gap-4 border-b px-5 py-4">
                    <div>
                        <p className="text-fg text-sm font-semibold">
                            Rôles du projet
                        </p>
                        <p className="text-fg-muted mt-0.5 text-[13px]">
                            Attribués depuis la console ou un serveur, jamais
                            par l’utilisateur lui-même.
                        </p>
                    </div>
                    <Button
                        size="sm"
                        onClick={save}
                        disabled={!dirty || saving}
                    >
                        {saving ? 'Enregistrement…' : 'Enregistrer'}
                    </Button>
                </div>
                <ul className="divide-line divide-y">
                    {list.map((role) => (
                        <li
                            key={role}
                            className="flex items-center gap-4 px-5 py-3"
                        >
                            <span
                                className={cn(
                                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                    TILE,
                                )}
                            >
                                <ShieldIcon size={14} />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="text-fg font-mono text-[13px] font-semibold">
                                    {role}
                                </p>
                                <p className="text-fg-subtle text-xs">
                                    {roleCounts[role] ?? 0} utilisateur
                                    {(roleCounts[role] ?? 0) > 1 ? 's' : ''}
                                </p>
                            </div>
                            <label className="text-fg-muted flex items-center gap-2 text-xs">
                                <Switch
                                    checked={defaults.includes(role)}
                                    onChange={(on) =>
                                        setDefaults(
                                            on
                                                ? [...defaults, role]
                                                : defaults.filter(
                                                      (r) => r !== role,
                                                  ),
                                        )
                                    }
                                    label={`Donner « ${role} » à l’inscription`}
                                />
                                <span className="hidden sm:inline">
                                    À l’inscription
                                </span>
                            </label>
                            <button
                                type="button"
                                title="Retirer ce rôle"
                                onClick={() => {
                                    setList(list.filter((r) => r !== role));
                                    setDefaults(
                                        defaults.filter((r) => r !== role),
                                    );
                                }}
                                className="text-fg-subtle hover:bg-danger-soft hover:text-danger flex h-7 w-7 items-center justify-center rounded-md"
                            >
                                <XIcon size={13} />
                            </button>
                        </li>
                    ))}
                    {list.length === 0 && (
                        <li className="text-fg-subtle px-5 py-6 text-center text-[13px]">
                            Aucun rôle. Ajoutez-en un ci-dessous.
                        </li>
                    )}
                </ul>
                <form
                    onSubmit={add}
                    className="border-line bg-surface-2/40 flex gap-2 border-t px-5 py-3"
                >
                    <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="editor, moderator, premium…"
                        aria-label="Nouveau rôle"
                        className={cn(
                            inputClasses,
                            'h-8 font-mono text-[13px]',
                        )}
                    />
                    <Button size="sm" type="submit" variant="secondary">
                        <PlusIcon size={13} /> Ajouter
                    </Button>
                </form>
                {(error || removedWithUsers.length > 0) && (
                    <p
                        className={cn(
                            'border-line border-t px-5 py-2.5 text-xs',
                            error ? 'text-danger' : 'text-warning',
                        )}
                    >
                        {error ??
                            `En enregistrant, ${removedWithUsers.join(', ')} sera retiré de tous les utilisateurs qui l’ont.`}
                    </p>
                )}
            </section>

            <aside className="border-line bg-surface rounded-2xl border p-5 text-[13px]">
                <p className="text-fg font-semibold">Dans vos règles</p>
                <p className="text-fg-muted mt-1 leading-relaxed">
                    Les rôles sont lus à chaque requête : un changement
                    s’applique immédiatement.
                </p>
                <pre className="border-code-line bg-code text-code-fg mt-3 overflow-x-auto rounded-xl border p-3 font-mono text-[11.5px] leading-relaxed">
                    {`"write": "'admin' in auth.roles"`}
                </pre>
                <p className="text-fg-muted mt-4 leading-relaxed">
                    Depuis un serveur (clé serveur) :
                </p>
                <pre className="border-code-line bg-code text-code-fg mt-2 overflow-x-auto rounded-xl border p-3 font-mono text-[11.5px] leading-relaxed">
                    {`PUT /api/v1/admin/users/{uuid}/roles
{ "roles": ["editor"] }`}
                </pre>
                <p className="text-fg-muted mt-4 leading-relaxed">
                    Dans l’app :{' '}
                    <code className="text-fg">cloudbase.hasRole('admin')</code>{' '}
                    pour adapter l’interface. La sécurité, elle, vient des
                    règles.
                </p>
            </aside>
        </div>
    );
}

function UsersTab({
    users,
    total,
    providers,
    roles,
    defaultRoles,
}: {
    users: AuthUser[];
    total: number;
    providers: Provider[];
    roles: string[];
    defaultRoles: string[];
}) {
    const [role, setRole] = useState('');
    const [creating, setCreating] = useState(false);
    const minLength = Number(
        providers.find((p) => p.key === 'email_password')?.settings
            .password_min_length ?? 8,
    );
    const createDialog = (
        <CreateUserDialog
            open={creating}
            onClose={() => setCreating(false)}
            minLength={minLength}
            roles={roles}
            defaultRoles={defaultRoles}
        />
    );
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<'all' | 'verified' | 'pending'>('all');
    const [selected, setSelected] = useState<AuthUser | null>(null);
    // Always read the latest props, so the sheet reflects deletions.
    const current = selected
        ? (users.find((u) => u.uuid === selected.uuid) ?? null)
        : null;
    const [pending, setPending] = useState<{
        kind: 'revoke' | 'delete' | 'toggle' | 'reset';
        user: AuthUser;
    } | null>(null);
    const [processing, setProcessing] = useState(false);

    const visible = useMemo(
        () =>
            users.filter(
                (u) =>
                    (filter === 'all' ||
                        (filter === 'verified'
                            ? u.email_verified_at
                            : !u.email_verified_at)) &&
                    (role === '' || u.roles.includes(role)) &&
                    `${u.email} ${u.name ?? ''}`
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()),
            ),
        [users, query, filter, role],
    );

    const confirm = () => {
        if (!pending) return;
        const url = `/dashboard/auth/users/${pending.user.uuid}`;
        const options = {
            preserveScroll: true,
            onStart: () => setProcessing(true),
            onFinish: () => setProcessing(false),
            onSuccess: () => {
                setPending(null);
                setSelected(null);
            },
        };

        if (pending.kind === 'revoke')
            router.post(`${url}/revoke`, {}, options);
        else if (pending.kind === 'toggle')
            router.post(`${url}/toggle`, {}, options);
        else if (pending.kind === 'reset')
            router.post(`${url}/password-reset`, {}, options);
        else router.delete(url, options);
    };

    if (users.length === 0) {
        return (
            <>
                <EmptyState
                    className="mt-6"
                    icon={<UsersIcon size={18} />}
                    title="Aucun utilisateur"
                    description="Les comptes apparaissent ici dès la première inscription depuis votre application. Vous pouvez aussi en créer un à la main."
                    action={
                        <Button size="sm" onClick={() => setCreating(true)}>
                            <PlusIcon size={14} /> Ajouter un utilisateur
                        </Button>
                    }
                />
                {createDialog}
            </>
        );
    }

    return (
        <>
            <div className="border-line bg-surface mt-6 overflow-hidden rounded-2xl border">
                <div className="border-line flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                        <SearchIcon
                            size={14}
                            className="text-fg-subtle pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
                        />
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Rechercher par e-mail ou nom…"
                            className="bg-surface-2 text-fg placeholder:text-fg-subtle focus:ring-fg/10 h-8 w-full rounded-lg pr-3 pl-8 text-[13px] outline-none focus:ring-2"
                        />
                    </div>
                    {roles.length > 0 && (
                        <select
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                            aria-label="Filtrer par rôle"
                            className="border-line bg-surface-2 text-fg h-8 rounded-lg border px-2 text-[13px]"
                        >
                            <option value="">Tous les rôles</option>
                            {roles.map((r) => (
                                <option key={r} value={r}>
                                    {r}
                                </option>
                            ))}
                        </select>
                    )}
                    <Segmented
                        value={filter}
                        onChange={setFilter}
                        options={[
                            { value: 'all', label: 'Tous' },
                            { value: 'verified', label: 'Vérifiés' },
                            { value: 'pending', label: 'En attente' },
                        ]}
                    />
                    <Button size="sm" onClick={() => setCreating(true)}>
                        <PlusIcon size={14} /> Ajouter
                    </Button>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-[13px]">
                        <thead>
                            <tr className="border-line bg-surface-2/50 text-fg-subtle border-b text-xs">
                                <th className="px-4 py-2.5 font-medium">
                                    Utilisateur
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Statut
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Dernière connexion
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Sessions
                                </th>
                                <th className="px-4 py-2.5 font-medium">
                                    Créé
                                </th>
                                <th className="w-10" />
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map((user) => (
                                <tr
                                    key={user.uuid}
                                    onClick={() => setSelected(user)}
                                    className="group border-line hover:bg-surface-2/60 cursor-pointer border-b transition-colors last:border-0"
                                >
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-3">
                                            <span
                                                className={cn(
                                                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                                                    TILE,
                                                )}
                                            >
                                                {(user.name ?? user.email)
                                                    .charAt(0)
                                                    .toUpperCase()}
                                            </span>
                                            <div className="min-w-0">
                                                <p className="text-fg flex items-center gap-1.5 truncate font-medium">
                                                    {user.email}
                                                    {user.passkeys.length >
                                                        0 && (
                                                        <span
                                                            title={`${user.passkeys.length} passkey(s)`}
                                                            className="text-fg-subtle shrink-0"
                                                        >
                                                            <FingerprintIcon
                                                                size={12}
                                                            />
                                                        </span>
                                                    )}
                                                    {user.providers.map(
                                                        (key) =>
                                                            key in
                                                            BRAND_MARKS ? (
                                                                <span
                                                                    key={key}
                                                                    title={providerLabel(
                                                                        key,
                                                                        providers,
                                                                    )}
                                                                    className="text-fg-subtle shrink-0"
                                                                >
                                                                    <StackMark
                                                                        path={
                                                                            BRAND_MARKS[
                                                                                key as keyof typeof BRAND_MARKS
                                                                            ]
                                                                        }
                                                                        size={
                                                                            11
                                                                        }
                                                                    />
                                                                </span>
                                                            ) : null,
                                                    )}
                                                </p>
                                                <p className="text-fg-subtle flex items-center gap-1.5 truncate text-xs">
                                                    {user.name ??
                                                        (user.has_password
                                                            ? 'Mot de passe'
                                                            : 'Code par e-mail')}
                                                    {user.roles.map((r) => (
                                                        <span
                                                            key={r}
                                                            className="border-line text-fg-muted rounded border px-1 font-mono text-[10.5px]"
                                                        >
                                                            {r}
                                                        </span>
                                                    ))}
                                                </p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3">
                                        {user.disabled_at ? (
                                            <Badge tone="danger">
                                                Désactivé
                                            </Badge>
                                        ) : (
                                            <span className="text-fg-muted flex items-center gap-1.5 text-xs">
                                                <StatusDot
                                                    active={
                                                        !!user.email_verified_at
                                                    }
                                                />
                                                {user.email_verified_at
                                                    ? 'Vérifié'
                                                    : 'En attente'}
                                            </span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        <p className="text-fg-muted">
                                            {formatRelative(
                                                user.last_sign_in_at,
                                            )}
                                        </p>
                                        {user.last_sign_in_provider && (
                                            <p className="text-fg-subtle text-[11px]">
                                                {providerLabel(
                                                    user.last_sign_in_provider,
                                                    providers,
                                                )}
                                            </p>
                                        )}
                                    </td>
                                    <td className="text-fg-muted px-4 py-3 tabular-nums">
                                        {user.sessions_count}
                                    </td>
                                    <td className="text-fg-muted px-4 py-3">
                                        {formatRelative(user.created_at)}
                                    </td>
                                    <td className="pr-4">
                                        <ChevronRightIcon
                                            size={14}
                                            className="text-fg-subtle transition-transform group-hover:translate-x-0.5"
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="border-line text-fg-subtle flex items-center justify-between border-t px-4 py-2 text-xs">
                    <span>
                        {visible.length} affiché{visible.length > 1 ? 's' : ''}
                    </span>
                    {total > users.length && (
                        <span>
                            {users.length} plus récents sur {total}
                        </span>
                    )}
                </div>
            </div>

            {current && (
                <UserSheet
                    user={current}
                    roles={roles}
                    providers={providers}
                    onClose={() => setSelected(null)}
                    onRevoke={() =>
                        setPending({ kind: 'revoke', user: current })
                    }
                    onDelete={() =>
                        setPending({ kind: 'delete', user: current })
                    }
                    onToggle={() =>
                        setPending({ kind: 'toggle', user: current })
                    }
                    onReset={() => setPending({ kind: 'reset', user: current })}
                />
            )}

            {createDialog}
            <ConfirmDialog
                open={pending !== null}
                onClose={() => setPending(null)}
                onConfirm={confirm}
                processing={processing}
                {...confirmCopy(pending)}
            />
        </>
    );
}

function confirmCopy(
    pending: {
        kind: 'revoke' | 'delete' | 'toggle' | 'reset';
        user: AuthUser;
    } | null,
): {
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'primary';
} {
    const email = pending?.user.email ?? '';

    switch (pending?.kind) {
        case 'delete':
            return {
                title: 'Supprimer cet utilisateur ?',
                description: `${email} sera supprimé définitivement, avec ses fichiers dans Storage et ses documents (Collections et lignes SQL dont il est l’auteur).`,
                confirmLabel: 'Supprimer',
                variant: 'danger',
            };
        case 'toggle':
            return pending.user.disabled_at
                ? {
                      title: 'Réactiver ce compte ?',
                      description: `${email} pourra de nouveau se connecter.`,
                      confirmLabel: 'Réactiver',
                      variant: 'primary',
                  }
                : {
                      title: 'Désactiver ce compte ?',
                      description: `${email} ne pourra plus se connecter et ses sessions seront fermées. Ses données sont conservées.`,
                      confirmLabel: 'Désactiver',
                      variant: 'danger',
                  };
        case 'reset':
            return {
                title: 'Envoyer une réinitialisation ?',
                description: `Un code à 6 chiffres sera envoyé à ${email} pour choisir un nouveau mot de passe.`,
                confirmLabel: 'Envoyer',
                variant: 'primary',
            };
        default:
            return {
                title: 'Fermer toutes ses sessions ?',
                description: `${email} devra se reconnecter sur tous ses appareils.`,
                confirmLabel: 'Fermer les sessions',
                variant: 'primary',
            };
    }
}

/* -------------------------------------------------------------- Providers */

function EmailPasswordSettings({ provider }: { provider: Provider }) {
    const [requireVerification, setRequireVerification] = useState(
        Boolean(provider.settings.require_email_verification),
    );
    const [minLength, setMinLength] = useState(
        Number(provider.settings.password_min_length ?? 8),
    );
    const [saving, setSaving] = useState(false);
    const dirty =
        requireVerification !==
            Boolean(provider.settings.require_email_verification) ||
        minLength !== Number(provider.settings.password_min_length ?? 8);

    const save = () =>
        router.patch(
            `/dashboard/auth/providers/${provider.key}`,
            {
                settings: {
                    require_email_verification: requireVerification,
                    password_min_length: minLength,
                },
            },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
            },
        );

    return (
        <div className="flex flex-col gap-5">
            <div className="flex items-start justify-between gap-6">
                <div>
                    <p className="text-fg text-[13px] font-medium">
                        Vérification de l’e-mail obligatoire
                    </p>
                    <p className="text-fg-muted mt-0.5 text-xs">
                        Un code est envoyé à l’inscription ; la connexion est
                        refusée tant qu’il n’est pas validé.
                    </p>
                </div>
                <Switch
                    checked={requireVerification}
                    onChange={setRequireVerification}
                    label="Vérification obligatoire"
                />
            </div>
            <div className="flex items-center justify-between gap-6">
                <div>
                    <p className="text-fg text-[13px] font-medium">
                        Longueur minimale du mot de passe
                    </p>
                    <p className="text-fg-muted mt-0.5 text-xs">
                        Entre 6 et 128 caractères. 8 minimum recommandé.
                    </p>
                </div>
                <input
                    type="number"
                    min={6}
                    max={128}
                    value={minLength}
                    onChange={(e) => setMinLength(Number(e.target.value))}
                    className={cn(
                        inputClasses,
                        'h-9 w-20 text-center font-mono',
                    )}
                />
            </div>
            <div className="border-line flex justify-end gap-2 border-t pt-4">
                <Button
                    variant="ghost"
                    size="sm"
                    disabled={!dirty || saving}
                    onClick={() => {
                        setRequireVerification(
                            Boolean(
                                provider.settings.require_email_verification,
                            ),
                        );
                        setMinLength(
                            Number(provider.settings.password_min_length ?? 8),
                        );
                    }}
                >
                    Annuler
                </Button>
                <Button size="sm" onClick={save} disabled={!dirty || saving}>
                    {saving ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
            </div>
        </div>
    );
}

const OAUTH_GUIDES: Record<
    'google' | 'github',
    { console: string; consoleLabel: string; steps: string[] }
> = {
    google: {
        console: 'https://console.cloud.google.com/apis/credentials',
        consoleLabel: 'Google Cloud Console',
        steps: [
            'Créez un identifiant « ID client OAuth » de type Application Web.',
            'Ajoutez l’URL de rappel ci-dessous dans « URI de redirection autorisés ».',
            'Copiez l’ID client et le code secret ici.',
        ],
    },
    github: {
        console: 'https://github.com/settings/developers',
        consoleLabel: 'GitHub Developer settings',
        steps: [
            'Créez une « OAuth App » (New OAuth App).',
            'Collez l’URL de rappel ci-dessous dans « Authorization callback URL ».',
            'Générez un client secret, puis copiez l’ID et le secret ici.',
        ],
    },
};

function OAuthSettings({ provider }: { provider: Provider }) {
    const guide = OAUTH_GUIDES[provider.key as 'google' | 'github'];
    const savedClientId =
        typeof provider.settings.client_id === 'string'
            ? provider.settings.client_id
            : '';
    const [clientId, setClientId] = useState(savedClientId);
    const [secret, setSecret] = useState('');
    const [saving, setSaving] = useState(false);
    const dirty = clientId !== savedClientId || secret !== '';

    const save = () =>
        router.patch(
            `/dashboard/auth/providers/${provider.key}`,
            {
                settings: { client_id: clientId.trim() || null },
                client_secret: secret || null,
            },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
                onSuccess: () => setSecret(''),
            },
        );

    return (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
            <div>
                <p className="text-fg text-[13px] font-medium">
                    Configuration chez {provider.label}
                </p>
                <ol className="mt-3 flex flex-col gap-2.5">
                    {guide.steps.map((step, index) => (
                        <li
                            key={step}
                            className="text-fg-muted flex gap-2.5 text-[12.5px]"
                        >
                            <span className="border-line-strong text-fg-subtle flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px]">
                                {index + 1}
                            </span>
                            {step}
                        </li>
                    ))}
                </ol>
                <a
                    href={guide.console}
                    target="_blank"
                    rel="noreferrer"
                    className="text-brand-ink mt-4 inline-flex items-center gap-1.5 text-[12.5px] font-medium hover:underline"
                >
                    Ouvrir {guide.consoleLabel} <ExternalLinkIcon size={12} />
                </a>
            </div>
            <div className="flex flex-col gap-4">
                <div>
                    <p className="text-fg-muted mb-1.5 text-xs font-medium">
                        URL de rappel (callback)
                    </p>
                    <CopyField
                        value={provider.oauth?.callback_url ?? ''}
                        className="bg-surface"
                    />
                </div>
                <label className="block">
                    <span className="text-fg-muted mb-1.5 block text-xs font-medium">
                        Client ID
                    </span>
                    <input
                        value={clientId}
                        onChange={(e) => setClientId(e.target.value)}
                        placeholder={
                            provider.key === 'google'
                                ? '1234567890-abc.apps.googleusercontent.com'
                                : 'Ov23li…'
                        }
                        className={cn(
                            inputClasses,
                            'bg-surface h-9 font-mono text-[12.5px]',
                        )}
                        autoComplete="off"
                    />
                </label>
                <label className="block">
                    <span className="text-fg-muted mb-1.5 flex items-center justify-between text-xs font-medium">
                        Client secret
                        {provider.oauth?.has_secret && (
                            <span className="text-success flex items-center gap-1 font-normal">
                                <LockIcon size={11} /> Enregistré et chiffré
                            </span>
                        )}
                    </span>
                    <input
                        type="password"
                        value={secret}
                        onChange={(e) => setSecret(e.target.value)}
                        placeholder={
                            provider.oauth?.has_secret
                                ? '•••••••• (laisser vide pour conserver)'
                                : 'Collez le secret'
                        }
                        className={cn(
                            inputClasses,
                            'bg-surface h-9 font-mono text-[12.5px]',
                        )}
                        autoComplete="new-password"
                    />
                </label>
                <div className="flex justify-end">
                    <Button
                        size="sm"
                        onClick={save}
                        disabled={!dirty || saving}
                    >
                        {saving ? 'Enregistrement…' : 'Enregistrer'}
                    </Button>
                </div>
            </div>
        </div>
    );
}

/** Where OAuth may send users back to the app (deep links or web URLs). */
function RedirectUrlsCard({ urls }: { urls: string[] }) {
    const [items, setItems] = useState(urls);
    const [draft, setDraft] = useState('');
    const [saving, setSaving] = useState(false);
    const dirty = items.join('\n') !== urls.join('\n');

    const add = () => {
        const url = draft.trim();
        if (url && !items.includes(url)) setItems([...items, url]);
        setDraft('');
    };

    const save = () =>
        router.put(
            '/dashboard/auth/redirect-urls',
            { urls: items },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
            },
        );

    return (
        <section className="border-line bg-surface mb-5 rounded-2xl border">
            <div className="grid gap-5 p-5 lg:grid-cols-[260px_1fr] lg:gap-8">
                <div>
                    <p className="text-fg text-sm font-semibold">
                        URLs de redirection
                    </p>
                    <p className="text-fg-muted mt-1 text-[13px] leading-relaxed">
                        Seules ces adresses peuvent recevoir l’utilisateur après
                        Google ou GitHub. Deep link mobile ou URL web.
                    </p>
                </div>
                <div>
                    <div className="flex flex-col gap-1.5">
                        {items.length === 0 && (
                            <p className="border-line-strong text-fg-subtle rounded-lg border border-dashed px-3 py-3 text-[12.5px]">
                                Aucune URL : la connexion Google/GitHub est
                                impossible tant que la liste est vide.
                            </p>
                        )}
                        {items.map((url) => (
                            <div
                                key={url}
                                className="border-line bg-surface-2/60 flex items-center gap-2 rounded-lg border px-3 py-1.5"
                            >
                                <GlobeIcon
                                    size={13}
                                    className="text-tint-ink shrink-0"
                                />
                                <code className="text-fg min-w-0 flex-1 truncate font-mono text-[12.5px]">
                                    {url}
                                </code>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setItems(items.filter((u) => u !== url))
                                    }
                                    className="text-fg-subtle hover:bg-surface-3 hover:text-fg rounded p-0.5"
                                    aria-label={`Retirer ${url}`}
                                >
                                    <XIcon size={13} />
                                </button>
                            </div>
                        ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                        <input
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    add();
                                }
                            }}
                            placeholder="monapp://callback ou https://monapp.com/auth/callback"
                            className={cn(
                                inputClasses,
                                'h-9 flex-1 font-mono text-[12.5px]',
                            )}
                        />
                        <Button
                            variant="secondary"
                            size="sm"
                            className="h-9"
                            onClick={add}
                            disabled={!draft.trim()}
                        >
                            Ajouter
                        </Button>
                    </div>
                </div>
            </div>
            <div className="border-line bg-surface-2/50 flex items-center justify-end gap-2 rounded-b-2xl border-t px-5 py-3">
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setItems(urls)}
                    disabled={!dirty || saving}
                >
                    Annuler
                </Button>
                <Button size="sm" onClick={save} disabled={!dirty || saving}>
                    {saving ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
            </div>
        </section>
    );
}

/** Editable list of short values (origins, app IDs, fingerprints). */
function ChipList({
    values,
    onChange,
    placeholder,
    normalize = (v: string) => v.trim(),
}: {
    values: string[];
    onChange: (values: string[]) => void;
    placeholder: string;
    normalize?: (value: string) => string;
}) {
    const [draft, setDraft] = useState('');
    const add = () => {
        const value = normalize(draft);
        if (value && !values.includes(value)) onChange([...values, value]);
        setDraft('');
    };

    return (
        <div className="border-line-strong bg-surface focus-within:border-fg-subtle rounded-lg border p-1.5">
            <div className="flex flex-wrap gap-1.5">
                {values.map((value) => (
                    <span
                        key={value}
                        className="border-line bg-surface-2 text-fg flex h-7 max-w-full items-center gap-1.5 rounded-md border pr-1 pl-2 font-mono text-[11.5px]"
                    >
                        <span className="truncate">{value}</span>
                        <button
                            type="button"
                            onClick={() =>
                                onChange(values.filter((v) => v !== value))
                            }
                            className="text-fg-subtle hover:bg-surface-3 hover:text-fg rounded p-0.5"
                            aria-label={`Retirer ${value}`}
                        >
                            <XIcon size={11} />
                        </button>
                    </span>
                ))}
                <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            add();
                        }
                    }}
                    onBlur={add}
                    placeholder={values.length ? 'Ajouter…' : placeholder}
                    className="text-fg placeholder:text-fg-subtle h-7 min-w-40 flex-1 bg-transparent px-1.5 font-mono text-[12px] outline-none"
                />
            </div>
        </div>
    );
}

function PasskeySettings({ provider }: { provider: Provider }) {
    const read = (key: string) =>
        typeof provider.settings[key] === 'string'
            ? (provider.settings[key] as string)
            : '';
    const readList = (key: string) =>
        Array.isArray(provider.settings[key])
            ? (provider.settings[key] as string[])
            : [];

    const initial = {
        rp_id: read('rp_id'),
        rp_name: read('rp_name'),
        origins: readList('origins'),
        ios_app_ids: readList('ios_app_ids'),
        android_package: read('android_package'),
        android_sha256: readList('android_sha256'),
        allow_signup: provider.settings.allow_signup !== false,
        require_email_verification:
            provider.settings.require_email_verification !== false,
    };
    const [form, setForm] = useState(initial);
    const [saving, setSaving] = useState(false);
    const dirty = JSON.stringify(form) !== JSON.stringify(initial);
    const set = <K extends keyof typeof form>(
        key: K,
        value: (typeof form)[K],
    ) => setForm((f) => ({ ...f, [key]: value }));
    const domain = initial.rp_id || 'monapp.com';
    const files = provider.passkey?.association;

    const save = () =>
        router.patch(
            `/dashboard/auth/providers/${provider.key}`,
            {
                settings: {
                    ...form,
                    rp_id: form.rp_id.trim() || null,
                    rp_name: form.rp_name.trim() || null,
                    android_package: form.android_package.trim() || null,
                },
            },
            {
                preserveScroll: true,
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
            },
        );

    const field =
        'h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-[13px] text-fg outline-none focus:border-fg-subtle';

    return (
        <div className="flex flex-col gap-6">
            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                    <span className="text-fg-muted mb-1.5 block text-xs font-medium">
                        Domaine (RP ID)
                    </span>
                    <input
                        value={form.rp_id}
                        onChange={(e) => set('rp_id', e.target.value)}
                        placeholder="monapp.com"
                        className={cn(field, 'font-mono')}
                    />
                    <span className="text-fg-subtle mt-1 block text-[11px]">
                        Les passkeys sont liées à ce domaine. Ne le changez plus
                        ensuite.
                    </span>
                </label>
                <label className="block">
                    <span className="text-fg-muted mb-1.5 block text-xs font-medium">
                        Nom affiché
                    </span>
                    <input
                        value={form.rp_name}
                        onChange={(e) => set('rp_name', e.target.value)}
                        placeholder="Nom du projet par défaut"
                        className={field}
                    />
                    <span className="text-fg-subtle mt-1 block text-[11px]">
                        Montré par iOS/Android lors de la création.
                    </span>
                </label>
            </div>

            <div className="border-line bg-surface flex flex-col gap-4 rounded-xl border p-4">
                <div className="flex items-start justify-between gap-6">
                    <div>
                        <p className="text-fg text-[13px] font-medium">
                            Inscription par passkey uniquement
                        </p>
                        <p className="text-fg-muted mt-0.5 text-xs">
                            Créer un compte sans mot de passe, directement avec
                            Face ID ou l’empreinte.
                        </p>
                    </div>
                    <Switch
                        checked={form.allow_signup}
                        onChange={(v) => set('allow_signup', v)}
                        label="Inscription par passkey"
                    />
                </div>
                <div
                    className={cn(
                        'border-line flex items-start justify-between gap-6 border-t pt-4',
                        !form.allow_signup && 'opacity-50',
                    )}
                >
                    <div>
                        <p className="text-fg text-[13px] font-medium">
                            Vérifier l’e-mail par code avant de créer le compte
                        </p>
                        <p className="text-fg-muted mt-0.5 text-xs">
                            Recommandé : sans cette vérification, quelqu’un
                            pourrait réserver l’adresse d’une autre personne.
                        </p>
                    </div>
                    <Switch
                        checked={form.require_email_verification}
                        onChange={(v) => set('require_email_verification', v)}
                        disabled={!form.allow_signup}
                        label="Vérification de l’e-mail"
                    />
                </div>
            </div>

            <div>
                <span className="text-fg-muted mb-1.5 block text-xs font-medium">
                    Origines web supplémentaires
                </span>
                <ChipList
                    values={form.origins}
                    onChange={(v) => set('origins', v)}
                    placeholder="https://app.monapp.com"
                    normalize={(v) => v.trim().replace(/\/+$/, '')}
                />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <div className="border-line bg-surface rounded-xl border p-4">
                    <p className="text-fg flex items-center gap-2 text-[13px] font-medium">
                        <span className="bg-surface-2 text-fg-muted flex h-6 w-6 items-center justify-center rounded-md">
                            <StackMark
                                path={
                                    STACK_LOGOS.find((l) => l.name === 'Swift')
                                        ?.path ?? ''
                                }
                                size={12}
                            />
                        </span>
                        Application iOS
                    </p>
                    <span className="text-fg-muted mt-3 mb-1.5 block text-xs">
                        App IDs (TEAMID.bundle.id)
                    </span>
                    <ChipList
                        values={form.ios_app_ids}
                        onChange={(v) => set('ios_app_ids', v)}
                        placeholder="ABCDE12345.com.monapp.ios"
                    />
                </div>
                <div className="border-line bg-surface rounded-xl border p-4">
                    <p className="text-fg flex items-center gap-2 text-[13px] font-medium">
                        <span className="bg-surface-2 text-fg-muted flex h-6 w-6 items-center justify-center rounded-md">
                            <StackMark
                                path={
                                    STACK_LOGOS.find((l) => l.name === 'Kotlin')
                                        ?.path ?? ''
                                }
                                size={12}
                            />
                        </span>
                        Application Android
                    </p>
                    <span className="text-fg-muted mt-3 mb-1.5 block text-xs">
                        Package
                    </span>
                    <input
                        value={form.android_package}
                        onChange={(e) => set('android_package', e.target.value)}
                        placeholder="com.monapp.android"
                        className={cn(field, 'font-mono')}
                    />
                    <span className="text-fg-muted mt-3 mb-1.5 block text-xs">
                        Empreintes SHA-256 du certificat de signature
                    </span>
                    <ChipList
                        values={form.android_sha256}
                        onChange={(v) => set('android_sha256', v)}
                        placeholder="AA:BB:CC:…"
                        normalize={(v) => v.trim().toUpperCase()}
                    />
                </div>
            </div>

            <div className="border-line flex items-center justify-end gap-2 border-t pt-4">
                <ButtonLink
                    href="/dashboard/auth/passkeys/test"
                    variant="secondary"
                    size="sm"
                    className="mr-auto"
                >
                    <FingerprintIcon size={14} /> Tester dans le navigateur
                </ButtonLink>
                <Button
                    variant="ghost"
                    size="sm"
                    disabled={!dirty || saving}
                    onClick={() => setForm(initial)}
                >
                    Annuler
                </Button>
                <Button size="sm" onClick={save} disabled={!dirty || saving}>
                    {saving ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
            </div>

            {initial.rp_id && (
                <div className="border-line flex flex-col gap-4 border-t pt-5">
                    <div>
                        <p className="text-fg text-[13px] font-medium">
                            Fichiers d’association à publier sur {domain}
                        </p>
                        <p className="text-fg-muted mt-0.5 text-xs">
                            iOS et Android vérifient que votre app a le droit
                            d’utiliser les passkeys de ce domaine. Servez ces
                            fichiers en{' '}
                            <code className="font-mono">application/json</code>,
                            en HTTPS, sans redirection.
                        </p>
                    </div>
                    {files?.apple ? (
                        <CodeBlock
                            title={`https://${domain}/.well-known/apple-app-site-association`}
                            snippets={[
                                {
                                    label: 'JSON',
                                    code: JSON.stringify(files.apple, null, 2),
                                },
                            ]}
                        />
                    ) : (
                        <p className="border-line-strong text-fg-subtle rounded-lg border border-dashed px-3 py-2.5 text-xs">
                            Ajoutez un App ID iOS pour générer
                            apple-app-site-association.
                        </p>
                    )}
                    {files?.android ? (
                        <CodeBlock
                            title={`https://${domain}/.well-known/assetlinks.json`}
                            snippets={[
                                {
                                    label: 'JSON',
                                    code: JSON.stringify(
                                        files.android,
                                        null,
                                        2,
                                    ),
                                },
                            ]}
                        />
                    ) : (
                        <p className="border-line-strong text-fg-subtle rounded-lg border border-dashed px-3 py-2.5 text-xs">
                            Ajoutez le package et une empreinte SHA-256 pour
                            générer assetlinks.json.
                        </p>
                    )}
                    {provider.passkey &&
                        provider.passkey.allowed_origins.length > 0 && (
                            <div>
                                <p className="text-fg-muted mb-1.5 text-xs font-medium">
                                    Origines acceptées par Cloudbase
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                    {provider.passkey.allowed_origins.map(
                                        (origin) => (
                                            <code
                                                key={origin}
                                                className="border-line bg-surface text-fg-muted max-w-full truncate rounded-md border px-2 py-1 font-mono text-[11px]"
                                            >
                                                {origin}
                                            </code>
                                        ),
                                    )}
                                </div>
                            </div>
                        )}
                </div>
            )}
        </div>
    );
}

function ProviderRow({
    provider,
    serviceEnabled,
}: {
    provider: Provider;
    serviceEnabled: boolean;
}) {
    const meta = PROVIDER_META[provider.key];
    const configurable =
        provider.key === 'email_password' ||
        provider.oauth !== null ||
        provider.passkey !== null;
    const oauthReady =
        provider.passkey !== null
            ? Boolean(provider.settings.rp_id)
            : provider.oauth === null ||
              (provider.oauth.has_secret &&
                  Boolean(provider.settings.client_id));
    const [open, setOpen] = useState(false);
    const [toggling, setToggling] = useState(false);

    const toggle = (enabled: boolean) =>
        router.patch(
            `/dashboard/auth/providers/${provider.key}`,
            { enabled },
            {
                preserveScroll: true,
                onStart: () => setToggling(true),
                onFinish: () => setToggling(false),
            },
        );

    return (
        <li>
            <div
                className={cn(
                    'flex items-center gap-4 px-5 py-4',
                    !provider.available && 'opacity-60',
                )}
            >
                <span
                    className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        provider.available
                            ? TILE
                            : 'bg-surface-2 text-fg-subtle',
                    )}
                >
                    {meta.icon}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <p className="text-fg text-sm font-semibold">
                            {provider.label}
                        </p>
                        {provider.available ? (
                            <span className="text-fg-subtle flex items-center gap-1.5 text-[11px]">
                                <StatusDot
                                    active={provider.enabled && serviceEnabled}
                                />
                                {provider.enabled ? 'Activé' : 'Désactivé'}
                            </span>
                        ) : (
                            <Badge>{meta.stage ?? 'Bientôt'}</Badge>
                        )}
                    </div>
                    <p className="text-fg-muted mt-0.5 text-[13px]">
                        {meta.description}
                    </p>
                    {provider.available && !oauthReady && (
                        <p className="text-warning mt-1 text-[12px]">
                            À configurer avant activation.
                        </p>
                    )}
                </div>
                {configurable && provider.available && (
                    <button
                        type="button"
                        onClick={() => setOpen((v) => !v)}
                        className="text-fg-muted hover:bg-surface-2 hover:text-fg hidden h-8 items-center gap-1 rounded-md px-2.5 text-[13px] font-medium sm:flex"
                        aria-expanded={open}
                    >
                        Configurer
                        <ChevronRightIcon
                            size={13}
                            className={cn(
                                'transition-transform',
                                open && 'rotate-90',
                            )}
                        />
                    </button>
                )}
                <Switch
                    checked={provider.enabled}
                    disabled={
                        !provider.available ||
                        toggling ||
                        (!provider.enabled && !oauthReady)
                    }
                    onChange={toggle}
                    label={`${provider.enabled ? 'Désactiver' : 'Activer'} ${provider.label}`}
                />
            </div>
            {configurable && provider.available && (
                <div
                    className={cn(
                        'grid transition-all duration-300',
                        open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                    )}
                >
                    <div className="overflow-hidden">
                        <div className="border-line bg-surface-2/50 mx-5 mb-5 rounded-xl border p-5">
                            {provider.passkey ? (
                                <PasskeySettings provider={provider} />
                            ) : provider.oauth ? (
                                <OAuthSettings provider={provider} />
                            ) : (
                                <EmailPasswordSettings provider={provider} />
                            )}
                        </div>
                    </div>
                </div>
            )}
        </li>
    );
}

function ProvidersTab({
    providers,
    serviceEnabled,
    redirectUrls,
}: {
    providers: Provider[];
    serviceEnabled: boolean;
    redirectUrls: string[];
}) {
    return (
        <div className="mt-6">
            <RedirectUrlsCard urls={redirectUrls} />
            <ul className="divide-line border-line bg-surface divide-y overflow-hidden rounded-2xl border">
                {providers.map((provider) => (
                    <ProviderRow
                        key={provider.key}
                        provider={provider}
                        serviceEnabled={serviceEnabled}
                    />
                ))}
            </ul>
            <p className="text-fg-subtle mt-3 text-xs">
                Une méthode désactivée renvoie l’erreur{' '}
                <code className="font-mono">provider_disabled</code> (403). Les
                comptes existants sont conservés.
            </p>
        </div>
    );
}

/* ------------------------------------------------------------ Integration */

function IntegrationTab() {
    const base = useApiBase();
    const headers = `-H "X-Project-Key: $CLOUDBASE_PROJECT_KEY" \\\n  -H "Content-Type: application/json"`;

    return (
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_300px]">
            <CodeBlock
                snippets={[
                    {
                        label: 'Flutter',
                        code: `final cloudbase = CloudbaseClient.fromEnvironment(); // URL + clé projet du .env

// Inscription : un code de vérification part par e-mail
await cloudbase.signUp(email: 'ada@example.com', password: 'motdepasse', name: 'Ada');
final session = await cloudbase.verifyEmail(email: 'ada@example.com', code: '482913');

// Connexions suivantes
final again = await cloudbase.signIn(email: 'ada@example.com', password: 'motdepasse');

// Mot de passe oublié
await cloudbase.forgotPassword(email: 'ada@example.com');
await cloudbase.resetPassword(email: 'ada@example.com', code: '123456', password: 'nouveau');`,
                    },
                    {
                        label: 'Inscription',
                        code: `curl -X POST ${base}/api/v1/auth/signup \\
  ${headers} \\
  -d '{"email":"ada@example.com","password":"motdepasse","name":"Ada"}'

# 201 { "data": { "verification_required": true, "user": { … } } }`,
                    },
                    {
                        label: 'Vérifier',
                        code: `curl -X POST ${base}/api/v1/auth/email/verify \\
  ${headers} \\
  -d '{"email":"ada@example.com","code":"482913"}'

# 200 { "data": { "access_token": "…", "token_type": "Bearer", "user": { … } } }`,
                    },
                    {
                        label: 'Connexion',
                        code: `curl -X POST ${base}/api/v1/auth/login \\
  ${headers} \\
  -d '{"email":"ada@example.com","password":"motdepasse"}'`,
                    },
                    {
                        label: 'Google / GitHub',
                        code: `// 1. Ouvrir la connexion dans le navigateur (package flutter_web_auth_2)
final pkce = CloudbasePkce.generate();
final url = cloudbase.oauthUrl(
  provider: 'google',             // ou 'github'
  redirectTo: 'monapp://callback', // déclarée dans « URLs de redirection »
  pkce: pkce,
);
final result = await FlutterWebAuth2.authenticate(url: url.toString(), callbackUrlScheme: 'monapp');

// 2. Échanger le code à usage unique contre une session
final code = Uri.parse(result).queryParameters['code']!;
final session = await cloudbase.exchangeOAuthCode(code: code, pkce: pkce);`,
                    },
                    {
                        label: 'Passkeys',
                        code: `// Ajouter une passkey (utilisateur connecté)
final challenge = await cloudbase.passkeyRegistrationOptions();
final credential = await passkeysPlugin.register(challenge.options); // JSON WebAuthn
await cloudbase.registerPasskey(challengeId: challenge.challengeId, credential: credential);

// Se connecter avec Face ID / Touch ID / empreinte
final login = await cloudbase.passkeyLoginOptions();
final assertion = await passkeysPlugin.authenticate(login.options);
final passkeySession = await cloudbase.signInWithPasskey(challengeId: login.challengeId, credential: assertion);`,
                    },
                    {
                        label: 'Session',
                        code: `curl ${base}/api/v1/auth/me \\
  -H "X-Project-Key: $CLOUDBASE_PROJECT_KEY" \\
  -H "Authorization: Bearer $ACCESS_TOKEN"`,
                    },
                ]}
            />
            <div className="flex flex-col gap-4">
                <div className="border-line bg-surface rounded-2xl border p-5">
                    <p className="text-fg text-sm font-semibold">
                        Codes d’erreur
                    </p>
                    <ul className="mt-3 flex flex-col gap-2 text-[12.5px]">
                        {[
                            [
                                'invalid_credentials',
                                'E-mail ou mot de passe faux',
                            ],
                            [
                                'email_not_verified',
                                'Code de vérification à saisir',
                            ],
                            ['email_taken', 'Compte existant'],
                            ['weak_password', 'Mot de passe trop court'],
                            ['invalid_code', 'Code faux ou expiré'],
                            ['provider_disabled', 'Méthode désactivée'],
                        ].map(([code, label]) => (
                            <li key={code} className="flex flex-col">
                                <code className="text-fg font-mono text-[11.5px]">
                                    {code}
                                </code>
                                <span className="text-fg-subtle">{label}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                <ButtonLink href="/docs#auth" variant="secondary" size="sm">
                    Référence complète
                </ButtonLink>
            </div>
        </div>
    );
}

/* ------------------------------------------------------------------- Page */

export default function AuthDashboard({
    enabled,
    usersCount,
    verifiedUsersCount,
    activeUsersCount,
    providers,
    users,
    redirectUrls,
    roles,
    defaultRoles,
    roleCounts,
}: {
    enabled: boolean;
    usersCount: number;
    verifiedUsersCount: number;
    activeUsersCount: number;
    providers: Provider[];
    users: AuthUser[];
    redirectUrls: string[];
    roles: string[];
    defaultRoles: string[];
    roleCounts: Record<string, number>;
}) {
    const [tab, setTab] = useState<Tab>('users');
    const available = providers.filter((p) => p.available);
    const activeProviders = available.filter((p) => p.enabled).length;

    return (
        <ConsoleLayout breadcrumb="Authentication">
            <Head title="Authentication" />

            <PageHeader
                icon={<ShieldIcon size={18} />}
                title="Authentication"
                badge={
                    <span className="text-fg-subtle flex items-center gap-1.5 text-xs">
                        <StatusDot active={enabled} />
                        {enabled ? 'Actif' : 'Inactif'}
                    </span>
                }
                description="Les comptes de vos utilisateurs finaux et leurs méthodes de connexion."
            />

            {!enabled && (
                <div className="mt-8">
                    <ServiceDisabled service={SERVICES.auth} />
                </div>
            )}

            <div className="divide-line border-line bg-surface mt-8 grid grid-cols-2 overflow-hidden rounded-2xl border lg:grid-cols-4 lg:divide-x [&>*:nth-child(2)]:border-l [&>*:nth-child(n+3)]:border-t lg:[&>*:nth-child(n+3)]:border-t-0">
                <Stat label="Utilisateurs" value={usersCount} />
                <Stat
                    label="E-mails vérifiés"
                    value={`${percentOf(verifiedUsersCount, usersCount).toFixed(0)} %`}
                    hint={`${verifiedUsersCount} sur ${usersCount}`}
                />
                <Stat label="Actifs sur 30 jours" value={activeUsersCount} />
                <Stat
                    label="Méthodes actives"
                    value={`${activeProviders} / ${available.length}`}
                    hint={`${providers.length - available.length} à venir`}
                />
            </div>

            <div className="mt-10">
                <Tabs
                    value={tab}
                    onChange={setTab}
                    tabs={[
                        {
                            value: 'users',
                            label: 'Utilisateurs',
                            icon: UsersIcon,
                            count: usersCount,
                        },
                        {
                            value: 'roles',
                            label: 'Rôles',
                            icon: ShieldIcon,
                            count: roles.length,
                        },
                        {
                            value: 'providers',
                            label: 'Méthodes de connexion',
                            icon: KeyIcon,
                        },
                        {
                            value: 'integration',
                            label: 'Intégration',
                            icon: ShieldIcon,
                        },
                    ]}
                />
                {tab === 'users' && (
                    <UsersTab
                        users={users}
                        total={usersCount}
                        providers={providers}
                        roles={roles}
                        defaultRoles={defaultRoles}
                    />
                )}
                {tab === 'roles' && (
                    <RolesTab
                        key={roles.join(',') + defaultRoles.join(',')}
                        roles={roles}
                        defaultRoles={defaultRoles}
                        roleCounts={roleCounts}
                    />
                )}
                {tab === 'providers' && (
                    <ProvidersTab
                        providers={providers}
                        serviceEnabled={enabled}
                        redirectUrls={redirectUrls}
                    />
                )}
                {tab === 'integration' && <IntegrationTab />}
            </div>
        </ConsoleLayout>
    );
}
